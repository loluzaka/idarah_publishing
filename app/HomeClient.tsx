"use client";

import Link from 'next/link';
import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import SanityImg from './components/SanityImage';

const BookModal = dynamic(() => import('./components/BookModal'), { ssr: false });
import {
  getRecentlyViewedBooks,
  getRecentSearches,
  getRecommendations,
  scoreBook,
} from './lib/recommendations';
import { CartItem, writeCart, clearCart as clearCartStorage } from './lib/cart';
import { useCart } from './hooks/useCart';
import { stackedAuthors, stackedShortAuthors } from './lib/authors';
import { getRecommendedCollections, ScoredCollection } from './lib/recommendations';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
} from 'lucide-react';
import { useUserProfile } from './hooks/useUserProfile';
import { customerPrice } from './lib/pricing';
import type { SanityImage, CategoryRef, TagRef } from './lib/sanity-types';

interface CollectionBook {
  _id: string;
  title: string;
  authors?: string[] | null;
  authorShorts?: (string | null)[];
  price: number;
  originalPrice?: number;
  stock?: number;
  coverImage?: SanityImage;
}

export interface Collection {
  _id: string;
  title: string;
  slug: { current: string };
  description?: string;
  bannerImage?: SanityImage;
  thumbnailImage?: SanityImage;
  displayStyle?: 'carousel' | 'grid' | 'featured_banner';
  featured?: boolean;
  priority?: number;
  books: CollectionBook[];
}

interface HomepageSlide {
  _key?: string;
  image?: SanityImage;
  mobileImage?: SanityImage;
  heading?: string;
  subheading?: string;
  buttonText?: string;
  buttonLink?: string;
  priority?: number;
}

export interface Book {
  _id: string;
  title: string;
  authors: string[];
  authorShorts?: (string | null)[];
  price: number;
  originalPrice?: number;
  series?: string;
  publisher?: string;
  description?: string;
  categories?: CategoryRef[];
  category?: CategoryRef;
  tags?: TagRef[];
  isNewArrival?: boolean;
  isBestseller?: boolean;
  coverPlaceholder?: string;
  coverImage?: SanityImage;
  homepageSlides?: HomepageSlide[];
}

function tagToneClass(tone?: TagRef['tone']): string {
  switch (tone) {
    case 'amber': return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'emerald': return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'blue': return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'violet': return 'bg-violet-50 text-violet-800 border-violet-200';
    case 'rose': return 'bg-rose-50 text-rose-800 border-rose-200';
    default: return 'bg-slate-50 text-slate-700 border-slate-200';
  }
}

// Unified slide shape used by the hero regardless of source (book, collection, fallback).
interface HeroSlide {
  key: string;
  image: SanityImage;
  /** Optional phone-shaped artwork; phones show it instead of the wide banner. */
  mobileImage?: SanityImage;
  href?: string;
  bookId?: string;
  alt: string;
  priority?: number;
}

// Display caps for homepage recommendation sections
const FOR_YOU_LIMIT = 3;
// How many of the visitor's most recently opened books get their promo slides first.
const RECENT_CLICK_LIMIT = 5;

interface HomeClientProps {
  /** Fetched on the server (ISR) so the first paint already has content. */
  initialBooks: Book[];
  initialCollections: Collection[];
}

export default function HomeClient({ initialBooks, initialCollections }: HomeClientProps) {
  const { discountRate } = useUserProfile();
  const books = initialBooks;
  const { cart, setCart } = useCart();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCartMaximized, setIsCartMaximized] = useState(false);
  const loading = false;
  const [currentSlide, setCurrentSlide] = useState(0);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);

  const featuredCollections = initialCollections;

  // Personalisation lives in localStorage, so it can't exist during SSR. Start
  // empty (server and first client render match) and fill in right after mount.
  const [viewedBooks, setViewedBooks] = useState<ReturnType<typeof getRecentlyViewedBooks>>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const hasHistory = viewedBooks.length > 0 || recentSearches.length > 0;

  useEffect(() => {
    const slideTimer = setInterval(() => {
      setCurrentSlide((prev) => prev + 1);
    }, 5000);

    // Reopen the cart panel if a cart exists (deferred so it isn't a
    // synchronous setState inside the effect body).
    const restoreCart = setTimeout(() => {
      if (localStorage.getItem('iad_cart')) setIsCartOpen(true);
      setViewedBooks(getRecentlyViewedBooks());
      setRecentSearches(getRecentSearches());
    }, 0);

    const handleOpenBook = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.bookId) setSelectedBookId(detail.bookId);
    };
    window.addEventListener('openBookModal', handleOpenBook);

    return () => {
      clearInterval(slideTimer);
      clearTimeout(restoreCart);
      window.removeEventListener('openBookModal', handleOpenBook);
    };
  }, []);

  // Full ranked recommendations (algorithm untouched — we just display fewer)
  const rankedRecommendations = useMemo(
    () => getRecommendations(books, viewedBooks, recentSearches),
    [books, viewedBooks, recentSearches]
  );

  // Homepage "For You" is capped at FOR_YOU_LIMIT cards.
  const recommendations = useMemo(
    () => rankedRecommendations.slice(0, FOR_YOU_LIMIT),
    [rankedRecommendations]
  );

  const hasRecommendations = recommendations.length > 0;

  const recommendedCollections = useMemo<ScoredCollection<Collection>[]>(
    () => getRecommendedCollections(featuredCollections, books, viewedBooks, recentSearches),
    [featuredCollections, books, viewedBooks, recentSearches]
  );
// ── Hero slides: Priority System ───────────────────────────────────
//   1. Book promo slides (every book with homepageSlides uploaded). Studio
//      priority sets the base order; a visitor with history gets it re-ordered:
//        a. books they opened most recently,
//        b. books related to what they opened/searched (same category, author...),
//        c. everything else, in Studio order.
//   2. Featured collection banners (if no book promo slides exist).
//   3. Raw book covers fallback.
const heroSlides = useMemo<HeroSlide[]>(() => {
  // Level 1: promotional book slides from ALL books, Studio order first
  const defaultBookSlides: HeroSlide[] = [];
  for (const book of books) {
    for (const slide of book.homepageSlides ?? []) {
      if (slide?.image) {
        defaultBookSlides.push({
          key: `book-${book._id}-${slide._key ?? defaultBookSlides.length}`,
          image: slide.image,
          mobileImage: slide.mobileImage?.asset ? slide.mobileImage : undefined,
          bookId: book._id,
          alt: slide.heading || book.title || 'Featured publication',
          priority: slide.priority,
        });
      }
    }
  }
  defaultBookSlides.sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
  if (defaultBookSlides.length > 0) {
    if (!hasHistory) return defaultBookSlides;

    // Personalise: tier 0 = recently opened, tier 1 = related, tier 2 = rest.
    // Array.sort is stable, so ties keep the Studio order set above.
    const recentIds = viewedBooks.slice(0, RECENT_CLICK_LIMIT).map((b) => b._id);
    const relatedScore = new Map<string, number>();
    for (const book of books) {
      relatedScore.set(book._id, scoreBook(book, viewedBooks, recentSearches));
    }
    const tierOf = (id?: string) => {
      if (!id) return 2;
      if (recentIds.includes(id)) return 0;
      return (relatedScore.get(id) ?? 0) > 0 ? 1 : 2;
    };
    return [...defaultBookSlides].sort((a, b) => {
      const ta = tierOf(a.bookId);
      const tb = tierOf(b.bookId);
      if (ta !== tb) return ta - tb;
      if (ta === 0) return recentIds.indexOf(a.bookId!) - recentIds.indexOf(b.bookId!);
      if (ta === 1) return (relatedScore.get(b.bookId!) ?? 0) - (relatedScore.get(a.bookId!) ?? 0);
      return 0;
    });
  }

  // Level 2: Featured collection banners
  const collectionSlides: HeroSlide[] = (featuredCollections ?? []).flatMap(col =>
    col?.bannerImage
      ? [{
          key: `col-${col._id}`,
          image: col.bannerImage,
          href: `/collections/${col.slug?.current ?? ''}`,
          alt: col.title || 'Featured collection',
          priority: col.priority,
        }]
      : []
  );
  collectionSlides.sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
  if (collectionSlides.length > 0) return collectionSlides;

  // Level 3: Fallback to regular book covers
  return books.slice(0, 4).flatMap(b =>
    b.coverImage
      ? [{
          key: `cover-${b._id}`,
          image: b.coverImage,
          bookId: b._id,
          alt: b.title,
        }]
      : []
  );
}, [featuredCollections, books, hasHistory, viewedBooks, recentSearches]);

const hasHeroSlides = heroSlides.length > 0;

  // Books tagged with the "New Arrivals" category in Studio.
  const newArrivals = useMemo(
    () => books.filter((b) =>
      b.isNewArrival ||
      b.categories?.some((c) => c?.slug === 'new-arrivals')
    ).slice(0, FOR_YOU_LIMIT),
    [books]
  );
  const addToCart = (book: Book) => {
    let updatedCart: CartItem[];
    const priced = customerPrice(book.price, book.originalPrice, discountRate);
    setCart((prevCart) => {
      const existingItem = prevCart.find((item) => item.id === book._id);
      if (existingItem) {
        updatedCart = prevCart.map((item) =>
          item.id === book._id ? { ...item, quantity: item.quantity + 1 } : item
        );
      } else {
        updatedCart = [
          ...prevCart,
          {
            id: book._id,
            title: book.title,
            authors: book.authors ?? [],
            price: priced.finalPrice,
            quantity: 1
          }
        ];
      }
      writeCart(updatedCart);
      return updatedCart;
    });
    setIsCartOpen(true);
  };

  const decreaseQuantity = (bookId: string) => {
    let updatedCart: CartItem[];
    setCart((prevCart) => {
      const existingItem = prevCart.find((item) => item.id === bookId);
      if (!existingItem) return prevCart;

      if (existingItem.quantity === 1) {
        updatedCart = prevCart.filter((item) => item.id !== bookId);
      } else {
        updatedCart = prevCart.map((item) =>
          item.id === bookId ? { ...item, quantity: item.quantity - 1 } : item
        );
      }
      writeCart(updatedCart);
      return updatedCart;
    });
  };

  const removeFromCart = (bookId: string) => {
    setCart(prev => {
      const updated = prev.filter(item => item.id !== bookId);
      writeCart(updated);
      return updated;
    });
  };

  const handleClearCart = () => {
    setCart([]);
    clearCartStorage();
    setIsCartOpen(false);
  };

  const tentativeSubtotal = cart.reduce((total, item) => total + (item.price * item.quantity), 0);

  const renderBookCard = (book: Book) => {
    const priced = customerPrice(book.price, book.originalPrice, discountRate);
    const onSale = priced.isDiscounted;
    return (
      <div key={book._id} className="group flex flex-col justify-between border border-[#1A1A1A]/5 p-4 bg-[#1A1A1A]/[0.01] hover:bg-white hover:shadow-sm transition-all duration-300 relative animate-fade-in">
        <button
          onClick={() => setSelectedBookId(book._id)}
          className="cursor-pointer text-left block flex-grow w-full bg-transparent"
        >
          <div className="aspect-[3/4] bg-[#1A1A1A]/5 border border-[#1A1A1A]/10 w-full max-w-[240px] md:max-w-none mx-auto md:mx-0 mb-4 flex items-center justify-center relative overflow-hidden">
            {book.coverImage ? (
              <SanityImg image={book.coverImage} alt={book.title} fill sizes="(min-width: 1280px) 280px, (min-width: 768px) 30vw, 240px" className="object-cover group-hover:scale-105 transition-transform duration-500" />
            ) : (
              <span className="text-4xl opacity-20 font-bold">{book.coverPlaceholder || "IAD"}</span>
            )}

            <div className="absolute top-2 left-2 flex flex-col gap-1 pointer-events-none">
              {(book.isNewArrival || book.categories?.some((c) => c.slug === 'new-arrivals')) && (
                <span className="font-sans text-[8px] font-bold uppercase tracking-wider bg-white/95 text-[#7D5A34] border border-[#7D5A34]/20 px-1.5 py-0.5 rounded shadow-xs">New Arrival</span>
              )}
              {(book.isBestseller || book.categories?.some((c) => c.slug === 'bestsellers')) && (
                <span className="font-sans text-[8px] font-bold uppercase tracking-wider bg-[#1A1A1A]/95 text-white px-1.5 py-0.5 rounded shadow-xs">Bestseller</span>
              )}
            </div>
          </div>
          <h4 className="text-base font-bold leading-snug group-hover:text-[#7D5A34] transition-colors">{book.title}</h4>
          <p className="font-sans text-[11px] text-[#1A1A1A]/55 mt-1 whitespace-pre-line leading-snug line-clamp-2">{stackedShortAuthors(book.authors, book.authorShorts, 'Unknown Author')}</p>
          {book.category?.title && (
            <p className="font-sans text-[8px] text-[#7D5A34]/70 mt-1 uppercase tracking-wider">{book.category.title}</p>
          )}
          {book.tags && book.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {book.tags.slice(0, 2).map((tag) => (
                <span
                  key={tag._id ?? String(tag.slug ?? tag.title)}
                  className={`font-sans text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${tagToneClass(tag.tone)}`}
                >
                  {tag.title}
                </span>
              ))}
            </div>
          )}
        </button>

        <div className="border-t border-[#1A1A1A]/10 pt-3 mt-4 flex items-center justify-between">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-sans text-base font-bold">₹{priced.finalPrice}</span>
            {onSale && priced.originalPrice != null && (
              <span className="font-sans text-sm text-[#1A1A1A]/50 line-through">
                ₹{priced.originalPrice}
              </span>
            )}
          </div>
          <button onClick={() => addToCart(book)} className="font-sans text-[11px] font-bold uppercase tracking-widest border border-[#1A1A1A] px-3 py-1.5 hover:bg-[#1A1A1A] hover:text-[#FBFBFA] transition-all">
            Add to Cart
          </button>
        </div>
      </div>
    );
  };

  const activeSlide = hasHeroSlides ? heroSlides[currentSlide % heroSlides.length] : null;

  return (
    <div className="min-h-screen bg-[#FBFBFA] text-[#1A1A1A] font-serif selection:bg-[#7D5A34]/20 relative">
      {/* The hero is image-only, so give the page a real <h1> with the brand + its common spellings. */}
      <h1 className="sr-only">
        Idarah-e-Adabiyat-e-Delhi (Idara Adabiyat Delhi) — Urdu, Arabic and Persian books online
      </h1>

      {/* Hero — image-only, personalised → collection banners → cover fallback
          Mobile: full-bleed banner with a small breathing gap (py-2) above/below.
          Desktop (md+) keeps the original py-6 / side padding. */}
      <section className="border-b border-[#1A1A1A]/10 py-2 md:py-6 px-0 sm:px-6">
        {hasHeroSlides && activeSlide ? (
          <div className="max-w-7xl mx-auto relative">
            {(() => {
              // LCP element: preloaded + high priority. Sizes capped at the 7xl container.
              // With a phone-shaped image, phones get that and wide screens keep the banner
              // (so only the banner is preloaded, and only when there is no phone variant).
              const mobileArt = activeSlide.mobileImage;
              const art = (
                <>
                  <SanityImg
                    image={activeSlide.image}
                    alt={activeSlide.alt}
                    preload={currentSlide === 0 && !mobileArt}
                    sizes="(min-width: 1280px) 1280px, 100vw"
                    className={`w-full h-auto max-h-[280px] md:max-h-[340px] object-contain transition-opacity duration-500 group-hover:opacity-95 ${mobileArt ? 'hidden md:block' : ''}`}
                  />
                  {mobileArt && (
                    <SanityImg
                      image={mobileArt}
                      alt={activeSlide.alt}
                      sizes="100vw"
                      className="md:hidden w-full h-auto object-contain"
                    />
                  )}
                </>
              );

              // Tells phone users the slide is a button: a slim bar under the (uncropped) banner.
              // Wide screens show the banner on its own.
              const ctaLabel = activeSlide.bookId ? 'View Book' : activeSlide.href ? 'View Collection' : null;
              const inner = (
                <>
                  {art}
                  {ctaLabel && (
                    <span aria-hidden="true" className="flex items-center justify-center bg-[#1A1A1A] px-3 py-1 font-sans md:hidden">
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#7D5A34] px-3 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                        Tap to {activeSlide.bookId ? 'view' : 'open'} <ChevronRight className="h-3 w-3" strokeWidth={2.5} />
                      </span>
                    </span>
                  )}
                </>
              );
              if (activeSlide.bookId) {
                return (
                  <button
                    onClick={() => setSelectedBookId(activeSlide.bookId!)}
                    className="relative block w-full group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7D5A34]"
                    aria-label={`${activeSlide.alt} — view book details`}
                  >
                    {inner}
                  </button>
                );
              }
              if (activeSlide.href) {
                return (
                  <a
                    href={activeSlide.href}
                    className="relative block w-full group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7D5A34]"
                    aria-label={`${activeSlide.alt} — view collection`}
                  >
                    {inner}
                  </a>
                );
              }
              return <div className="block w-full group">{art}</div>;
            })()}

            {heroSlides.length > 1 && (
              <>
                <button
                  onClick={() => setCurrentSlide(p => p - 1 + heroSlides.length)}
                  aria-label="Previous slide"
                  className="absolute left-2 md:left-4 top-[calc(50%-14px)] md:top-1/2 -translate-y-1/2bg-[#1A1A1A]/75 md:bg-[#1A1A1A] hover:bg-[#7D5A34] text-white shadow-md rounded-full p-1.5 md:p-2.5 transition-all cursor-pointer z-10 focus:outline-none"
                >
                  <ChevronLeft className="w-4 h-4 md:w-5 md:h-5" strokeWidth={2.5} />
                </button>
                <button
                  onClick={() => setCurrentSlide(p => p + 1)}
                  aria-label="Next slide"
                  className="absolute right-2 md:right-4 top-[calc(50%-14px)] md:top-1/2 -translate-y-1/2bg-[#1A1A1A]/75 md:bg-[#1A1A1A] hover:bg-[#7D5A34] text-white shadow-md rounded-full p-1.5 md:p-2.5 transition-all cursor-pointer z-10 focus:outline-none"
                >
                  <ChevronRight className="w-4 h-4 md:w-5 md:h-5" strokeWidth={2.5} />
                </button>

                {/* Phones: with many slides a row of dots is wider than the screen, so show a counter. */}
                {heroSlides.length > 8 && (
                  <div className="md:hidden absolute bottom-10 left-1/2 -translate-x-1/2 rounded-full bg-[#1A1A1A]/70 px-2.5 py-0.5 font-sans text-[10px] font-bold tracking-wider text-white">
                    {(currentSlide % heroSlides.length) + 1} / {heroSlides.length}
                  </div>
                )}
                <div className={`absolute bottom-10 md:bottom-3 left-1/2 -translate-x-1/2 items-center gap-2 ${heroSlides.length > 8 ? 'hidden md:flex' : 'flex'}`}>
                  {heroSlides.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setCurrentSlide(i)}
                      aria-label={`Slide ${i + 1}`}
                      className={`w-8 h-1 rounded-sm transition-all duration-300 cursor-pointer ${(currentSlide % heroSlides.length) === i ? 'bg-[#7D5A34]' : 'bg-white/60'}`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          // Absolute-last fallback — only shown while data is still loading
          <div className="max-w-7xl mx-auto min-h-[220px] flex items-center justify-center">
            <p className="font-sans text-[10px] uppercase tracking-[0.25em] text-[#1A1A1A]/30 animate-pulse">
              Loading featured content…
            </p>
          </div>
        )}
      </section>

      <main className="max-w-7xl mx-auto px-4 md:px-6 pt-4 md:pt-10 lg:pt-12 pb-12 flex flex-col lg:flex-row gap-8 lg:gap-12">

        <div className="flex-grow lg:max-w-[72%]">

          {/* ── New Arrivals ── books tagged "New Arrivals" in Studio; sits above the personalised row ── */}
          {!loading && newArrivals.length > 0 && (
            <div className="mb-10 md:mb-14">
              <div className="flex items-end justify-between border-b border-[#1A1A1A]/10 pb-3 md:pb-4 mb-6 md:mb-8">
                <div>
                  <span className="font-sans text-[9px] uppercase tracking-[0.25em] font-bold text-[#7D5A34] block mb-1">Just Published</span>
                  <h3 className="text-xl md:text-2xl font-bold">New Arrivals</h3>
                </div>
                <Link href="/books" className="font-sans text-[10px] uppercase tracking-wider underline text-[#1A1A1A]/60 hover:text-[#7D5A34] flex-shrink-0">Browse catalogue</Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {newArrivals.map((b) => renderBookCard(b))}
              </div>
            </div>
          )}

          {/* ── For You ── shown only when history produces results ── */}
          {!loading && hasRecommendations && (
            <div className="mb-10 md:mb-14">
              <div className="border-b border-[#1A1A1A]/10 pb-3 md:pb-4 mb-6 md:mb-8">
                <span className="font-sans text-[9px] uppercase tracking-[0.25em] font-bold text-[#7D5A34] block mb-1">Recommended</span>
                <h3 className="text-xl md:text-2xl font-bold">Recommended For You</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {recommendations.map((r) => renderBookCard(r as Book))}

              </div>
            </div>
          )}

          {/* ── Featured Collections from Sanity ── */}
          {!loading && featuredCollections.length > 0 && (
            <div className="mb-14">
              {(recommendedCollections.length > 0 ? recommendedCollections.map(sc => sc.collection) : featuredCollections).map((col: Collection) => {
                const books_ = col.books ?? [];
                if (books_.length === 0) return null;
                const style = col.displayStyle ?? 'carousel';
                const hasBanner = !!col.bannerImage?.asset;

                return (
                  <div key={col._id} className="mb-12">
                    <div className="flex items-baseline justify-between border-b border-[#1A1A1A]/10 pb-4 mb-6">
                      <div>
                        <span className="font-sans text-[9px] uppercase tracking-[0.2em] font-bold text-[#7D5A34] block mb-1">
                          {recommendedCollections.some(sc => sc.collection._id === col._id) ? 'Recommended Collection' : 'Curated Collection'}
                        </span>
                        <h3 className="text-2xl font-normal">{col.title}</h3>
                        {col.description && <p className="font-sans text-[10px] text-[#1A1A1A]/50 mt-1 max-w-xl">{col.description}</p>}
                      </div>
                      <a href={`/collections/${col.slug?.current ?? ''}`} className="font-sans text-[10px] uppercase tracking-wider underline text-[#1A1A1A]/60 hover:text-[#7D5A34] flex-shrink-0">View All</a>
                    </div>

                    {style === 'featured_banner' && hasBanner && col.bannerImage && (
                      <a href={`/collections/${col.slug?.current ?? ''}`} className="block relative w-full h-48 md:h-64 overflow-hidden group mb-6">
                        <SanityImg image={col.bannerImage} alt={col.title} fill sizes="(min-width: 1280px) 1280px, 100vw" className="object-cover group-hover:scale-105 transition-transform duration-500" />
                        <div className="absolute inset-0 bg-gradient-to-r from-[#1A1A1A]/60 to-transparent flex items-center px-10">
                          <div>
                            <h4 className="text-white text-3xl font-normal font-serif">{col.title}</h4>
                            <span className="font-sans text-[10px] uppercase tracking-widest text-white/70 mt-2 block">{books_.length} publications →</span>
                          </div>
                        </div>
                      </a>
                    )}

                    {style === 'carousel' && (
                      <div className="flex gap-4 overflow-x-auto pb-3 scrollbar-thin">
                        {books_.slice(0, 10).map(book => {
                          const hasCover = !!book.coverImage?.asset;
                          return (
                            <button
                              key={book._id}
                              onClick={() => setSelectedBookId(book._id)}
                              className="flex-shrink-0 w-36 text-left group"
                            >
                              <div className="aspect-[3/4] bg-[#1A1A1A]/5 border border-[#1A1A1A]/10 w-full mb-2 overflow-hidden flex items-center justify-center relative">
                                {hasCover && book.coverImage ? <SanityImg image={book.coverImage} alt={book.title} fill sizes="144px" className="object-cover group-hover:scale-105 transition-transform duration-300" /> : <span className="text-2xl opacity-20 font-bold">IAD</span>}
                              </div>
                              <p className="font-serif text-[11px] font-bold line-clamp-2 group-hover:text-[#7D5A34] transition-colors">{book.title}</p>
                              <p className="font-sans text-[10px] font-bold mt-0.5">₹{book.price}</p>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {style === 'grid' && (
                      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                        {books_.slice(0, 8).map(book => {
                          const hasCover = !!book.coverImage?.asset;
                          return (
                            <button key={book._id} onClick={() => setSelectedBookId(book._id)} className="text-left group">
                              <div className="aspect-[3/4] bg-[#1A1A1A]/5 border border-[#1A1A1A]/10 w-full mb-2 overflow-hidden flex items-center justify-center relative">
                                {hasCover && book.coverImage ? <SanityImg image={book.coverImage} alt={book.title} fill sizes="(min-width: 1280px) 20vw, 45vw" className="object-cover group-hover:scale-105 transition-transform duration-300" /> : <span className="text-2xl opacity-20 font-bold">IAD</span>}
                              </div>
                              <p className="font-serif text-xs font-bold line-clamp-2 group-hover:text-[#7D5A34] transition-colors">{book.title}</p>
                              <p className="font-sans text-[10px] font-bold mt-0.5">₹{book.price}</p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="border-b border-[#1A1A1A]/10 pb-4 mb-8">
            <div className="flex items-center gap-2 mb-1.5">
              <BookOpen className="w-4 h-4 text-[#7D5A34]" strokeWidth={1.5} />
              <span className="font-sans text-[9px] uppercase tracking-[0.25em] font-bold text-[#7D5A34]">Publications</span>
            </div>
            <h3 className="text-2xl font-bold">From Our Press</h3>
            <p className="font-sans text-[10px] uppercase tracking-wider text-[#1A1A1A]/50 mt-1">Selected works from Idarah-i Adabiyat-i Delli</p>
          </div>

          {loading ? (
            <p className="font-sans text-xs tracking-widest uppercase text-[#1A1A1A]/40 animate-pulse py-12 text-center">Loading Featured Monographs...</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {books.slice(0, 6).map(renderBookCard)}
            </div>
          )}
        </div>

                 {/* Right Sidebar — sticky cart */}
          <div className="w-full lg:w-[28%] flex flex-col gap-6 lg:sticky lg:top-[180px] self-start transition-all duration-300">


          {/* ── Selection / Cart drawer ── (rendered first so it sits above How To Order) */}
          {isCartOpen && (
            <div className="w-full lg:w-[464px] max-w-full lg:max-w-none bg-white border border-[#1A1A1A]/10 rounded-sm shadow-sm overflow-hidden transition-all duration-300 max-h-[calc(100vh-180px)] flex flex-col">


              {/* Header — cream band, bronze avatar, serif title */}
              <div className="bg-[#7D5A34]/10 px-5 py-4 flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[#7D5A34] text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <ClipboardList className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="flex-grow min-w-0">
                  <span className="block font-sans text-[10px] font-bold tracking-[0.25em] uppercase text-[#7D5A34]/80">
                    Your Cart
                  </span>
                  
                </div>
                <div className="flex items-center gap-2 text-[#1A1A1A]/50 flex-shrink-0">
                  <button
                    onClick={() => setIsCartMaximized(true)}
                    className="hover:text-[#7D5A34] transition-colors p-1 text-lg leading-none"
                    title="Maximize selection"
                    aria-label="Maximize selection"
                  >
                    ⛶
                  </button>
                  <button
                    onClick={() => setIsCartOpen(false)}
                    className="hover:text-red-600 transition-colors p-1 text-lg leading-none"
                    title="Close selection"
                    aria-label="Close selection"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="px-5 pt-4 pb-3 max-h-[46vh] overflow-y-auto">
                {cart.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="font-sans text-[11px] text-[#1A1A1A]/40 italic mb-3">Your selection is empty.</p>
                    <Link href="/books" className="font-sans text-[10px] font-bold uppercase tracking-widest text-[#7D5A34] hover:underline">Browse Publications →</Link>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {cart.map((item) => (
                      <div key={item.id} className="flex items-start justify-between gap-3 pb-3 border-b border-[#1A1A1A]/5 last:border-b-0">
                        <div className="flex-grow min-w-0">
                          <p className="font-serif text-base font-normal leading-snug text-[#1A1A1A] truncate">{item.title}</p>
                          <div className="flex items-center gap-3 mt-2 font-sans text-sm text-[#1A1A1A]/70">
                            <button onClick={() => decreaseQuantity(item.id)} className="w-5 h-5 flex items-center justify-center select-none hover:text-[#7D5A34] transition-colors" aria-label="Decrease quantity">—</button>
                            <span className="font-semibold text-[#1A1A1A] min-w-[14px] text-center">{item.quantity}</span>
                            <button
                              onClick={() => { const b = books.find(b => b._id === item.id); if (b) addToCart(b); }}
                              className="w-5 h-5 flex items-center justify-center select-none hover:text-[#7D5A34] transition-colors"
                              aria-label="Increase quantity"
                            >+</button>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2 flex-shrink-0">
                          <button
                            onClick={() => removeFromCart(item.id)}
                            title="Remove"
                            aria-label="Remove item"
                            className="text-[#1A1A1A]/30 hover:text-red-500 transition-colors text-sm leading-none"
                          >✕</button>
                          <span className="font-serif text-base text-[#1A1A1A]">₹{item.price * item.quantity}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {cart.length > 0 && (
                <>
                  {/* Subtotal row — bronze icon + serif label + serif price to match the design */}
                  <div className="border-t border-[#1A1A1A]/10 px-5 py-4 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#7D5A34]/10 text-[#7D5A34] flex items-center justify-center flex-shrink-0">
                      <ClipboardList className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <span className="font-serif text-xl font-normal text-[#1A1A1A] flex-grow">
                      Subtotal
                    </span>
                    <span className="font-serif text-xl font-normal text-[#1A1A1A] tabular-nums">
                      ₹{tentativeSubtotal}
                    </span>
                  </div>

                  <a
                    href="/checkout"
                    className="block text-center bg-[#1A1A1A] text-white mx-5 py-3.5 font-sans text-xs font-bold uppercase tracking-widest hover:bg-[#7D5A34] transition-colors rounded-sm"
                  >
                    Complete Order
                  </a>
                  <button
                    onClick={handleClearCart}
                    className="block w-full text-center font-sans text-[11px] font-bold uppercase tracking-widest text-[#1A1A1A]/50 hover:text-red-500 transition-colors py-3"
                  >
                    Clear Cart
                  </button>
                </>
              )}
            </div>
          )}

         
          </div>

      </main>

      {isCartMaximized && (
        <div className="fixed inset-0 bg-[#1a1a1a]/70 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white border border-[#1A1A1A]/10 max-w-2xl w-full p-8 shadow-2xl relative overflow-y-auto max-h-[90vh]">
            <button
              onClick={() => setIsCartMaximized(false)}
              className="absolute top-6 right-8 text-xl text-[#1a1a1a]/50 hover:text-black hover:scale-110 transition-transform font-sans font-light"
            >
              ✕ Close
            </button>

            <div className="border-b pb-4 mb-6">
              <span className="font-sans text-[9px] uppercase tracking-[0.25em] font-bold text-[#7D5A34]">Order Summary</span>
              <h2 className="text-2xl font-normal tracking-tight mt-1">Your Summary</h2>
            </div>

            {cart.length === 0 ? (
              <div className="py-12 text-center text-[#1A1A1A]/40 font-sans text-xs uppercase tracking-wider">Your academic compilation drawer is currently empty</div>
            ) : (
              <div className="space-y-4">
                <div className="hidden sm:grid grid-cols-5 text-[10px] font-sans font-bold uppercase tracking-wider text-[#1a1a1a]/60 pb-2 border-b">
                  <div className="col-span-3">Book Title</div>
                  <div className="text-center">Quantity</div>
                  <div className="text-right">Price</div>
                </div>

                {cart.map((item) => (
                  <div key={`max-home-${item.id}`} className="grid grid-cols-1 sm:grid-cols-5 items-center gap-3 sm:gap-0 py-3 border-b border-[#1A1A1A]/5 font-sans text-xs">
                    <div className="col-span-3">
                      <p className="font-serif font-bold text-sm text-[#1A1A1A]">{item.title}</p>
                      <p className="text-[10px] text-[#1A1A1A]/60 italic mt-0.5 whitespace-pre-line">{stackedAuthors(item.authors)}</p>
                    </div>

                    <div className="flex items-center justify-center gap-3">
                      <button onClick={() => decreaseQuantity(item.id)} className="w-6 h-6 rounded-full border border-[#1A1A1A]/20 flex items-center justify-center hover:bg-[#1A1A1A] hover:text-[#FBFBFA] transition-all font-bold select-none">—</button>
                      <span className="font-bold min-w-4 text-center">{item.quantity}</span>
                      <button
                        onClick={() => {
                          const bookObj = books.find(b => b._id === item.id);
                          if (bookObj) addToCart(bookObj);
                        }}
                        className="w-6 h-6 rounded-full border border-[#1A1A1A]/20 flex items-center justify-center hover:bg-[#1A1A1A] hover:text-[#FBFBFA] transition-all font-bold select-none"
                      >
                        +
                      </button>
                    </div>

                    <div className="text-right font-semibold text-sm">
                      ₹{item.price * item.quantity}
                    </div>
                  </div>
                ))}

                <div className="pt-6 flex flex-col items-end">
                  <div className="w-full sm:w-64 space-y-2 font-sans text-xs border-b pb-4 mb-6">
                    <div className="flex justify-between text-[#1A1A1A]/60"><span>Subtotal</span><span>₹{tentativeSubtotal}</span></div>
                    <div className="flex justify-between text-sm font-bold pt-1 text-[#7D5A34]"><span>Total</span><span>₹{tentativeSubtotal}</span></div>
                  </div>

                  <div className="flex gap-4 w-full justify-end font-sans">
                    <button
                      onClick={() => setIsCartMaximized(false)}
                      className="border border-[#1A1A1A]/20 px-6 py-3 uppercase tracking-wider font-bold text-[10px] hover:bg-[#1A1A1A]/5 transition-colors"
                    >
                      Keep Browsing
                    </button>
                    <a
                      href="/checkout"
                      className="bg-[#1A1A1A] text-white px-6 py-3 uppercase tracking-wider font-bold text-[10px] hover:bg-[#7D5A34] transition-colors"
                    >
                      Proceed To Checkout
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {selectedBookId && (
        <BookModal
          bookId={selectedBookId}
          onClose={() => setSelectedBookId(null)}
          onAddToCart={(bookId) => {
            const bk = books.find(b => b._id === bookId);
            if (bk) addToCart(bk);
          }}
        />
      )}
    </div>
  );
}
