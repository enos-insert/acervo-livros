import { getAllBooks } from './acervo';
import { DP_TIMELINE_WORKS } from './dp-timeline';

export type GraphNodeType = 'autor' | 'idioma' | 'seculo' | 'mencao';

export interface GraphNode {
  id: string;
  label: string;
  type: GraphNodeType;
  subtitle: string;
  details: string;
  href?: string;
  inCatalog?: boolean;
  mencoes?: string[];
}

export interface GraphEdge {
  source: string;
  target: string;
  kind: 'idioma' | 'seculo' | 'mencao';
}

export interface BibliographyGraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

interface SeedAuthor {
  autor: string;
  obra: string;
  idioma: string;
  anoFalecimento: number;
  anoDpBr: number;
  mencoes: string[];
  nota: string;
}

const CLASSIC_SEED_AUTHORS: SeedAuthor[] = [
  {
    autor: 'Aristóteles',
    obra: 'Organon · Metafísica · Ética a Nicômaco',
    idioma: 'Grego',
    anoFalecimento: -322,
    anoDpBr: 0,
    mencoes: ['COF', 'O Jardim das Aflições'],
    nota: 'Fundamento lógico, ontológico e da teoria dos quatro discursos na bibliografia central.',
  },
  {
    autor: 'São Tomás de Aquino',
    obra: 'Suma Teológica · O Ente e a Essência',
    idioma: 'Latim',
    anoFalecimento: 1274,
    anoDpBr: 1345,
    mencoes: ['COF', 'O Jardim das Aflições'],
    nota: 'Síntese escolástica entre metafísica clássica e tradição cristã.',
  },
  {
    autor: 'Henri Bergson',
    obra: 'As Duas Fontes da Moral e da Religião',
    idioma: 'Francês',
    anoFalecimento: 1941,
    anoDpBr: 2012,
    mencoes: ['COF', 'O Jardim das Aflições'],
    nota: 'Crítica ao cientificismo determinista e investigação da duração e da experiência interior.',
  },
  {
    autor: 'Edmund Husserl',
    obra: 'Investigações Lógicas · A Crise das Ciências Europeias',
    idioma: 'Alemão',
    anoFalecimento: 1938,
    anoDpBr: 2009,
    mencoes: ['COF', 'O Jardim das Aflições'],
    nota: 'Fundador da fenomenologia e da crítica rigorosa ao psicologismo.',
  },
  {
    autor: 'Georges Bernanos',
    obra: 'Diário de um Pároco de Aldeia · A França contra os Robôs',
    idioma: 'Francês',
    anoFalecimento: 1948,
    anoDpBr: 2019,
    mencoes: ['COF', 'True OutSpeak'],
    nota: 'Diagnóstico espiritual da modernidade técnica e da perda de liberdade interior.',
  },
  {
    autor: 'G. K. Chesterton',
    obra: 'Ortodoxia · O Homem Eterno',
    idioma: 'Inglês',
    anoFalecimento: 1936,
    anoDpBr: 2007,
    mencoes: ['COF', 'True OutSpeak'],
    nota: 'Defesa do senso comum, da imaginação moral e da tradição ocidental.',
  },
  {
    autor: 'Maurice Blondel',
    obra: 'A Ação (L’Action)',
    idioma: 'Francês',
    anoFalecimento: 1949,
    anoDpBr: 2020,
    mencoes: ['COF'],
    nota: 'Filosofia da ação humana como mediação entre conhecimento, vontade e transcendência.',
  },
  {
    autor: 'Louis Lavelle',
    obra: 'A Presença Total · O Erro de Narciso',
    idioma: 'Francês',
    anoFalecimento: 1951,
    anoDpBr: 2022,
    mencoes: ['COF'],
    nota: 'Metafísica da participação no ser e da consciência como ato presente.',
  },
  {
    autor: 'René Guénon',
    obra: 'A Crise do Mundo Moderno · O Reino da Quantidade',
    idioma: 'Francês',
    anoFalecimento: 1951,
    anoDpBr: 2022,
    mencoes: ['COF', 'O Jardim das Aflições'],
    nota: 'Análise simbólica e crítica da redução quantitativa na civilização moderna.',
  },
  {
    autor: 'José Ortega y Gasset',
    obra: 'A Rebelião das Massas · Meditações do Quixote',
    idioma: 'Espanhol',
    anoFalecimento: 1955,
    anoDpBr: 2026,
    mencoes: ['COF', 'True OutSpeak', 'O Jardim das Aflições'],
    nota: 'Filosofia da razão vital, da circunstância histórica e da crise cultural europeia.',
  },
];

function slugifyId(prefix: string, label: string): string {
  const clean = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}:${clean}`;
}

function getCenturyLabel(anoFalecimento: number): string {
  if (anoFalecimento < 0) return 'Antiguidade';
  if (anoFalecimento < 1500) return 'Idade Média';
  const century = Math.ceil(anoFalecimento / 100);
  const romans: Record<number, string> = {
    16: 'Século XVI',
    17: 'Século XVII',
    18: 'Século XVIII',
    19: 'Século XIX',
    20: 'Século XX',
    21: 'Século XXI',
  };
  return romans[century] || `Século ${century}`;
}

function extractMencoes(raw: string): string[] {
  const found = new Set<string>();
  const lower = raw.toLowerCase();
  if (lower.includes('cof') || lower.includes('seminário')) found.add('COF');
  if (lower.includes('true outspeak') || lower.includes('tos')) found.add('True OutSpeak');
  if (lower.includes('jardim')) found.add('O Jardim das Aflições');
  if (found.size === 0 && raw.trim()) {
    found.add(raw.split('/')[0].trim());
  }
  return Array.from(found);
}

export function buildBibliographyGraph(): BibliographyGraphData {
  const nodeMap = new Map<string, GraphNode>();
  const edgeSet = new Set<string>();
  const edges: GraphEdge[] = [];

  const ensureNode = (node: GraphNode) => {
    const existing = nodeMap.get(node.id);
    if (!existing) {
      nodeMap.set(node.id, node);
    } else if (node.inCatalog && !existing.inCatalog) {
      nodeMap.set(node.id, { ...existing, ...node });
    }
  };

  const addEdge = (source: string, target: string, kind: GraphEdge['kind']) => {
    const key = `${source}->${target}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push({ source, target, kind });
  };

  const registerAuthor = (params: {
    autor: string;
    subtitle: string;
    details: string;
    idioma: string;
    anoFalecimento: number;
    mencoes: string[];
    href?: string;
    inCatalog?: boolean;
  }) => {
    const authorId = slugifyId('autor', params.autor);
    const idiomaId = slugifyId('idioma', params.idioma);
    const seculoLabel = getCenturyLabel(params.anoFalecimento);
    const seculoId = slugifyId('seculo', seculoLabel);

    ensureNode({
      id: authorId,
      label: params.autor,
      type: 'autor',
      subtitle: params.subtitle,
      details: params.details,
      href: params.href,
      inCatalog: params.inCatalog,
      mencoes: params.mencoes,
    });

    ensureNode({
      id: idiomaId,
      label: params.idioma,
      type: 'idioma',
      subtitle: 'Idioma original',
      details: `Obras e autores redigidos originalmente em ${params.idioma}.`,
    });

    ensureNode({
      id: seculoId,
      label: seculoLabel,
      type: 'seculo',
      subtitle: 'Época / Século',
      details: `Autores cujo arco biográfico se encerra em ${seculoLabel.toLowerCase()}.`,
    });

    addEdge(authorId, idiomaId, 'idioma');
    addEdge(authorId, seculoId, 'seculo');

    for (const mencao of params.mencoes) {
      const mencaoId = slugifyId('mencao', mencao);
      ensureNode({
        id: mencaoId,
        label: mencao,
        type: 'mencao',
        subtitle: 'Origem da menção bibliográfica',
        details: `Autores e títulos frequentemente comentados ou indicados em ${mencao}.`,
      });
      addEdge(authorId, mencaoId, 'mencao');
    }
  };

  // 1. Livros efetivamente publicados no acervo/
  for (const book of getAllBooks()) {
    registerAuthor({
      autor: book.meta.autor,
      subtitle: `${book.meta.titulo_pt} · No acervo`,
      details: book.meta.resumo,
      idioma: book.meta.idioma_original,
      anoFalecimento: book.meta.ano_falecimento,
      mencoes: extractMencoes(book.meta.mencao_origem),
      href: `/livros/${book.meta.slug}/`,
      inCatalog: true,
    });
  }

  // 2. Clássicos já em domínio público da bibliografia de referência
  for (const seed of CLASSIC_SEED_AUTHORS) {
    registerAuthor({
      autor: seed.autor,
      subtitle: `${seed.obra} · DP no Brasil`,
      details: seed.nota,
      idioma: seed.idioma,
      anoFalecimento: seed.anoFalecimento,
      mencoes: seed.mencoes,
    });
  }

  // 3. Principais autores da fila de Domínio Público (2027–2036)
  const timelineHighlights = DP_TIMELINE_WORKS.filter((w) =>
    [
      'Julien Benda',
      'Ernst Robert Curtius',
      'Werner Jaeger',
      'C. S. Lewis',
      'Alexandre Koyré',
      'T. S. Eliot',
      'Albert Camus',
    ].includes(w.autor)
  );

  for (const work of timelineHighlights) {
    registerAuthor({
      autor: work.autor,
      subtitle: `${work.tituloPt} · DP BR em ${work.anoDpBr}`,
      details: work.nota,
      idioma: work.idioma,
      anoFalecimento: work.anoFalecimento,
      mencoes: extractMencoes(work.mencao),
      href: `/dominio-publico/#ano-${work.anoDpBr}`,
    });
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges,
  };
}
