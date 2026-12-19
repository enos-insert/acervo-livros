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
]);

const VALID_PDF_MODES = new Set(['local', 'externo']);
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CLOUDFLARE_PAGES_MAX_MB = 25;

const errors = [];
const warnings = [];
const seenSlugs = new Map();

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
  }

  // 2. Campos textuais obrigatórios
  const requiredStrings = [
    'titulo_pt',
    'titulo_original',
    'autor',
    'idioma_original',
    'mencao_origem',
    'resumo',
  ];
  for (const field of requiredStrings) {
    if (!isNonEmptyString(meta[field])) {
      addError(folderName, `Campo "${field}" é obrigatório e deve ser uma string não vazia.`);
    }
  }

  // 3. URL da fonte original
  if (!isValidHttpUrl(meta.fonte_original_url)) {
    addError(
      folderName,
      'Campo "fonte_original_url" deve ser uma URL válida começando com http:// ou https://.'
    );
  }

  // 4. Datas e status de Domínio Público (Lei 9.610/98, art. 41)
  const hasAnoFalecimento = Number.isInteger(meta.ano_falecimento);
  const hasAnoDp = Number.isInteger(meta.ano_entrada_dp_br);

  if (!hasAnoFalecimento) {
    addError(
      folderName,
      'Campo "ano_falecimento" deve ser um número inteiro (use números negativos para datas a.C.).'
    );
  }

  if (!hasAnoDp) {
    addError(folderName, 'Campo "ano_entrada_dp_br" deve ser um número inteiro.');
  }

  if (!isNonEmptyString(meta.status_dp) || !VALID_STATUS_DP.has(meta.status_dp)) {
    addError(
      folderName,
      `Campo "status_dp" inválido ("${meta.status_dp}"). Valores aceitos: ${[...VALID_STATUS_DP].join(', ')}.`
    );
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

    if (meta.status_dp !== 'dominio_publico' && meta.ano_entrada_dp_br <= CURRENT_YEAR) {
      addWarning(
        folderName,
        `ano_entrada_dp_br (${meta.ano_entrada_dp_br}) já é menor ou igual ao ano atual (${CURRENT_YEAR}), mas status_dp está como "${meta.status_dp}". Confirme se já pode ser marcado como "dominio_publico".`
      );
    }
  }

  // 5. Revisão de tradução
  if (typeof meta.traducao_ia_revisada !== 'boolean') {
    addError(folderName, 'Campo "traducao_ia_revisada" deve ser booleano (true ou false).');
  }

  // 6. Bloco PDF
  if (!meta.pdf || typeof meta.pdf !== 'object' || Array.isArray(meta.pdf)) {
    addError(folderName, 'Campo "pdf" é obrigatório e deve ser um objeto { modo, url, tamanho_mb }.');
  } else {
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

  // 7. Capítulos em Markdown
  const capitulosDir = path.join(bookDir, 'capitulos');
  if (!fs.existsSync(capitulosDir) || !fs.statSync(capitulosDir).isDirectory()) {
    addError(folderName, 'Pasta obrigatória "capitulos/" não encontrada.');
  } else {
    const mdFiles = fs
      .readdirSync(capitulosDir)
      .filter((file) => file.toLowerCase().endsWith('.md'))
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

    if (mdFiles.length === 0) {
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

  if (publishedFolders.length === 0) {
    console.log(
      'Validação concluída com sucesso: 0 livros publicados em acervo/ (template "_modelo" verificado e válido).'
    );
  } else {
    console.log(
      `Validação concluída com sucesso: ${publishedFolders.length} livro(s) publicado(s) verificado(s)${hasModelo ? ' + template "_modelo"' : ''}.`
    );
  }
}

main();
