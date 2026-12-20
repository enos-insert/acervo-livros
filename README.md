# Acervo Literário e Filosófico em Domínio Público

Site estático em **Astro** (Git como CMS, sem banco de dados) para publicar obras literárias e filosóficas em domínio público — com foco em títulos mencionados por Olavo de Carvalho (planilha `acervo_dominio_publico_olavo.xlsx`) — com leitura limpa em Markdown, glossários, SEO completo e download gratuito de PDF.

---

## Como adicionar um novo livro

1. Duplique a pasta `acervo/_modelo/` e renomeie a cópia para o slug da obra (ex.: `acervo/logica-port-royal/`).
   - Pastas iniciadas com `_` são ignoradas na publicação automática.
   - O nome da pasta deve ser idêntico ao campo `"slug"` dentro de `meta.json` (minúsculas, sem acento, separado por hifens).
2. Edite `acervo/<slug>/meta.json` com os metadados da obra (autor, `ano_falecimento`, `ano_entrada_dp_br = ano_falecimento + 71` conforme Lei 9.610/98, `status_dp`, `fonte_original_url`, `mencao_origem`, `resumo`, `capa` opcional e bloco `pdf`/`downloads`).
   - **Capa original:** salve a imagem da capa em `public/capas/<slug>.jpg` (ou `.png`/`.webp`) e defina `"capa": "/capas/<slug>.jpg"` no `meta.json`. Obras sem imagem definida usam automaticamente a capa tipográfica clássica como fallback.
3. Adicione os capítulos revisados em Markdown dentro de `acervo/<slug>/capitulos/` (`01.md`, `02.md`, ...). Cada arquivo gera automaticamente uma URL semântica (`/livros/<slug>/capitulo-01/`).
4. (Opcional) Preencha `acervo/<slug>/glossario.md` usando títulos `## Termo` para que os verbetes apareçam tanto na ficha do livro quanto em `/glossarios/`.
5. Valide os metadados e gere o PDF:
   ```bash
   npm run validate
   npm run build:pdf -- --update-meta
   ```

---

## Como rodar o build local

Pré-requisito: **Node.js 20+**.

```bash
# 1. Instalar dependências
npm install

# 2. Validar meta.json, cálculo de domínio público e coerência de slugs
npm run validate

# 3. Gerar PDFs com capa de gratuidade e rodapé canônico
npm run build:pdf

# 4. Servidor de desenvolvimento local
npm run dev

# 5. Build estático de produção (saída em dist/)
npm run build
```

> **Dica para testar o layout usando `_modelo` localmente:**
> - Gerar PDF do modelo: `node scripts/build-pdf.mjs --include-modelo`
> - Visualizar `_modelo` no dev server (PowerShell): `$env:INCLUDE_MODELO='true'; npm run dev`

---

## Como publicar via GitHub Desktop

1. Abra o repositório `acervo-livros` no **GitHub Desktop**.
2. Revise os arquivos alterados na aba **Changes** (verifique se `acervo/<slug>/` e o PDF gerado em `public/downloads/` estão listados).
3. Escreva uma mensagem curta no campo **Summary** (ex.: `Adiciona obra <nome-da-obra>`).
4. Clique em **Commit to main** e depois em **Push origin**.
5. O **Cloudflare Pages** detectará o novo commit e publicará automaticamente a versão atualizada em poucos segundos.

---

## PDFs duplos (Tradução + Original) e arquivos acima de 25 MiB (Cloudflare R2)

Cada obra pública pode oferecer tanto o **PDF traduzido (PT-BR)** quanto o **PDF fac-símile original** através do bloco `downloads` em `meta.json`:

```json
"downloads": {
  "traduzido": {
    "disponivel": true,
    "url": "/downloads/<slug>-pt.pdf",
    "tamanho_mb": 2.55,
    "versao": "v1.0"
  },
  "original": {
    "disponivel": true,
    "url": "/downloads/<slug>-fr-1922.pdf",
    "tamanho_mb": 18.54,
    "fonte": "1.ª ed. (1922) — Domínio Público"
  }
}
```

O Cloudflare Pages possui limite de **25 MiB por arquivo estático**. O script `scripts/validate-acervo.mjs` verifica automaticamente cada arquivo local em `public/downloads/` e bloqueia o build se qualquer arquivo ultrapassar 25 MiB:

1. **Arquivos `<= 25 MiB`:** copie para `public/downloads/` usando o nome canônico (sem duplicatas `_2` / `_3`) e aponte `url` para `/downloads/<arquivo>.pdf`.
2. **Arquivos `> 25 MiB`:** **não** faça commit do arquivo em `public/downloads/`. Hospede o PDF no **Cloudflare R2** (ou link direto do Internet Archive) e informe a URL `https://...` diretamente em `downloads.traduzido.url` / `downloads.original.url` (ou em `pdf.url` com `"modo": "externo"`).
3. Quando gerar PDFs via `npm run build:pdf -- --slug=<slug> --update-meta` em modo `"externo"`, o arquivo é salvo em `dist-pdfs/<slug>.pdf` (fora de `public/downloads/`) pronto para upload no R2.

---

## Configuração do domínio

Quando configurar seu domínio definitivo no Cloudflare Pages:

1. Defina a variável de ambiente `SITE_URL` no painel do Cloudflare Pages (ex.: `https://seu-dominio.com.br`).
2. Atualize a linha `Sitemap:` em `public/robots.txt` com o mesmo domínio.
