import type { Metadata } from 'next';
import Link from 'next/link';
import { client } from '@/app/sanityClient';
import { buildMetadata } from '@/app/lib/seo';
import {
  mergeCatalogueIndex,
  type CatalogueSanityBook,
  type CatalogueCategoryGroup,
} from '@/app/lib/catalogue-index';
import { BookOpen, Clock3, Search } from 'lucide-react';
import CategoryTabBar, { type CategoryTab } from '@/app/components/CategoryTabBar';

export const revalidate = 300;

export const metadata: Metadata = buildMetadata({
  title: 'Complete Catalogue',
  description: 'Browse the complete Idarah-i Adabiyat-i Delli catalogue, including titles currently available for publication.',
  path: '/catalogue',
});

interface CategoryRef {
  _id: string;
  title: string;
}

async function getCatalogueData(): Promise<{
  books: CatalogueSanityBook[];
  categories: CategoryRef[];
}> {
  const [books, categories] = await Promise.all([
    client.fetch<CatalogueSanityBook[]>(`*[_type == "book"]{
      _id,
      title,
      catalogueRef,
      price,
      stock,
      "authors": authors[]->name,
      "category": category->{_id, title},
      "categories": categories[]->{_id, title}
    }`, {}, { next: { revalidate } }),
    client.fetch<CategoryRef[]>(`*[_type == "category"]{
      _id,
      title
    } | order(title asc)`, {}, { next: { revalidate } }),
  ]);
  return { books: books ?? [], categories: categories ?? [] };
}

export default async function CatalogueIndexPage() {
  const { books, categories } = await getCatalogueData();
  const groups: CatalogueCategoryGroup[] = mergeCatalogueIndex(books, categories);
  const documentEntryCount = groups.reduce(
    (total, group) => total + group.entries.length,
    0
  );
  const categoryTabs: CategoryTab[] = groups.map((group) => ({
    id: normalizeAnchor(group.title),
    title: group.title,
    count: group.entries.length,
    anchor: normalizeAnchor(group.title),
  }));

  return (
    <main id="catalogue-top" className="min-h-screen bg-[#FBFBFA] text-[#1A1A1A] font-serif scroll-mt-[168px] lg:scroll-mt-[208px]">
      <CategoryTabBar
        categories={categoryTabs}
        topAnchorId="catalogue-top"
      />
      <div className="max-w-6xl mx-auto px-6 py-12 md:py-16">
        <div className="border-b border-[#1A1A1A]/10 pb-8 mb-10">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <BookOpen className="w-4 h-4 text-[#7D5A34]" />
                <span className="font-sans text-[9px] uppercase tracking-[0.25em] font-bold text-[#7D5A34]">
                  Complete Catalogue
                </span>
              </div>
              <h1 className="text-4xl md:text-5xl font-normal tracking-tight">
                Publications Index
              </h1>
              <p className="mt-3 font-sans text-sm text-[#1A1A1A]/55">
                {groups.length} categories | {documentEntryCount} catalogue entries
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/books"
                className="inline-flex items-center gap-2 border border-[#1A1A1A]/20 px-4 py-2.5 font-sans text-[10px] font-bold uppercase tracking-widest hover:border-[#7D5A34] hover:text-[#7D5A34]"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Store Catalogue
              </Link>
              <Link
                href="/books?focus=search"
                className="inline-flex items-center gap-2 bg-[#1A1A1A] text-white px-4 py-2.5 font-sans text-[10px] font-bold uppercase tracking-widest hover:bg-[#7D5A34]"
              >
                <Search className="w-3.5 h-3.5" />
                Search Store
              </Link>
            </div>
          </div>
        </div>

        <div className="space-y-12">
          {groups.map((group) => (
            <section key={group.title} id={normalizeAnchor(group.title)} className="scroll-mt-[168px] lg:scroll-mt-[208px]">
              <div className="flex items-baseline justify-between border-b border-[#1A1A1A]/10 pb-3 mb-4">
                <h2 className="text-2xl md:text-3xl font-normal">{group.title}</h2>
                <span className="font-sans text-[9px] uppercase tracking-widest text-[#1A1A1A]/40">
                  {group.entries.length} title{group.entries.length === 1 ? '' : 's'}
                </span>
              </div>
              <ol className="divide-y divide-[#1A1A1A]/8">
                {group.entries.map((entry, index) => {
                  const href = entry.bookId
                    ? `/books?book=${encodeURIComponent(entry.bookId)}`
                    : `/books/coming-soon?ref=${encodeURIComponent(entry.refKey ?? '')}&title=${encodeURIComponent(entry.title)}`;

                  return (
                    <li key={`${entry.bookId ?? entry.refKey ?? entry.title}-${index}`}>
                      <Link
                        href={href}
                        className="group grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-3 items-start py-4 hover:bg-white px-2 -mx-2 transition-colors"
                      >
                        <span className="font-sans text-[9px] text-[#1A1A1A]/35 pt-1">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-base md:text-lg font-bold leading-snug group-hover:text-[#7D5A34] transition-colors">
                            {entry.title}
                          </span>
                          {entry.author && (
                            <span className="block mt-1 font-sans text-xs text-[#1A1A1A]/55">
                              {entry.author}
                            </span>
                          )}
                        </span>
                        <span className="flex flex-col items-end gap-1.5 font-sans">
                          {entry.status === 'coming-soon' && (
                            <span className="inline-flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider border border-amber-200 bg-amber-50 text-amber-800 px-2 py-1 rounded-sm">
                              <Clock3 className="w-3 h-3" />
                              Coming soon
                            </span>
                          )}
                          {entry.status === 'reprint-forthcoming' && (
                            <span className="text-[8px] font-bold uppercase tracking-wider text-[#7D5A34]">
                              Reprint forthcoming
                            </span>
                          )}
                          {typeof entry.price === 'number' && (
                            <span className="text-xs font-bold">Rs. {entry.price}</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

function normalizeAnchor(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
