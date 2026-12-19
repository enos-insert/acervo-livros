export const SITE_URL = (
  import.meta.env.SITE ||
  process.env.SITE_URL ||
  'https://acervo-livros.pages.dev'
).replace(/\/+$/, '');

export const SITE_NAME = 'Acervo Literário e Filosófico em Domínio Público';
export const SITE_SHORT_NAME = 'Acervo DP';
export const SITE_DESCRIPTION =
  'Biblioteca aberta de obras literárias e filosóficas em domínio público, com foco em títulos mencionados por Olavo de Carvalho, leitura limpa em Markdown e download gratuito de PDF.';

export type StatusDP =
  | 'dominio_publico'
  | 'em_verificacao'
  | 'dominio_publico_eua'
  | 'restrito'
  | 'protegido_nao_publicar';

export const STATUS_DP_META: Record<
  StatusDP,
  { label: string; shortLabel: string; tone: 'ok' | 'warn' | 'muted' }
> = {
  dominio_publico: {
    label: 'Domínio Público (Brasil)',
    shortLabel: 'Domínio Público',
    tone: 'ok',
  },
  em_verificacao: {
    label: 'Em verificação jurídica',
    shortLabel: 'Em verificação',
    tone: 'warn',
  },
  dominio_publico_eua: {
    label: 'Domínio Público (EUA — verificar BR)',
    shortLabel: 'DP EUA (verificar BR)',
    tone: 'warn',
  },
  restrito: {
    label: 'Direitos em vigor / Restrito',
    shortLabel: 'Restrito',
    tone: 'muted',
  },
  protegido_nao_publicar: {
    label: 'Protegido (quarentena — não publicar)',
    shortLabel: 'Quarentena',
    tone: 'muted',
  },
};

export function formatYear(year: number): string {
  if (!Number.isFinite(year)) return 'N/D';
  return year < 0 ? `${Math.abs(year)} a.C.` : String(year);
}

export function buildCanonicalUrl(pathname: string): string {
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const withTrailingSlash =
    normalized === '/' || normalized.endsWith('/') || /\.[a-z0-9]+$/i.test(normalized)
      ? normalized
      : `${normalized}/`;
  return `${SITE_URL}${withTrailingSlash}`;
}
