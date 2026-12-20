import type { APIRoute } from 'astro';
import { getAllBooks } from '../lib/acervo';
import { buildCanonicalUrl } from '../lib/site';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = () => {
  const books = getAllBooks().filter(
    (book) =>
      book.meta.indexar_seo !== false &&
      book.meta.publicacao_publica !== false &&
      book.meta.status_dp !== 'protegido_nao_publicar'
  );
  const today = new Date().toISOString().split('T')[0];

  const urls: Array<{ loc: string; lastmod: string; priority: string }> = [
    { loc: buildCanonicalUrl('/'), lastmod: today, priority: '1.0' },
    { loc: buildCanonicalUrl('/grafo/'), lastmod: today, priority: '0.8' },
    { loc: buildCanonicalUrl('/dominio-publico/'), lastmod: today, priority: '0.8' },
    { loc: buildCanonicalUrl('/restritos/'), lastmod: today, priority: '0.5' },
    { loc: buildCanonicalUrl('/glossarios/'), lastmod: today, priority: '0.7' },
    { loc: buildCanonicalUrl('/sobre/'), lastmod: today, priority: '0.6' },
  ];

  for (const book of books) {
    const lastmod = book.lastModified.toISOString().split('T')[0];
    urls.push({
      loc: buildCanonicalUrl(`/livros/${book.meta.slug}/`),
      lastmod,
      priority: '0.9',
    });

    for (const chapter of book.chapters) {
      urls.push({
        loc: buildCanonicalUrl(`/livros/${book.meta.slug}/${chapter.capSlug}/`),
        lastmod,
        priority: '0.8',
      });
    }
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <priority>${entry.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
