import catalogueEntries from '@/data/catalogue.json';

export interface CatalogueDocumentEntry {
  title: string;
  author?: string | null;
  category: string;
  price?: string | null;
  status?: 'reprint-forthcoming' | null;
  refKey?: string | null;
}

export interface CatalogueSanityBook {
  _id: string;
  title: string;
  authors?: string[];
  price?: number;
  stock?: number;
  catalogueRef?: string;
  category?: {
    _id?: string;
    title?: string;
  } | null;
  categories?: Array<{
    _id?: string;
    title?: string;
  } | null>;
}

export interface CatalogueIndexEntry {
  title: string;
  author: string;
  price?: number;
  status?: 'coming-soon' | 'reprint-forthcoming';
  bookId?: string;
  refKey?: string;
}

export interface CatalogueCategoryGroup {
  title: string;
  entries: CatalogueIndexEntry[];
}

export function normalizeCatalogueText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0600-\u06ff]+/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleMap(books: CatalogueSanityBook[]) {
  const map = new Map<string, CatalogueSanityBook[]>();
  for (const book of books) {
    const key = normalizeCatalogueText(book.title);
    if (!key) continue;
    map.set(key, [...(map.get(key) ?? []), book]);
  }
  return map;
}

function refMap(books: CatalogueSanityBook[]) {
  const map = new Map<string, CatalogueSanityBook>();
  for (const book of books) {
    const ref = book.catalogueRef?.trim();
    if (ref) map.set(ref, book);
  }
  return map;
}

function parseDocumentPrice(price?: string | null): number | undefined {
  if (!price) return undefined;
  const parsed = Number(String(price).replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function mergeCatalogueIndex(
  books: CatalogueSanityBook[],
  liveCategories: Array<{ title: string }>
): CatalogueCategoryGroup[] {
  const groups = new Map<string, CatalogueIndexEntry[]>();
  const byTitle = titleMap(books);
  const byRef = refMap(books);
  const matchedBookIds = new Set<string>();

  for (const raw of catalogueEntries as CatalogueDocumentEntry[]) {
    const ref = raw.refKey?.trim();
    const titleKey = normalizeCatalogueText(raw.title);
    const matched = ref ? byRef.get(ref) : byTitle.get(titleKey)?.[0];

    const entry: CatalogueIndexEntry = {
      title: raw.title,
      author: raw.author ?? '',
      price: parseDocumentPrice(raw.price),
      status: raw.status === 'reprint-forthcoming' ? 'reprint-forthcoming' : undefined,
      refKey: ref || undefined,
    };

    if (matched) {
      entry.bookId = matched._id;
      entry.status = undefined;
      matchedBookIds.add(matched._id);
    } else {
      entry.status = 'coming-soon';
    }

    const list = groups.get(raw.category) ?? [];
    list.push(entry);
    groups.set(raw.category, list);
  }

  for (const category of liveCategories) {
    if (!groups.has(category.title)) groups.set(category.title, []);
  }

  for (const book of books) {
    const categoryNames = new Map<string, string>();
    if (book.category?.title) categoryNames.set(book.category.title, book.category.title);
    for (const category of book.categories ?? []) {
      if (category?.title) categoryNames.set(category.title, category.title);
    }
    if (categoryNames.size === 0) categoryNames.set('Other Publications', 'Other Publications');

    for (const categoryTitle of categoryNames.values()) {
      const list = groups.get(categoryTitle) ?? [];
      const key = normalizeCatalogueText(book.title);
      const alreadyPresent = list.some((entry) =>
        entry.bookId === book._id ||
        normalizeCatalogueText(entry.title) === key
      );
      if (!alreadyPresent) {
        list.push({
          title: book.title,
          author: (book.authors ?? []).join(', '),
          price: typeof book.price === 'number' ? book.price : undefined,
          status: matchedBookIds.has(book._id) ? undefined : undefined,
          bookId: book._id,
        });
      }
      groups.set(categoryTitle, list);
    }
  }

  return Array.from(groups.entries())
    .filter(([, entries]) => entries.length > 0)
    .sort(([a], [b]) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
    .map(([title, entries]) => ({
      title,
      entries: entries.sort((a, b) =>
        a.title.localeCompare(b.title, 'en', { sensitivity: 'base' })
      ),
    }));
}
