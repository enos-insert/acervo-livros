import type { APIRoute } from 'astro';
import { getAllBooks, getAllGlossaryEntries } from '../lib/acervo';
import { DP_TIMELINE_WORKS } from '../lib/dp-timeline';

export interface SearchIndexItem {
  type: 'obra' | 'capitulo' | 'glossario' | 'dp' | 'pagina';
  title: string;
  subtitle: string;
  url: string;
  keywords: string;
}

export const GET: APIRoute = () => {
  const books = getAllBooks().filter(
    (book) =>
      book.meta.publicacao_publica !== false &&
      book.meta.exibir_no_catalogo !== false &&
      book.meta.status_dp !== 'protegido_nao_publicar'
  );
  const glossaryEntries = getAllGlossaryEntries();
  const items: SearchIndexItem[] = [];

  for (const book of books) {
    items.push({
      type: 'obra',
      title: book.meta.titulo_pt,
      subtitle: `${book.meta.autor} · ${book.meta.idioma_original} · ${book.meta.mencao_origem}`,
      url: `/livros/${book.meta.slug}/`,
      keywords: [
        book.meta.titulo_pt,
        book.meta.titulo_original,
        book.meta.autor,
        book.meta.idioma_original,
        book.meta.mencao_origem,
        book.meta.resumo,
      ].join(' '),
    });

    for (const cap of book.chapters) {
      items.push({
        type: 'capitulo',
        title: cap.title,
        subtitle: `${book.meta.titulo_pt} — ${book.meta.autor}`,
        url: `/livros/${book.meta.slug}/${cap.capSlug}/`,
        keywords: `${cap.title} ${book.meta.titulo_pt} ${book.meta.autor}`,
      });
    }
  }

  for (const entry of glossaryEntries) {
    items.push({
      type: 'glossario',
      title: entry.term,
      subtitle: `Glossário · ${entry.bookTitle} (${entry.bookAuthor})`,
      url: `/glossarios/#${entry.id}`,
      keywords: `${entry.term} ${entry.bookTitle} ${entry.bookAuthor}`,
    });
  }

  for (const work of DP_TIMELINE_WORKS) {
    items.push({
      type: 'dp',
      title: `${work.tituloPt} (${work.anoDpBr})`,
      subtitle: `${work.autor} · ${work.idioma} · Entra em DP no Brasil em ${work.anoDpBr}`,
      url: `/dominio-publico/#ano-${work.anoDpBr}`,
      keywords: `${work.tituloPt} ${work.tituloOriginal} ${work.autor} ${work.idioma} ${work.mencao} ${work.anoDpBr}`,
    });
  }

  items.push(
    {
      type: 'pagina',
      title: 'Catálogo de Obras',
      subtitle: 'Página inicial com filtros por idioma, status e origem',
      url: '/',
      keywords: 'catalogo inicio livros obras busca',
    },
    {
      type: 'pagina',
      title: 'Grafo da Bibliografia',
      subtitle: 'Mapa interativo conectando autores, idiomas, séculos e menções',
      url: '/grafo/',
      keywords: 'grafo mapa conexoes bibliografia cof true outspeak jardim das aflicoes',
    },
    {
      type: 'pagina',
      title: 'Linha do Tempo do Domínio Público (2027–2036)',
      subtitle: 'Contagem regressiva até 1º de janeiro de 2027 e próximas obras',
      url: '/dominio-publico/',
      keywords: 'dominio publico 2027 2036 contagem regressiva benda curtius cronograma',
    },
    {
      type: 'pagina',
      title: 'Obras Restritas (Em Espera de Domínio Público)',
      subtitle: 'Registro informativo de obras protegidas por direitos autorais (sem download)',
      url: '/restritos/',
      keywords: 'restritos quarentena direitos autorais protegidos bloqueado espera',
    },
    {
      type: 'pagina',
      title: 'Glossários de Estudo',
      subtitle: 'Termos filosóficos e escolhas de tradução',
      url: '/glossarios/',
      keywords: 'glossario termos definicoes vocabulario filosofia',
    },
    {
      type: 'pagina',
      title: 'Sobre, Metodologia e Lei 9.610/98',
      subtitle: 'Transparência jurídica e tradução assistida por IA',
      url: '/sobre/',
      keywords: 'sobre metodologia lei 9610 direitos autorais transparencia',
    }
  );

  return new Response(JSON.stringify(items), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
