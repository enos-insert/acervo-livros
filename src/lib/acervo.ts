import fs from 'node:fs';
import path from 'node:path';
import { Marked } from 'marked';
import type { StatusDP } from './site';

export interface BookPdfMeta {
  modo: 'local' | 'externo';
  url: string;
  tamanho_mb: number;
}

export interface BookDownloadEntry {
  disponivel: boolean;
  url: string;
  tamanho_mb: number;
  arquivo_origem?: string;
  fonte?: string;
  versao?: string;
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
  capa?: string;
  fonte_original_url: string;
  mencao_origem: string;
  resumo: string;
  nota_restricao?: string;
  traducao_ia_revisada: boolean;
  versao_traducao?: string;
  pdf?: BookPdfMeta;
  publicacao_publica?: boolean;
  exibir_no_catalogo?: boolean;
  indexar_seo?: boolean;
  downloads?: {
    traduzido?: BookDownloadEntry;
    original?: BookDownloadEntry;
  };
}

export interface ResolvedDownload {
  url: string;
  tamanhoMb: number;
  isExternal: boolean;
  fonte?: string;
  versao?: string;
  arquivoOrigem?: string;
}

export interface ResolvedBookDownloads {
  traduzido: ResolvedDownload | null;
  original: ResolvedDownload | null;
}

/**
 * Normaliza os PDFs públicos disponíveis a partir de meta.downloads (preferencial)
 * e faz fallback para meta.pdf quando o livro usa o formato simples.
 */
export function getBookDownloads(meta: BookMeta): ResolvedBookDownloads {
  const toResolved = (entry?: BookDownloadEntry | null): ResolvedDownload | null => {
    if (!entry || !entry.disponivel || !entry.url) return null;
    return {
      url: entry.url,
      tamanhoMb: Number(entry.tamanho_mb) || 0,
      isExternal: /^https?:\/\//i.test(entry.url),
      fonte: entry.fonte,
      versao: entry.versao,
      arquivoOrigem: entry.arquivo_origem,
    };
  };

  let traduzido = toResolved(meta.downloads?.traduzido);
  const original = toResolved(meta.downloads?.original);

  if (!traduzido && meta.pdf?.url) {
    traduzido = {
      url: meta.pdf.url,
      tamanhoMb: Number(meta.pdf.tamanho_mb) || 0,
      isExternal: meta.pdf.modo === 'externo' || /^https?:\/\//i.test(meta.pdf.url),
    };
  }

  return { traduzido, original };
}

/**
 * Retorna true apenas para obras liberadas para publicação pública no site.
 * Obras com status_dp="protegido_nao_publicar", publicacao_publica=false ou
 * exibir_no_catalogo=false permanecem em quarentena e nunca entram no build público.
 */
export function isPublicBookMeta(meta: Partial<BookMeta> | null | undefined): boolean {
  if (!meta) return false;
  if (meta.status_dp === 'protegido_nao_publicar') return false;
  if (meta.publicacao_publica === false) return false;
  if (meta.exibir_no_catalogo === false) return false;
  return true;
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
  glossaryMatchesCount: number;
}

export interface GlossaryEntry {
  term: string;
  termPt: string;
  termOriginal: string | null;
  idiomaOriginal: string;
  definitionText: string;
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
  return (
    input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'secao'
  );
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

function parseGlossaryEntries(markdown: string, meta: BookMeta): GlossaryEntry[] {
  const entries: GlossaryEntry[] = [];
  const sections = markdown.replace(/\r\n/g, '\n').split(/^##\s+/m);

  for (let i = 1; i < sections.length; i += 1) {
    const block = sections[i].trim();
    if (!block) continue;
    const newlineIdx = block.indexOf('\n');
    const rawTerm = newlineIdx === -1 ? block : block.slice(0, newlineIdx);
    const bodyMd = newlineIdx === -1 ? '' : block.slice(newlineIdx + 1).trim();

    const markedInline = new Marked({ gfm: true });
    const termPlain = stripTags(markedInline.parseInline(rawTerm) as string);
    const bodyHtml = bodyMd ? (markedInline.parse(bodyMd) as string) : '';
    const definitionText = stripTags(bodyHtml);

    // Extrai termo em PT e termo original entre parênteses, ex.: "Espírito de síntese (Esprit de synthèse)"
    const parenMatch = termPlain.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    const termPt = parenMatch ? parenMatch[1].trim() : termPlain;
    const termOriginal = parenMatch ? parenMatch[2].trim() : null;

    entries.push({
      term: termPlain,
      termPt,
      termOriginal,
      idiomaOriginal: meta.idioma_original,
      definitionText,
      id: slugifyHeading(`${meta.slug}-${termPlain}`),
      html: bodyHtml,
      bookSlug: meta.slug,
      bookTitle: meta.titulo_pt,
      bookAuthor: meta.autor,
    });
  }

  return entries;
}

const SKIP_GLOSSARY_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'a',
  'button',
  'code',
  'pre',
  'script',
  'style',
]);

/**
 * Cruza o HTML renderizado de um capítulo com os verbetes do glossario.md da obra,
 * envolvendo ocorrências em botões acessíveis com os metadados do termo original e definição.
 */
function annotateHtmlWithGlossary(
  html: string,
  entries: GlossaryEntry[],
  bookSlug: string
): { html: string; count: number } {
  if (entries.length === 0) {
    return { html, count: 0 };
  }

  const lookup = new Map<string, GlossaryEntry>();
  const terms: string[] = [];

  for (const entry of entries) {
    if (entry.termPt.length >= 3) {
      const key = entry.termPt.toLowerCase();
      if (!lookup.has(key)) {
        lookup.set(key, entry);
        terms.push(entry.termPt);
      }
    }
    if (entry.termOriginal && entry.termOriginal.length >= 4) {
      const keyOrig = entry.termOriginal.toLowerCase();
      if (!lookup.has(keyOrig)) {
        lookup.set(keyOrig, entry);
        terms.push(entry.termOriginal);
      }
    }
  }

  if (terms.length === 0) {
    return { html, count: 0 };
  }

  terms.sort((a, b) => b.length - a.length);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(${terms.map(escapeRegex).join('|')})(?![\\p{L}\\p{N}_])`,
    'gui'
  );

  const tokens = html.split(/(<[^>]+>)/g);
  const tagStack: string[] = [];
  let matchesCount = 0;

  const output = tokens.map((token) => {
    if (!token) return token;

    if (token.startsWith('<')) {
      const closeMatch = token.match(/^<\/([a-z0-9]+)/i);
      if (closeMatch) {
        const tag = closeMatch[1].toLowerCase();
        const idx = tagStack.lastIndexOf(tag);
        if (idx !== -1) tagStack.splice(idx, 1);
      } else if (!token.endsWith('/>') && !token.startsWith('<!')) {
        const openMatch = token.match(/^<([a-z0-9]+)/i);
        if (openMatch) {
          const tag = openMatch[1].toLowerCase();
          if (SKIP_GLOSSARY_TAGS.has(tag)) {
            tagStack.push(tag);
          }
        }
      }
      return token;
    }

    if (tagStack.length > 0) {
      return token;
    }

    return token.replace(pattern, (matched) => {
      const entry = lookup.get(matched.toLowerCase());
      if (!entry) return matched;
      matchesCount += 1;

      const attrs = [
        'type="button"',
        'class="glossary-term"',
        `data-glossary-term="${escapeAttr(entry.termPt)}"`,
        `data-glossary-original="${escapeAttr(entry.termOriginal || '')}"`,
        `data-glossary-lang="${escapeAttr(entry.idiomaOriginal)}"`,
        `data-glossary-def="${escapeAttr(entry.definitionText)}"`,
        `data-glossary-href="/livros/${escapeAttr(bookSlug)}/#glossario"`,
        'aria-haspopup="dialog"',
        'aria-expanded="false"',
      ].join(' ');

      return `<button ${attrs}>${matched}</button>`;
    });
  });

  return { html: output.join(''), count: matchesCount };
}

function loadBookFromFolder(folderName: string): BookData | null {
  const bookDir = path.join(ACERVO_DIR, folderName);
  const metaPath = path.join(bookDir, 'meta.json');
  const capitulosDir = path.join(bookDir, 'capitulos');

  if (!fs.existsSync(metaPath)) {
    return null;
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as BookMeta;

  // Bloqueio estrito de quarentena: nunca renderizar capítulos, glossário ou ficha pública
  if (!isPublicBookMeta(meta)) {
    return null;
  }

  const hasCapitulosDir = fs.existsSync(capitulosDir) && fs.statSync(capitulosDir).isDirectory();
  const resolvedDownloads = getBookDownloads(meta);
  const hasAnyDownload = Boolean(resolvedDownloads.traduzido || resolvedDownloads.original);

  if (!hasCapitulosDir && !hasAnyDownload) {
    return null;
  }

  let newestMtime = fs.statSync(metaPath).mtimeMs;

  // Carrega glossário primeiro para cruzar termos inline nos capítulos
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

  const chapterFiles = hasCapitulosDir
    ? fs
        .readdirSync(capitulosDir)
        .filter((file) => file.toLowerCase().endsWith('.md'))
        .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
    : [];

  const chapters: ChapterData[] = chapterFiles.map((fileName, index) => {
    const filePath = path.join(capitulosDir, fileName);
    const stat = fs.statSync(filePath);
    if (stat.mtimeMs > newestMtime) newestMtime = stat.mtimeMs;

    const markdown = fs.readFileSync(filePath, 'utf-8');
    const { html: baseHtml, headings, firstH1 } = renderMarkdownWithHeadings(markdown);
    const annotated = annotateHtmlWithGlossary(baseHtml, glossaryEntries, meta.slug);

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
      html: annotated.html,
      headings,
      wordCount: words,
      readingMinutes: Math.max(1, Math.ceil(words / 210)),
      glossaryMatchesCount: annotated.count,
    };
  });

  const totalReadingMinutes = chapters.reduce((sum, cap) => sum + cap.readingMinutes, 0);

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

export interface RestrictedBookPreview {
  slug: string;
  titulo_pt: string;
  titulo_original: string;
  autor: string;
  idioma_original: string;
  mencao_origem: string;
  status_dp: StatusDP;
  capa?: string;
  resumo?: string;
  nota_restricao?: string;
  ano_falecimento?: number;
  ano_entrada_dp_br?: number;
}

/**
 * Retorna exclusivamente metadados bibliográficos públicos de obras em quarentena
 * ou com direitos autorais em vigor, para listagem informativa na página /restritos/.
 * Nunca expõe caminhos de arquivos, downloads, capítulos ou texto integral.
 */
export function getRestrictedBooksPreview(): RestrictedBookPreview[] {
  if (!fs.existsSync(ACERVO_DIR)) {
    return [];
  }

  const folders = fs
    .readdirSync(ACERVO_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith('_'))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const restricted: RestrictedBookPreview[] = [];

  for (const folder of folders) {
    const metaPath = path.join(ACERVO_DIR, folder, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as Partial<BookMeta>;
    const isRestricted =
      meta.status_dp === 'protegido_nao_publicar' ||
      meta.status_dp === 'restrito' ||
      meta.publicacao_publica === false;

    if (!isRestricted || !meta.slug || !meta.titulo_pt || !meta.autor) continue;

    restricted.push({
      slug: meta.slug,
      titulo_pt: meta.titulo_pt,
      titulo_original: meta.titulo_original || meta.titulo_pt,
      autor: meta.autor,
      idioma_original: meta.idioma_original || 'N/D',
      mencao_origem: meta.mencao_origem || 'Bibliografia de referência',
      status_dp: meta.status_dp || 'protegido_nao_publicar',
      capa: meta.capa,
      resumo: meta.resumo,
      nota_restricao: meta.nota_restricao,
      ano_falecimento: meta.ano_falecimento,
      ano_entrada_dp_br: meta.ano_entrada_dp_br,
    });
  }

  return restricted.sort((a, b) => a.titulo_pt.localeCompare(b.titulo_pt, 'pt-BR'));
}

export function getAllGlossaryEntries(): GlossaryEntry[] {
  return getAllBooks()
    .flatMap((book) => book.glossaryEntries)
    .sort((a, b) => a.term.localeCompare(b.term, 'pt-BR'));
}
