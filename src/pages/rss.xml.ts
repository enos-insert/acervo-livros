import type { APIRoute } from 'astro';
import { getAllBooks } from '../lib/acervo';
import { SITE_DESCRIPTION, SITE_NAME, buildCanonicalUrl } from '../lib/site';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = () => {
  const books = getAllBooks()
    .filter(
      (book) =>
        book.meta.indexar_seo !== false &&
        book.meta.publicacao_publica !== false &&
        book.meta.status_dp !== 'protegido_nao_publicar'
    )
    .sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());

  const siteUrl = buildCanonicalUrl('/');
  const rssUrl = buildCanonicalUrl('/rss.xml');
  const buildDate = new Date().toUTCString();

  const itemsXml = books
    .map((book) => {
      const bookUrl = buildCanonicalUrl(`/livros/${book.meta.slug}/`);
      const pubDate = book.lastModified.toUTCString();
      const summary = `${book.meta.resumo} Autor: ${book.meta.autor}. Idioma original: ${book.meta.idioma_original}. Origem: ${book.meta.mencao_origem}.`;

      return `    <item>
      <title>${escapeXml(`${book.meta.titulo_pt} — ${book.meta.autor}`)}</title>
      <link>${escapeXml(bookUrl)}</link>
      <guid isPermaLink="true">${escapeXml(bookUrl)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(summary)}</description>
      <category>${escapeXml(book.meta.idioma_original)}</category>
      <category>${escapeXml(book.meta.mencao_origem)}</category>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_NAME)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(SITE_DESCRIPTION)}</description>
    <language>pt-BR</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${escapeXml(rssUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
    },
  });
};
