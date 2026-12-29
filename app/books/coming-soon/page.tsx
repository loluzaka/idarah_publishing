import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen, Search } from 'lucide-react';
import { buildMetadata } from '@/app/lib/seo';

interface Props {
  searchParams: Promise<{
    ref?: string;
    title?: string;
  }>;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const title = params.title?.trim() || 'Catalogue Title';
  return buildMetadata({
    title: `${title} - Coming Soon`,
    description: 'This catalogue title will be added to the Idarah-i Adabiyat-i Delli store soon.',
    path: '/books/coming-soon',
    noIndex: true,
  });
}

export default async function ComingSoonPage({ searchParams }: Props) {
  const params = await searchParams;
  const title = params.title?.trim() || 'This book';
  const ref = params.ref?.trim();

  return (
    <main className="min-h-[65vh] bg-[#FBFBFA] flex items-center justify-center px-6 py-16 font-serif">
      <section className="max-w-xl w-full text-center border border-[#1A1A1A]/10 bg-white px-6 py-10 md:px-12 md:py-14 shadow-sm">
        <span className="inline-flex items-center font-sans text-[9px] uppercase tracking-[0.25em] font-bold text-[#7D5A34] mb-4">
          Catalogue Notice
        </span>
        <h1 className="text-3xl md:text-4xl font-normal leading-tight">
          {title}
        </h1>
        <p className="mt-5 font-sans text-sm leading-relaxed text-[#1A1A1A]/60">
          This title appears in our catalogue and will be added to the store soon.
        </p>
        {ref && (
          <p className="mt-3 font-sans text-[10px] uppercase tracking-widest text-[#1A1A1A]/35">
            Catalogue reference: {ref}
          </p>
        )}
        <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
          <Link
            href="/books"
            className="inline-flex items-center justify-center gap-2 bg-[#1A1A1A] text-white px-5 py-3 font-sans text-[10px] font-bold uppercase tracking-widest hover:bg-[#7D5A34]"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Back to Catalogue
          </Link>
          <Link
            href={`/books?q=${encodeURIComponent(title)}`}
            className="inline-flex items-center justify-center gap-2 border border-[#1A1A1A]/20 px-5 py-3 font-sans text-[10px] font-bold uppercase tracking-widest hover:border-[#7D5A34] hover:text-[#7D5A34]"
          >
            <Search className="w-3.5 h-3.5" />
            Search Store
          </Link>
        </div>
      </section>
    </main>
  );
}
