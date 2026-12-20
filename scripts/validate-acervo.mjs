#!/usr/bin/env node
/**
 * Valida todas as pastas de obras em acervo/ (excluindo pastas que começam com "_"),
 * além de verificar a integridade estrutural do template acervo/_modelo/.
 *
 * Regras verificadas:
 * - Presença e schema completo de meta.json
 * - Coerência de slug (kebab-case, igual ao nome da pasta, sem duplicatas)
 * - Coerência jurídica do status de Domínio Público no Brasil (Lei 9.610/98, art. 41)
 * - Existência de capítulos válidos em Markdown
 * - Limite de 25 MiB do Cloudflare Pages para PDFs em modo "local"
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT_DIR = process.cwd();
const ACERVO_DIR = path.join(ROOT_DIR, 'acervo');
const CURRENT_YEAR = new Date().getFullYear();

const VALID_STATUS_DP = new Set([
  'dominio_publico',
  'em_verificacao',
  'dominio_publico_eua',
  'restrito',
  'protegido_nao_publicar',
]);

const VALID_PDF_MODES = new Set(['local', 'externo']);
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CLOUDFLARE_PAGES_MAX_MB = 25;
const PUBLIC_DOWNLOADS_DIR = path.join(ROOT_DIR, 'public', 'downloads');

const errors = [];
const warnings = [];
const seenSlugs = new Map();
let publishedCount = 0;
let quarantinedCount = 0;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidHttpUrl(value) {
  if (!isNonEmptyString(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function addError(folderName, message) {
  errors.push(`[${folderName}] ${message}`);
}

function addWarning(folderName, message) {
  warnings.push(`[${folderName}] ${message}`);
}

function pointsToPublicPath(urlValue) {
  if (!isNonEmptyString(urlValue)) return false;
  const normalized = urlValue.trim().replace(/\\/g, '/').toLowerCase();
  return (
    normalized.startsWith('/downloads/') ||
    normalized.startsWith('downloads/') ||
    normalized.startsWith('public/') ||
    normalized.startsWith('/public/')
  );
}

function validateDownloadEntry(folderName, key, entry, { isQuarantined = false, isTemplate = false } = {}) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    addError(folderName, `Campo "downloads.${key}" deve ser um objeto { disponivel, url, tamanho_mb }.`);
    return;
  }

  if (typeof entry.disponivel !== 'boolean') {
    addError(folderName, `Campo "downloads.${key}.disponivel" deve ser booleano (true ou false).`);
  }

  if (!isNonEmptyString(entry.url)) {
    addError(folderName, `Campo "downloads.${key}.url" é obrigatório.`);
  } else if (isQuarantined) {
    if (pointsToPublicPath(entry.url)) {
      addError(
        folderName,
        `BLOQUEIO DE QUARENTENA: "downloads.${key}.url" ("${entry.url}") aponta para área pública (public/ ou /downloads/). Use acervo/<slug>/arquivos/ ou bucket privado no R2.`
      );
    }
  } else if (entry.disponivel) {
    const isExternal = isValidHttpUrl(entry.url);
    const isLocalRoot = entry.url.startsWith('/');
    if (!isExternal && !isLocalRoot) {
      addError(
        folderName,
        `Para obra pública, "downloads.${key}.url" deve começar com "/" (local em public/) ou ser uma URL completa http(s):// (encontrado "${entry.url}").`
      );
    }

    if (isLocalRoot && !isTemplate) {
      const localPdfPath = path.join(ROOT_DIR, 'public', entry.url.replace(/^\/+/, ''));
      if (!fs.existsSync(localPdfPath)) {
        addWarning(
          folderName,
          `PDF local referenciado em "downloads.${key}.url" ("${entry.url}") ainda não existe em public/.`
        );
      } else {
        const sizeMb = fs.statSync(localPdfPath).size / (1024 * 1024);
        if (sizeMb > CLOUDFLARE_PAGES_MAX_MB) {
          addError(
            folderName,
            `Arquivo "${localPdfPath}" possui ${sizeMb.toFixed(2)} MiB e excede o limite de ${CLOUDFLARE_PAGES_MAX_MB} MiB do Cloudflare Pages. Remova de public/downloads/ e use URL externa/R2.`
          );
        }
      }
    }
  }

  if (
    typeof entry.tamanho_mb !== 'number' ||
    !Number.isFinite(entry.tamanho_mb) ||
    entry.tamanho_mb < 0
  ) {
    addError(
      folderName,
      `Campo "downloads.${key}.tamanho_mb" deve ser um número finito maior ou igual a 0.`
    );
  } else if (!isQuarantined && entry.disponivel && isNonEmptyString(entry.url) && entry.url.startsWith('/') && entry.tamanho_mb > CLOUDFLARE_PAGES_MAX_MB) {
    addError(
      folderName,
      `PDF local em "downloads.${key}" com ${entry.tamanho_mb} MiB excede o limite de ${CLOUDFLARE_PAGES_MAX_MB} MiB do Cloudflare Pages. Hospede em R2/externo.`
    );
  }
}

function validateBookFolder(folderName, { isTemplate = false } = {}) {
  const bookDir = path.join(ACERVO_DIR, folderName);
  const metaPath = path.join(bookDir, 'meta.json');

  if (!fs.existsSync(metaPath)) {
    addError(folderName, 'Arquivo obrigatório "meta.json" não encontrado.');
    return;
  }

  let meta;
  try {
    const raw = fs.readFileSync(metaPath, 'utf-8');
    meta = JSON.parse(raw);
  } catch (err) {
    addError(folderName, `Falha ao interpretar JSON de meta.json: ${err.message}`);
    return;
  }

  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    addError(folderName, 'meta.json deve conter um objeto JSON válido.');
    return;
  }

  // 0. Flags de publicação e quarentena
  for (const flag of ['publicacao_publica', 'exibir_no_catalogo', 'indexar_seo']) {
    if (meta[flag] !== undefined && typeof meta[flag] !== 'boolean') {
      addError(folderName, `Campo "${flag}" deve ser booleano (true ou false).`);
    }
  }

  const isProtected = meta.status_dp === 'protegido_nao_publicar';
  const isQuarantined =
    isProtected || meta.publicacao_publica === false || meta.exibir_no_catalogo === false;

  if (!isTemplate) {
    if (isQuarantined) {
      quarantinedCount += 1;
    } else {
      publishedCount += 1;
    }
  }

  // Bloqueio rígido de segurança: impede ativar publicação pública em obra protegida
  if (isProtected) {
    if (meta.publicacao_publica !== false) {
      addError(
        folderName,
        'BLOQUEIO DE QUARENTENA: obra com status_dp="protegido_nao_publicar" não pode ter publicacao_publica diferente de false. Build interrompido para evitar publicação indevida.'
      );
    }
    if (meta.exibir_no_catalogo !== false) {
      addError(
        folderName,
        'BLOQUEIO DE QUARENTENA: obra com status_dp="protegido_nao_publicar" exige exibir_no_catalogo: false.'
      );
    }
    if (meta.indexar_seo !== false) {
      addError(
        folderName,
        'BLOQUEIO DE QUARENTENA: obra com status_dp="protegido_nao_publicar" exige indexar_seo: false.'
      );
    }
  }

  // 1. Slug
  if (!isNonEmptyString(meta.slug)) {
    addError(folderName, 'Campo "slug" é obrigatório e deve ser uma string não vazia.');
  } else {
    if (!SLUG_REGEX.test(meta.slug)) {
      addError(
        folderName,
        `Slug "${meta.slug}" inválido. Use apenas letras minúsculas sem acento, números e hifens (ex.: "ensaio-sobre-o-entendimento").`
      );
    }

    if (!isTemplate && meta.slug !== folderName) {
      addError(
        folderName,
        `Inconsistência de slug: pasta "${folderName}" não corresponde a meta.slug "${meta.slug}".`
      );
    }

    if (!isTemplate) {
      if (seenSlugs.has(meta.slug)) {
        addError(
          folderName,
          `Slug duplicado "${meta.slug}" (já usado pela pasta "${seenSlugs.get(meta.slug)}").`
        );
      } else {
        seenSlugs.set(meta.slug, folderName);
      }
    }

    // Garante que nenhuma obra em quarentena tenha PDF exposto em public/downloads/
    if (isQuarantined && fs.existsSync(PUBLIC_DOWNLOADS_DIR)) {
      const exposedFiles = fs
        .readdirSync(PUBLIC_DOWNLOADS_DIR)
        .filter((file) => file.toLowerCase().includes(meta.slug.toLowerCase()));
      if (exposedFiles.length > 0) {
        addError(
          folderName,
          `BLOQUEIO DE QUARENTENA: arquivo(s) protegido(s) encontrado(s) em public/downloads/: ${exposedFiles.join(', ')}. Remova-os da pasta pública.`
        );
      }
    }
  }

  // 2. Campos textuais obrigatórios
  const requiredStrings = [
    'titulo_pt',
    'titulo_original',
    'autor',
    'idioma_original',
    'mencao_origem',
  ];
  if (!isQuarantined) {
    requiredStrings.push('resumo');
  }

  for (const field of requiredStrings) {
    if (!isNonEmptyString(meta[field])) {
      addError(folderName, `Campo "${field}" é obrigatório e deve ser uma string não vazia.`);
    }
  }

  // 3. URL da fonte original (obrigatória para obras públicas; opcional em quarentena)
  if (!isQuarantined || meta.fonte_original_url !== undefined) {
    if (!isValidHttpUrl(meta.fonte_original_url)) {
      addError(
        folderName,
        'Campo "fonte_original_url" deve ser uma URL válida começando com http:// ou https://.'
      );
    }
  }

  // 3b. Capa original opcional (ex.: "/capas/<slug>.jpg" em public/capas/)
  if (meta.capa !== undefined) {
    if (!isNonEmptyString(meta.capa)) {
      addError(folderName, 'Campo "capa" deve ser uma string não vazia quando informado.');
    } else if (!isValidHttpUrl(meta.capa) && !meta.capa.startsWith('/')) {
      addError(
        folderName,
        `Campo "capa" inválido ("${meta.capa}"). Use caminho relativo começando com "/" (ex.: "/capas/${meta.slug}.jpg") ou URL http(s)://.`
      );
    } else if (meta.capa.startsWith('/') && !isTemplate) {
      const localCoverPath = path.join(ROOT_DIR, 'public', meta.capa.replace(/^\/+/, ''));
      if (!fs.existsSync(localCoverPath)) {
        addWarning(
          folderName,
          `Imagem de capa referenciada em "${meta.capa}" não encontrada em public/.`
        );
      }
    }
  }

  // 4. Datas e status de Domínio Público (Lei 9.610/98, art. 41)
  if (!isNonEmptyString(meta.status_dp) || !VALID_STATUS_DP.has(meta.status_dp)) {
    addError(
      folderName,
      `Campo "status_dp" inválido ("${meta.status_dp}"). Valores aceitos: ${[...VALID_STATUS_DP].join(', ')}.`
    );
  }

  const hasAnoFalecimento = Number.isInteger(meta.ano_falecimento);
  const hasAnoDp = Number.isInteger(meta.ano_entrada_dp_br);

  if (!isQuarantined || meta.ano_falecimento !== undefined) {
    if (!hasAnoFalecimento) {
      addError(
        folderName,
        'Campo "ano_falecimento" deve ser um número inteiro (use números negativos para datas a.C.).'
      );
    }
  }

  if (!isQuarantined || meta.ano_entrada_dp_br !== undefined) {
    if (!hasAnoDp) {
      addError(folderName, 'Campo "ano_entrada_dp_br" deve ser um número inteiro.');
    }
  }

  if (hasAnoFalecimento && hasAnoDp) {
    // Regra brasileira: 70 anos contados a partir de 1º de janeiro do ano subsequente ao falecimento (ano_falecimento + 71)
    if (meta.ano_falecimento >= 1800) {
      const expectedDpYear = meta.ano_falecimento + 71;
      if (meta.ano_entrada_dp_br !== expectedDpYear) {
        addError(
          folderName,
          `Cálculo de domínio público (Lei 9.610/98, art. 41) divergente: para ano_falecimento=${meta.ano_falecimento}, espera-se ano_entrada_dp_br=${expectedDpYear} (encontrado ${meta.ano_entrada_dp_br}).`
        );
      }
    }

    if (meta.status_dp === 'dominio_publico' && meta.ano_entrada_dp_br > CURRENT_YEAR) {
      addError(
        folderName,
        `Obra marcada como "dominio_publico", mas ano_entrada_dp_br (${meta.ano_entrada_dp_br}) é posterior ao ano atual (${CURRENT_YEAR}). Altere status_dp para "em_verificacao" ou "restrito".`
      );
    }

    if (
      !isProtected &&
      meta.status_dp !== 'dominio_publico' &&
      meta.ano_entrada_dp_br <= CURRENT_YEAR
    ) {
      addWarning(
        folderName,
        `ano_entrada_dp_br (${meta.ano_entrada_dp_br}) já é menor ou igual ao ano atual (${CURRENT_YEAR}), mas status_dp está como "${meta.status_dp}". Confirme se já pode ser marcado como "dominio_publico".`
      );
    }
  }

  // 5. Revisão de tradução (obrigatória para obras públicas)
  if (!isQuarantined || meta.traducao_ia_revisada !== undefined) {
    if (typeof meta.traducao_ia_revisada !== 'boolean') {
      addError(folderName, 'Campo "traducao_ia_revisada" deve ser booleano (true ou false).');
    }
  }

  // 6. Bloco PDF / Downloads
  let hasPublicDownload = false;

  if (isQuarantined) {
    if (meta.pdf && pointsToPublicPath(meta.pdf.url)) {
      addError(
        folderName,
        `BLOQUEIO DE QUARENTENA: "pdf.url" ("${meta.pdf.url}") não pode apontar para public/ ou /downloads/.`
      );
    }

    if (meta.downloads !== undefined) {
      if (!meta.downloads || typeof meta.downloads !== 'object' || Array.isArray(meta.downloads)) {
        addError(folderName, 'Campo "downloads" deve ser um objeto { traduzido, original }.');
      } else {
        if (meta.downloads.traduzido !== undefined) {
          validateDownloadEntry(folderName, 'traduzido', meta.downloads.traduzido, {
            isQuarantined: true,
            isTemplate,
          });
        }
        if (meta.downloads.original !== undefined) {
          validateDownloadEntry(folderName, 'original', meta.downloads.original, {
            isQuarantined: true,
            isTemplate,
          });
        }
      }
    }
  } else {
    const hasDownloadsBlock =
      meta.downloads !== undefined &&
      meta.downloads !== null &&
      typeof meta.downloads === 'object' &&
      !Array.isArray(meta.downloads);
    const hasPdfBlock =
      meta.pdf !== undefined &&
      meta.pdf !== null &&
      typeof meta.pdf === 'object' &&
      !Array.isArray(meta.pdf);

    if (!hasDownloadsBlock && !hasPdfBlock) {
      addError(
        folderName,
        'Obra pública exige bloco "downloads" ({ traduzido, original }) ou bloco "pdf" ({ modo, url, tamanho_mb }).'
      );
    }

    if (meta.downloads !== undefined) {
      if (!hasDownloadsBlock) {
        addError(folderName, 'Campo "downloads" deve ser um objeto { traduzido, original }.');
      } else {
        if (meta.downloads.traduzido !== undefined) {
          validateDownloadEntry(folderName, 'traduzido', meta.downloads.traduzido, {
            isQuarantined: false,
            isTemplate,
          });
          if (meta.downloads.traduzido?.disponivel && isNonEmptyString(meta.downloads.traduzido?.url)) {
            hasPublicDownload = true;
          }
        }
        if (meta.downloads.original !== undefined) {
          validateDownloadEntry(folderName, 'original', meta.downloads.original, {
            isQuarantined: false,
            isTemplate,
          });
          if (meta.downloads.original?.disponivel && isNonEmptyString(meta.downloads.original?.url)) {
            hasPublicDownload = true;
          }
        }
      }
    }

    if (hasPdfBlock) {
      if (!VALID_PDF_MODES.has(meta.pdf.modo)) {
        addError(
          folderName,
          `Campo "pdf.modo" inválido ("${meta.pdf.modo}"). Use "local" ou "externo".`
        );
      }

      if (!isNonEmptyString(meta.pdf.url)) {
        addError(folderName, 'Campo "pdf.url" é obrigatório.');
      } else if (meta.pdf.modo === 'externo' && !isValidHttpUrl(meta.pdf.url)) {
        addError(
          folderName,
          `Para pdf.modo="externo", "pdf.url" deve ser uma URL completa http(s):// (encontrado "${meta.pdf.url}").`
        );
      } else if (meta.pdf.modo === 'local' && !meta.pdf.url.startsWith('/')) {
        addError(
          folderName,
          `Para pdf.modo="local", "pdf.url" deve ser um caminho relativo à raiz começando com "/" (ex.: "/downloads/${meta.slug}.pdf").`
        );
      } else {
        hasPublicDownload = true;
      }

      if (typeof meta.pdf.tamanho_mb !== 'number' || !Number.isFinite(meta.pdf.tamanho_mb) || meta.pdf.tamanho_mb < 0) {
        addError(folderName, 'Campo "pdf.tamanho_mb" deve ser um número finito maior ou igual a 0.');
      } else if (meta.pdf.modo === 'local' && meta.pdf.tamanho_mb > CLOUDFLARE_PAGES_MAX_MB) {
        addError(
          folderName,
          `PDF local com ${meta.pdf.tamanho_mb} MB excede o limite de ${CLOUDFLARE_PAGES_MAX_MB} MiB do Cloudflare Pages. Hospede o arquivo no Cloudflare R2 e use pdf.modo="externo".`
        );
      }

      if (!isTemplate && meta.pdf.modo === 'local' && isNonEmptyString(meta.pdf.url)) {
        const localPdfPath = path.join(ROOT_DIR, 'public', meta.pdf.url.replace(/^\/+/, ''));
        if (!fs.existsSync(localPdfPath)) {
          addWarning(
            folderName,
            `PDF local referenciado em "${meta.pdf.url}" ainda não existe em public/. Execute "npm run build:pdf" antes de publicar.`
          );
        } else {
          const sizeMb = fs.statSync(localPdfPath).size / (1024 * 1024);
          if (sizeMb > CLOUDFLARE_PAGES_MAX_MB) {
            addError(
              folderName,
              `Arquivo "${localPdfPath}" possui ${sizeMb.toFixed(2)} MiB e excede o limite de ${CLOUDFLARE_PAGES_MAX_MB} MiB do Cloudflare Pages.`
            );
          }
        }
      }
    }
  }

  // 7. Capítulos em Markdown (obrigatórios para obras sem PDF pronto; opcionais para edições integrais em PDF ou em quarentena)
  const capitulosDir = path.join(bookDir, 'capitulos');
  if (!fs.existsSync(capitulosDir) || !fs.statSync(capitulosDir).isDirectory()) {
    if (!isQuarantined && !hasPublicDownload) {
      addError(folderName, 'Pasta obrigatória "capitulos/" não encontrada (e nenhum PDF disponível em meta.json).');
    }
  } else {
    const mdFiles = fs
      .readdirSync(capitulosDir)
      .filter((file) => file.toLowerCase().endsWith('.md'))
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

    if (!isQuarantined && !hasPublicDownload && mdFiles.length === 0) {
      addError(folderName, 'A pasta "capitulos/" precisa conter ao menos um arquivo .md.');
    }

    for (const mdFile of mdFiles) {
      const content = fs.readFileSync(path.join(capitulosDir, mdFile), 'utf-8').trim();
      if (content.length === 0) {
        addError(folderName, `Capítulo "capitulos/${mdFile}" está vazio.`);
      }
    }
  }

  // 8. Glossário opcional
  const glossarioPath = path.join(bookDir, 'glossario.md');
  if (fs.existsSync(glossarioPath)) {
    const glossarioContent = fs.readFileSync(glossarioPath, 'utf-8').trim();
    if (glossarioContent.length === 0) {
      addWarning(folderName, 'Arquivo "glossario.md" existe, mas está vazio.');
    }
  }
}

function main() {
  if (!fs.existsSync(ACERVO_DIR)) {
    console.error('Erro: pasta "acervo/" não encontrada na raiz do projeto.');
    process.exit(1);
  }

  const entries = fs
    .readdirSync(ACERVO_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const publishedFolders = entries.filter((name) => !name.startsWith('_'));
  const hasModelo = entries.includes('_modelo');

  if (hasModelo) {
    validateBookFolder('_modelo', { isTemplate: true });
  } else {
    addWarning('_modelo', 'Pasta modelo "acervo/_modelo/" não encontrada.');
  }

  for (const folderName of publishedFolders) {
    validateBookFolder(folderName, { isTemplate: false });
  }

  if (warnings.length > 0) {
    console.warn('\nAvisos de validação do acervo:');
    for (const warning of warnings) {
      console.warn(`  - ${warning}`);
    }
  }

  if (errors.length > 0) {
    console.error('\nErros de validação do acervo:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    console.error(`\nValidação falhou com ${errors.length} erro(s).`);
    process.exit(1);
  }

  const quarantineNote =
    quarantinedCount > 0
      ? `, ${quarantinedCount} obra(s) em quarentena (publicação bloqueada)`
      : '';

  if (publishedCount === 0) {
    console.log(
      `Validação concluída com sucesso: 0 livros publicados em acervo/${quarantineNote}${hasModelo ? ' + template "_modelo" verificado e válido' : ''}.`
    );
  } else {
    console.log(
      `Validação concluída com sucesso: ${publishedCount} livro(s) publicado(s) verificado(s)${quarantineNote}${hasModelo ? ' + template "_modelo"' : ''}.`
    );
  }
}

main();
