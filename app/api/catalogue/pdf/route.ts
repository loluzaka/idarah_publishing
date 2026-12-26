import { NextRequest, NextResponse } from 'next/server';
import {
  PDFArray,
  PDFName,
  PDFString,
  rgb,
  StandardFonts,
  PDFDocument,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { client } from '@/app/sanityClient';
import { stockLabel } from '@/app/lib/stock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CategoryRef {
  _id: string;
  title: string;
  slug?: { current?: string };
  bannerImage?: unknown;
}

interface CatalogueBook {
  _id: string;
  title: string;
  price?: number;
  stock?: number;
  authors?: string[];
  category?: CategoryRef | null;
  categories?: Array<CategoryRef | null>;
}

const CATALOGUE_QUERY = `*[_type == "book"]{
  _id,
  title,
  price,
  stock,
  "authors": authors[]->name,
  "category": category->{_id, title, "slug": slug.current},
  "categories": categories[]->{_id, title, "slug": slug.current}
}`;

const CATEGORY_QUERY = `*[_type == "category"]{
  _id,
  title,
  "slug": slug.current
}`;

function safeText(value: string | null | undefined, fallback = ''): string {
  return (value ?? fallback).replace(/[^\x20-\x7E\n]/g, '');
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function addClickableTitle(
  page: PDFPage,
  pdf: PDFDocument,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  url: string
) {
  const annotation = pdf.context.register(
    pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x, y - 2, x + width, y + height + 2],
      Border: [0, 0, 0],
      A: {
        S: PDFName.of('URI'),
        URI: PDFString.of(url),
      },
    })
  );

  let annots: PDFArray | undefined;
  try {
    annots = page.node.lookup(PDFName.of('Annots'), PDFArray);
  } catch {
    annots = undefined;
  }
  if (annots instanceof PDFArray) {
    annots.push(annotation);
  } else {
    page.node.set(PDFName.of('Annots'), pdf.context.obj([annotation]));
  }
}

export async function GET(request: NextRequest) {
  try {
    const [books, categories] = await Promise.all([
      client.fetch<CatalogueBook[]>(CATALOGUE_QUERY),
      client.fetch<CategoryRef[]>(CATEGORY_QUERY),
    ]);

    const pdf = await PDFDocument.create();
    pdf.setTitle('Idarah Adabiyat Delhi - Publications Catalogue');
    pdf.setSubject('Complete publications catalogue');
    pdf.setCreator('Idarah Adabiyat Delhi');

    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const accent = rgb(0.49, 0.35, 0.20);
    const dark = rgb(0.10, 0.10, 0.10);
    const muted = rgb(0.42, 0.42, 0.42);

    const margin = 48;
    const pageWidth = 595;
    const pageHeight = 842;
    const contentWidth = pageWidth - margin * 2;
    const origin = request.nextUrl.origin;

    const grouped = new Map<string, { title: string; books: CatalogueBook[] }>();
    for (const category of categories ?? []) {
      grouped.set(category._id, { title: category.title, books: [] });
    }

    const uncategorized: CatalogueBook[] = [];
    for (const book of books ?? []) {
      const memberships = new Map<string, CategoryRef>();
      if (book.category?._id) memberships.set(book.category._id, book.category);
      for (const category of book.categories ?? []) {
        if (category?._id) memberships.set(category._id, category);
      }

      if (memberships.size === 0) {
        uncategorized.push(book);
        continue;
      }
      for (const [categoryId, category] of memberships) {
        const group = grouped.get(categoryId) ?? { title: category.title, books: [] };
        if (!grouped.has(categoryId)) grouped.set(categoryId, group);
        if (!group.books.some((item) => item._id === book._id)) group.books.push(book);
      }
    }

    if (uncategorized.length) grouped.set('__uncategorized', { title: 'Other Publications', books: uncategorized });

    for (const group of grouped.values()) {
      group.books.sort((a, b) =>
        safeText(a.title).localeCompare(safeText(b.title), 'en', { sensitivity: 'base' })
      );
    }

    const sortedGroups = Array.from(grouped.values())
      .filter((group) => group.books.length > 0)
      .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));

    const titleSize = 19;
    const sectionSize = 14;
    const bookSize = 10.5;
    const detailSize = 8.5;
    const lineHeight = 14;
    let page: PDFPage | null = null;
    let y = pageHeight - margin;
    let sectionStarted = false;

    const startPage = (header = true) => {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      if (!header) return;
      page.drawText('IDARAH- I ADABIYAT- I DELLI', {
        x: margin,
        y,
        size: 9,
        font: bold,
        color: accent,
      });
      y -= 24;
      page.drawText('Publications Catalogue', {
        x: margin,
        y,
        size: titleSize,
        font: bold,
        color: dark,
      });
      y -= 16;
      page.drawText(`${new Date().toLocaleDateString('en-IN', { dateStyle: 'long' })}  |  ${(books ?? []).length} publications`, {
        x: margin,
        y,
        size: 8.5,
        font: regular,
        color: muted,
      });
      y -= 26;
    };

    const ensureRoom = (needed: number) => {
      if (!page || y - needed < margin + 28) {
        startPage(true);
        sectionStarted = false;
      }
    };

    const addFooter = () => {
      if (!page) return;
      const pages = pdf.getPages();
      const pageNumber = pages.indexOf(page) + 1;
      page.drawText(`Idarah-i Adabiyat-i Delli  |  ${pageNumber} / ${pages.length}`, {
        x: margin,
        y: 24,
        size: 7.5,
        font: regular,
        color: muted,
      });
    };

    startPage(true);

    for (const group of sortedGroups) {
      ensureRoom(55);
      if (sectionStarted) y -= 10;
      sectionStarted = true;

      page!.drawText(safeText(group.title), {
        x: margin,
        y,
        size: sectionSize,
        font: bold,
        color: accent,
      });
      y -= 18;
      page!.drawLine({
        start: { x: margin, y },
        end: { x: pageWidth - margin, y },
        thickness: 0.6,
        color: rgb(0.82, 0.78, 0.72),
      });
      y -= 13;

      for (const book of group.books) {
        const title = safeText(book.title, 'Untitled Publication');
        const authors = (book.authors ?? []).filter(Boolean).join(', ');
        const price = typeof book.price === 'number' && Number.isFinite(book.price)
          ? `Rs. ${Math.round(book.price)}`
          : 'Price on request';
        const availability = stockLabel(book.stock);
        const detail = [
          authors ? `by ${authors}` : '',
          `${price}  |  ${availability}`,
        ].filter(Boolean).join('  -  ');

        const titleLines = wrapText(title, bold, bookSize, contentWidth);
        const detailLines = wrapText(detail, regular, detailSize, contentWidth);
        const needed = titleLines.length * lineHeight + detailLines.length * 11 + 12;
        ensureRoom(needed);

        let titleWidth = 0;
        for (const line of titleLines) {
          page!.drawText(line, {
            x: margin,
            y,
            size: bookSize,
            font: bold,
            color: dark,
          });
          titleWidth = Math.max(titleWidth, bold.widthOfTextAtSize(line, bookSize));
          y -= lineHeight;
        }
        addClickableTitle(
          page!,
          pdf,
          title,
          margin,
          y + lineHeight * titleLines.length,
          Math.min(titleWidth, contentWidth),
          titleLines.length * lineHeight,
          `${origin}/books?book=${encodeURIComponent(book._id)}`
        );

        for (const line of detailLines) {
          page!.drawText(line, {
            x: margin,
            y,
            size: detailSize,
            font: regular,
            color: muted,
          });
          y -= 11;
        }
        y -= 12;
      }
    }

    const pages = pdf.getPages();
    for (const pdfPage of pages) {
      const pageNumber = pages.indexOf(pdfPage) + 1;
      pdfPage.drawText(`Idarah-i Adabiyat-i Delli  |  ${pageNumber} / ${pages.length}`, {
        x: margin,
        y: 24,
        size: 7.5,
        font: regular,
        color: muted,
      });
    }

    const bytes = await pdf.save();
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="idarah-catalogue.pdf"',
        'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=900',
        'Content-Length': String(bytes.byteLength),
      },
    });
  } catch (error) {
    console.error('Catalogue PDF generation failed:', error);
    return NextResponse.json(
      { error: 'Unable to generate the catalogue PDF.' },
      { status: 500 }
    );
  }
}
