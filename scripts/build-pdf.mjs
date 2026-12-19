#!/usr/bin/env node
/**
 * Gera PDFs de leitura a partir dos arquivos Markdown revisados em acervo/<slug>/capitulos/*.md
 * (e glossario.md, quando presente), injetando:
 *   1. Página inicial de capa e aviso de gratuidade + nota de transparência adaptada por meta.json
 *   2. Rodapé em todas as páginas com o slug da obra, URL canônica e numeração de páginas
 *
 * Uso:
 *   node scripts/build-pdf.mjs                   # Gera PDFs para todos os livros publicados (ignora pastas com "_")
 *   node scripts/build-pdf.mjs --slug=minha-obra # Gera PDF apenas para uma pasta específica
 *   node scripts/build-pdf.mjs --include-modelo  # Inclui acervo/_modelo (útil para teste local)
 *   node scripts/build-pdf.mjs --update-meta     # Atualiza pdf.tamanho_mb no meta.json após gerar o arquivo
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import PDFDocument from 'pdfkit';

const ROOT_DIR = process.cwd();
const ACERVO_DIR = path.join(ROOT_DIR, 'acervo');
const PUBLIC_DOWNLOADS_DIR = path.join(ROOT_DIR, 'public', 'downloads');
const EXTERNAL_OUTPUT_DIR = path.join(ROOT_DIR, 'dist-pdfs');
const SITE_URL = (process.env.SITE_URL || 'https://acervo-livros.pages.dev').replace(/\/+$/, '');
const CLOUDFLARE_PAGES_MAX_MB = 25;

const STATUS_LABELS = {
  dominio_publico: 'Domínio Público (Brasil — Lei 9.610/98)',
  em_verificacao: 'Em verificação jurídica de domínio público',
  dominio_publico_eua: 'Domínio Público nos EUA (verificar status no Brasil)',
  restrito: 'Uso restrito / Direitos em vigor',
  protegido_nao_publicar: 'Protegido (quarentena — não publicar)',
};

function parseArgs(argv) {
  const options = {
    includeModelo: false,
    updateMeta: false,
    slug: null,
  };

  for (const arg of argv) {
    if (arg === '--include-modelo') {
      options.includeModelo = true;
    } else if (arg === '--update-meta') {
      options.updateMeta = true;
    } else if (arg.startsWith('--slug=')) {
      options.slug = arg.slice('--slug='.length).trim();
    }
  }

  return options;
}

/**
 * Normaliza caracteres para evitar falhas de glifo nas fontes padrão WinAnsi do PDFKit,
 * preservando integralmente toda a acentuação do português, travessões e aspas tipográficas.
 */
function sanitizePdfText(text) {
  return String(text ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\u2026/g, '...')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\s*\u2014\s*/g, ' — ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+\n/g, '\n')
    .trim();
}

/**
 * Remove sintaxe Markdown inline simples para renderização limpa em texto corrido no PDF.
 */
function stripInlineMarkdown(line) {
  return sanitizePdfText(
    line
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
  );
}

function formatYear(year) {
  if (!Number.isInteger(year)) return 'N/D';
  return year < 0 ? `${Math.abs(year)} a.C.` : String(year);
}

/**
 * Renderiza blocos Markdown simples (títulos, citações, listas, separadores e parágrafos) no PDFKit.
 */
function renderMarkdownIntoPdf(doc, markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let paragraphBuffer = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const text = stripInlineMarkdown(paragraphBuffer.join(' '));
    paragraphBuffer = [];
    if (!text) return;

    doc
      .font('Times-Roman')
      .fontSize(11.5)
      .fillColor('#1b1f23')
      .text(text, {
        align: 'justify',
        lineGap: 4,
      })
      .moveDown(0.55);
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      flushParagraph();
      const y = doc.y + 4;
      doc
        .save()
        .strokeColor('#c9c3b8')
        .lineWidth(0.7)
        .moveTo(doc.page.margins.left, y)
        .lineTo(doc.page.width - doc.page.margins.right, y)
        .stroke()
        .restore();
      doc.moveDown(1);
      continue;
    }

    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      flushParagraph();
      doc
        .font('Times-Bold')
        .fontSize(18)
        .fillColor('#16202a')
        .text(stripInlineMarkdown(h1[1]), { align: 'left', lineGap: 3 })
        .moveDown(0.7);
      continue;
    }

    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      flushParagraph();
      doc
        .moveDown(0.35)
        .font('Times-Bold')
        .fontSize(14)
        .fillColor('#1f2d3d')
        .text(stripInlineMarkdown(h2[1]), { align: 'left', lineGap: 2 })
        .moveDown(0.4);
      continue;
    }

    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      flushParagraph();
      doc
        .moveDown(0.2)
        .font('Times-BoldItalic')
        .fontSize(12)
        .fillColor('#2c3e50')
        .text(stripInlineMarkdown(h3[1]), { align: 'left', lineGap: 2 })
        .moveDown(0.3);
      continue;
    }

    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      const quoteText = stripInlineMarkdown(quote[1]);
      if (quoteText) {
        const startX = doc.page.margins.left;
        const startY = doc.y;
        doc
          .font('Times-Italic')
          .fontSize(11)
          .fillColor('#3a4149')
          .text(quoteText, startX + 18, startY, {
            width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 22,
            align: 'left',
            lineGap: 3.5,
          });
        const endY = doc.y;
        doc
          .save()
          .strokeColor('#8b6b3e')
          .lineWidth(2)
          .moveTo(startX + 6, startY + 2)
          .lineTo(startX + 6, Math.max(endY - 2, startY + 12))
          .stroke()
          .restore();
        doc.x = startX;
        doc.moveDown(0.5);
      }
      continue;
    }

    const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bullet) {
      flushParagraph();
      const itemText = stripInlineMarkdown(bullet[1]);
      doc
        .font('Times-Roman')
        .fontSize(11.2)
        .fillColor('#1b1f23')
        .text(`•  ${itemText}`, doc.page.margins.left + 12, doc.y, {
          width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 12,
          align: 'left',
          lineGap: 3.5,
        })
        .moveDown(0.3);
      doc.x = doc.page.margins.left;
      continue;
    }

    const ordered = trimmed.match(/^(\d+\.)\s+(.+)$/);
    if (ordered) {
      flushParagraph();
      const itemText = stripInlineMarkdown(ordered[2]);
      doc
        .font('Times-Roman')
        .fontSize(11.2)
        .fillColor('#1b1f23')
        .text(`${ordered[1]}  ${itemText}`, doc.page.margins.left + 12, doc.y, {
          width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 12,
          align: 'left',
          lineGap: 3.5,
        })
        .moveDown(0.3);
      doc.x = doc.page.margins.left;
      continue;
    }

    paragraphBuffer.push(trimmed);
  }

  flushParagraph();
}

function drawCoverAndNoticePage(doc, meta, canonicalUrl) {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  // Cabeçalho editorial
  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#8b6b3e')
    .text('ACERVO DE DOMÍNIO PÚBLICO — EDIÇÃO DE ESTUDO', left, 64, {
      width: contentWidth,
      characterSpacing: 1.2,
    });

  doc
    .moveTo(left, doc.y + 8)
    .lineTo(left + contentWidth, doc.y + 8)
    .strokeColor('#d6cbb8')
    .lineWidth(1)
    .stroke();

  doc.moveDown(1.8);

  // Título e autor
  doc
    .font('Times-Bold')
    .fontSize(24)
    .fillColor('#16202a')
    .text(sanitizePdfText(meta.titulo_pt), { width: contentWidth, lineGap: 4 });

  doc.moveDown(0.4);

  doc
    .font('Times-Italic')
    .fontSize(13)
    .fillColor('#4a5562')
    .text(sanitizePdfText(meta.titulo_original), { width: contentWidth });

  doc.moveDown(0.8);

  doc
    .font('Times-Roman')
    .fontSize(14.5)
    .fillColor('#1b1f23')
    .text(`Por ${sanitizePdfText(meta.autor)}`, { width: contentWidth });

  doc.moveDown(1.3);

  // Ficha técnica condensada
  const statusLabel = STATUS_LABELS[meta.status_dp] || meta.status_dp;
  const revisaoLabel = meta.traducao_ia_revisada
    ? 'Assistida por IA e revisada'
    : 'Assistida por IA (em revisão)';

  const metaLines = [
    ['Status jurídico:', statusLabel],
    ['Ano de falecimento:', formatYear(meta.ano_falecimento)],
    ['Entrada em DP (Brasil):', formatYear(meta.ano_entrada_dp_br)],
    ['Idioma original:', sanitizePdfText(meta.idioma_original)],
    ['Menção / origem:', sanitizePdfText(meta.mencao_origem)],
    ['Tradução:', revisaoLabel],
    ['Fonte original:', sanitizePdfText(meta.fonte_original_url)],
    ['Ficha oficial da obra:', canonicalUrl],
  ];

  for (const [label, value] of metaLines) {
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#2c3e50')
      .text(`${label} `, { continued: true, width: contentWidth })
      .font('Helvetica')
      .fillColor('#2f363d')
      .text(value, { width: contentWidth, lineGap: 2 });
  }

  doc.moveDown(1.5);

  // Caixa obrigatória de gratuidade e transparência
  const boxTop = doc.y;
  const boxPadding = 16;
  const innerWidth = contentWidth - boxPadding * 2;

  const headingNotice = 'Edição gratuita de estudo — Acervo de Domínio Público';
  const bodyNotice1 = `Este PDF é distribuído gratuitamente para fins de leitura e estudo. Se você pagou por este arquivo, foi cobrado indevidamente por um material aberto. Baixe sempre a versão mais recente e confira a ficha da obra em ${canonicalUrl}.`;
  const bodyNotice2 = `Nota de transparência: Tradução em domínio público (base original indicada na ficha da obra: ${sanitizePdfText(meta.fonte_original_url)}), assistida por IA e revisada. Não constitui edição comercial oficial nem substitui consulta a edições críticas impressas.`;

  // Mede altura aproximada da caixa antes de desenhar fundo/borda
  doc.font('Helvetica-Bold').fontSize(11);
  const hHeading = doc.heightOfString(headingNotice, { width: innerWidth });
  doc.font('Times-Roman').fontSize(10.5);
  const hBody1 = doc.heightOfString(bodyNotice1, { width: innerWidth, lineGap: 3 });
  const hBody2 = doc.heightOfString(bodyNotice2, { width: innerWidth, lineGap: 3 });
  const boxHeight = boxPadding * 2 + hHeading + hBody1 + hBody2 + 24;

  doc
    .save()
    .roundedRect(left, boxTop, contentWidth, boxHeight, 6)
    .fillAndStroke('#f7f4ec', '#c8b896')
    .restore();

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#16202a')
    .text(headingNotice, left + boxPadding, boxTop + boxPadding, {
      width: innerWidth,
    });

  doc
    .moveDown(0.55)
    .font('Times-Roman')
    .fontSize(10.5)
    .fillColor('#1b1f23')
    .text(bodyNotice1, left + boxPadding, doc.y, {
      width: innerWidth,
      align: 'justify',
      lineGap: 3,
    });

  doc
    .moveDown(0.55)
    .font('Times-Italic')
    .fontSize(10)
    .fillColor('#36414c')
    .text(bodyNotice2, left + boxPadding, doc.y, {
      width: innerWidth,
      align: 'justify',
      lineGap: 3,
    });

  doc.x = left;
  doc.y = boxTop + boxHeight + 14;
}

function injectFooters(doc, slug, canonicalUrl) {
  const range = doc.bufferedPageRange();
  const totalPages = range.count;

  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);

    const pageNumber = i - range.start + 1;
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentWidth = right - left;
    const footerLineY = doc.page.height - 48;
    const footerTextY = doc.page.height - 40;

    // Salva e reduz temporariamente a margem inferior para desenhar o rodapé sem gerar quebra de página
    const originalBottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    doc
      .save()
      .strokeColor('#d6d1c7')
      .lineWidth(0.6)
      .moveTo(left, footerLineY)
      .lineTo(right, footerLineY)
      .stroke()
      .restore();

    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#5a6572')
      .text(`${slug}  |  ${canonicalUrl}`, left, footerTextY, {
        width: contentWidth - 90,
        lineBreak: false,
      });

    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#5a6572')
      .text(`Página ${pageNumber} de ${totalPages}`, right - 85, footerTextY, {
        width: 85,
        align: 'right',
        lineBreak: false,
      });

    doc.page.margins.bottom = originalBottomMargin;
  }
}

async function generateBookPdf(folderName, { updateMeta = false } = {}) {
  const bookDir = path.join(ACERVO_DIR, folderName);
  const metaPath = path.join(bookDir, 'meta.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));

  if (
    meta.status_dp === 'protegido_nao_publicar' ||
    meta.publicacao_publica === false ||
    meta.exibir_no_catalogo === false
  ) {
    console.log(
      `[Bloqueado — quarentena] ${folderName} possui publicação pública bloqueada; nenhum PDF será gerado em public/downloads/.`
    );
    return;
  }

  const capitulosDir = path.join(bookDir, 'capitulos');
  if (!fs.existsSync(capitulosDir) || !fs.statSync(capitulosDir).isDirectory()) {
    console.log(
      `[Ignorado — edição PDF pronta] ${folderName} não possui capitulos/*.md para gerar PDF automaticamente.`
    );
    return;
  }

  const chapterFiles = fs
    .readdirSync(capitulosDir)
    .filter((f) => f.toLowerCase().endsWith('.md'))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

  if (chapterFiles.length === 0) {
    console.log(
      `[Ignorado — edição PDF pronta] ${folderName} não possui arquivos .md em capitulos/.`
    );
    return;
  }

  const isExternal = meta.pdf?.modo === 'externo';
  const targetDir = isExternal ? EXTERNAL_OUTPUT_DIR : PUBLIC_DOWNLOADS_DIR;
  fs.mkdirSync(targetDir, { recursive: true });

  const outputFilename = `${meta.slug}.pdf`;
  const outputPath = path.join(targetDir, outputFilename);
  const canonicalUrl = `${SITE_URL}/livros/${meta.slug}/`;

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 64, bottom: 70, left: 62, right: 62 },
      bufferPages: true,
      info: {
        Title: sanitizePdfText(meta.titulo_pt),
        Author: sanitizePdfText(meta.autor),
        Subject: `Edição gratuita de estudo em domínio público — ${canonicalUrl}`,
        Keywords: `domínio público, ${sanitizePdfText(meta.autor)}, ${sanitizePdfText(meta.mencao_origem)}`,
      },
    });

    const stream = fs.createWriteStream(outputPath);
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);

    doc.pipe(stream);

    // Página 1: Capa + aviso obrigatório de gratuidade
    drawCoverAndNoticePage(doc, meta, canonicalUrl);

    // Capítulos em Markdown
    for (const file of chapterFiles) {
      const mdContent = fs.readFileSync(path.join(capitulosDir, file), 'utf-8');
      doc.addPage();
      renderMarkdownIntoPdf(doc, mdContent);
    }

    // Glossário opcional
    const glossarioPath = path.join(bookDir, 'glossario.md');
    if (fs.existsSync(glossarioPath)) {
      const glossarioMd = fs.readFileSync(glossarioPath, 'utf-8').trim();
      if (glossarioMd.length > 0) {
        doc.addPage();
        renderMarkdownIntoPdf(doc, glossarioMd);
      }
    }

    // Rodapé com slug e URL canônica em todas as páginas
    injectFooters(doc, meta.slug, canonicalUrl);

    doc.end();
  });

  const stats = fs.statSync(outputPath);
  const sizeMb = Number((stats.size / (1024 * 1024)).toFixed(2));
  const displaySizeMb = sizeMb < 0.01 ? 0.01 : sizeMb;

  console.log(
    `[PDF gerado] ${folderName} -> ${path.relative(ROOT_DIR, outputPath)} (${displaySizeMb.toFixed(2)} MB)`
  );

  if (sizeMb > CLOUDFLARE_PAGES_MAX_MB && !isExternal) {
    console.warn(
      `  AVISO: "${outputFilename}" tem ${sizeMb.toFixed(2)} MB e ultrapassa o limite de ${CLOUDFLARE_PAGES_MAX_MB} MiB do Cloudflare Pages. Envie o PDF para o Cloudflare R2 e mude pdf.modo para "externo".`
    );
  }

  if (updateMeta) {
    meta.pdf = {
      ...meta.pdf,
      tamanho_mb: displaySizeMb,
    };
    fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf-8');
    console.log(`  meta.json atualizado com pdf.tamanho_mb = ${displaySizeMb}`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(ACERVO_DIR)) {
    console.error('Erro: pasta "acervo/" não encontrada.');
    process.exit(1);
  }

  let folders = fs
    .readdirSync(ACERVO_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  if (options.slug) {
    folders = folders.filter((name) => name === options.slug);
    if (folders.length === 0) {
      console.error(`Erro: pasta "acervo/${options.slug}" não encontrada.`);
      process.exit(1);
    }
  } else {
    folders = folders.filter((name) =>
      options.includeModelo ? !name.startsWith('_') || name === '_modelo' : !name.startsWith('_')
    );
  }

  if (folders.length === 0) {
    console.log(
      'Nenhum livro publicado encontrado em acervo/ para gerar PDF. Para testar com o modelo, use: node scripts/build-pdf.mjs --include-modelo'
    );
    return;
  }

  for (const folder of folders) {
    await generateBookPdf(folder, { updateMeta: options.updateMeta });
  }
}

main().catch((err) => {
  console.error('Falha ao gerar PDFs:', err);
  process.exit(1);
});
