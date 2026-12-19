import fs from 'node:fs';
import path from 'node:path';
import { Marked } from 'marked';
import type { StatusDP } from './site';

export interface BookPdfMeta {
  modo: 'local' | 'externo';
  url: string;
  tamanho_mb: number;
}

export interface BookMeta {
  slug: string;
  titulo_pt: string;
  titulo_original: string;
  autor: string;
  ano_falecimento: number;
  ano_entrada_dp_br: number;
  status_dp: StatusDP;
  idioma_original: string;
  fonte_original_url: string;
  mencao_origem: string;
  resumo: string;
  traducao_ia_revisada: boolean;
  pdf: BookPdfMeta;
}

export interface HeadingItem {
  depth: number;
  id: string;
  text: string;
}

export interface ChapterData {
  fileName: string;
  capSlug: string;
  order: number;
  title: string;
  markdown: string;
  html: string;
  headings: HeadingItem[];
  wordCount: number;
  readingMinutes: number;
}

export interface GlossaryEntry {
  term: string;
  id: string;
  html: string;
  bookSlug: string;
  bookTitle: string;
  bookAuthor: string;
}

export interface BookData {
  folderName: string;
  meta: BookMeta;
  chapters: ChapterData[];
  glossaryHtml: string | null;
  glossaryEntries: GlossaryEntry[];
  totalReadingMinutes: number;
  lastModified: Date;
}

const ACERVO_DIR = path.join(process.cwd(), 'acervo');

function slugifyHeading(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'secao';
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '').trim();
}

export function fileNameToChapterSlug(fileName: string): string {
  const base = fileName.replace(/\.md$/i, '').trim().toLowerCase();
  const normalized = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (/^\d+$/.test(normalized)) {
    return `capitulo-${normalized.padStart(2, '0')}`;
  }
  if (/^\d+-/.test(normalized)) {
    return `capitulo-${normalized}`;
  }
  return normalized || 'capitulo-01';
}

function renderMarkdownWithHeadings(markdown: string): {
  html: string;
  headings: HeadingItem[];
  firstH1: string | null;
} {
  const headings: HeadingItem[] = [];
  const usedIds = new Map<string, number>();
  let firstH1: string | null = null;

  const markedInstance = new Marked({
    gfm: true,
    breaks: false,
  });

  markedInstance.use({
    renderer: {
      heading({ tokens, depth }) {
        const rendered = this.parser.parseInline(tokens);
        const plainText = stripTags(rendered);

        if (depth === 1 && !firstH1) {
          firstH1 = plainText;
        }

        const baseId = slugifyHeading(plainText);
        const count = usedIds.get(baseId) ?? 0;
        usedIds.set(baseId, count + 1);
        const id = count === 0 ? baseId : `${baseId}-${count + 1}`;

        if (depth === 2 || depth === 3) {
          headings.push({ depth, id, text: plainText });
        }

        return `<h${depth} id="${id}">${rendered}</h${depth}>\n`;
      },
    },
  });

  const html = markedInstance.parse(markdown) as string;
  return { html, headings, firstH1 };
}

function parseGlossaryEntries(
  markdown: string,
  meta: BookMeta
): GlossaryEntry[] {
  const entries: GlossaryEntry[] = [];
  const sections = markdown.replace(/\r\n/g, '\n').split(/^##\s+/m);

  // sections[0] é a introdução (# Título + texto introdutório)
  for (let i = 1; i < sections.length; i += 1) {
    const block = sections[i].trim();
    if (!block) continue;
    const newlineIdx = block.indexOf('\n');
    const rawTerm = newlineIdx === -1 ? block : block.slice(0, newlineIdx);
    const bodyMd = newlineIdx === -1 ? '' : block.slice(newlineIdx + 1).trim();

    const markedInline = new Marked({ gfm: true });
    const termPlain = stripTags(markedInline.parseInline(rawTerm) as string);
    const bodyHtml = bodyMd ? (markedInline.parse(bodyMd) as string) : '';

    entries.push({
      term: termPlain,
      id: slugifyHeading(`${meta.slug}-${termPlain}`),
      html: bodyHtml,
      bookSlug: meta.slug,
      bookTitle: meta.titulo_pt,
      bookAuthor: meta.autor,
    });
  }

  return entries;
}

function loadBookFromFolder(folderName: string): BookData | null {
  const bookDir = path.join(ACERVO_DIR, folderName);
  const metaPath = path.join(bookDir, 'meta.json');
  const capitulosDir = path.join(bookDir, 'capitulos');

  if (!fs.existsSync(metaPath) || !fs.existsSync(capitulosDir)) {
    return null;
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as BookMeta;
  let newestMtime = fs.statSync(metaPath).mtimeMs;

  const chapterFiles = fs
    .readdirSync(capitulosDir)
    .filter((file) => file.toLowerCase().endsWith('.md'))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

  const chapters: ChapterData[] = chapterFiles.map((fileName, index) => {
    const filePath = path.join(capitulosDir, fileName);
    const stat = fs.statSync(filePath);
    if (stat.mtimeMs > newestMtime) newestMtime = stat.mtimeMs;

    const markdown = fs.readFileSync(filePath, 'utf-8');
    const { html, headings, firstH1 } = renderMarkdownWithHeadings(markdown);
    const words = markdown
      .replace(/[#>*_`[\]()-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    const capSlug = fileNameToChapterSlug(fileName);
    const fallbackTitle = `Capítulo ${index + 1}`;

    return {
      fileName,
      capSlug,
      order: index + 1,
      title: firstH1 || fallbackTitle,
      markdown,
      html,
      headings,
      wordCount: words,
      readingMinutes: Math.max(1, Math.ceil(words / 210)),
    };
  });

  const glossarioPath = path.join(bookDir, 'glossario.md');
  let glossaryHtml: string | null = null;
  let glossaryEntries: GlossaryEntry[] = [];

  if (fs.existsSync(glossarioPath)) {
    const stat = fs.statSync(glossarioPath);
    if (stat.mtimeMs > newestMtime) newestMtime = stat.mtimeMs;
    const glossaryMd = fs.readFileSync(glossarioPath, 'utf-8').trim();
    if (glossaryMd.length > 0) {
      const rendered = renderMarkdownWithHeadings(glossaryMd);
      glossaryHtml = rendered.html;
      glossaryEntries = parseGlossaryEntries(glossaryMd, meta);
    }
  }

  const totalReadingMinutes = chapters.reduce(
    (sum, cap) => sum + cap.readingMinutes,
    0
  );

  return {
    folderName,
    meta,
    chapters,
    glossaryHtml,
    glossaryEntries,
    totalReadingMinutes,
    lastModified: new Date(newestMtime),
  };
}

let cachedBooks: BookData[] | null = null;

/**
 * Carrega todas as obras válidas em acervo/ cujas pastas NÃO começam com "_".
 * Para pré-visualizar acervo/_modelo/ localmente, defina INCLUDE_MODELO=true.
 */
export function getAllBooks(): BookData[] {
  if (cachedBooks) return cachedBooks;

  if (!fs.existsSync(ACERVO_DIR)) {
    return [];
  }

  const includeModelo = process.env.INCLUDE_MODELO === 'true';

  const folders = fs
    .readdirSync(ACERVO_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) =>
      includeModelo ? !name.startsWith('_') || name === '_modelo' : !name.startsWith('_')
    )
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const books: BookData[] = [];
  for (const folder of folders) {
    const loaded = loadBookFromFolder(folder);
    if (loaded) books.push(loaded);
  }

  books.sort((a, b) => a.meta.titulo_pt.localeCompare(b.meta.titulo_pt, 'pt-BR'));
  cachedBooks = books;
  return books;
}

export function getBookBySlug(slug: string): BookData | undefined {
  return getAllBooks().find((book) => book.meta.slug === slug);
}

export function getAllGlossaryEntries(): GlossaryEntry[] {
  return getAllBooks()
    .flatMap((book) => book.glossaryEntries)
    .sort((a, b) => a.term.localeCompare(b.term, 'pt-BR'));
}
