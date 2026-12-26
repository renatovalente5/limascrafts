// Constrói o site da Limas'Crafts numa língua (em _site/ ou noutra pasta). O scripts/construir.sh corre-o duas vezes:
// primeiro o português (com --limpar: apaga a pasta, copia os assets/ e escreve os reencaminhamentos das propostas
// antigas), depois o inglês, em /en/.
//   node src/build.mjs --lingua=pt --limpar --base= --site=http://127.0.0.1:8981 --saida=_site
//   node src/build.mjs --lingua=en --base= --site=http://127.0.0.1:8981 --saida=_site
// A língua escolhe-se ANTES de carregar o resto (o conteudo.mjs e o site.mjs leem-na quando são carregados).
import { mkdirSync, writeFileSync, cpSync, rmSync, existsSync, copyFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CFG, MARCA, LINGUAS, PREFIXO, FALTA, PROBLEMAS, IMAGENS, HTML_LANG, HREFLANG, traduzCaminho, absoluto, urlNaLingua, esc, reencaminhamentosDasEscondidas, reencaminhamentosDasCategorias,
  pecasDe,
} from './util.mjs';
import { VERIFICACOES, INDEXNOW, FORA_DO_GOOGLE } from './seo.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=?(.*)$/);
  return m ? [m[1], m[2]] : [a, ''];
}));
CFG.lingua = args.lingua || 'pt';
if (!LINGUAS.includes(CFG.lingua)) throw new Error(`Língua desconhecida: ${CFG.lingua}`);
CFG.base = (args.base || '').replace(/\/$/, '');
CFG.site = (args.site || CFG.site).replace(/\/$/, '');
// o Worker das encomendas: o --api=, senão o do content/marca.json (que só ganha o campo quando o Worker entra no ar)
CFG.api = String(args.api || MARCA.encomendas || '').replace(/\/$/, '');
CFG.previa = args.final !== 'sim';
CFG.versao = args.versao || String(Date.now()).slice(-6);
const saida = join(raiz, args.saida || '_site');
const limpar = 'limpar' in args;

// ——— as regras do conteúdo (src/lib/regras.mjs): um «bloqueia» pára ANTES de escrever (o site fica como estava); um
// «neutraliza» só avisa (a peça sai do site, ou a fotografia não aparece). No GitHub Actions saem como anotações. ———
const noGitHub = Boolean(process.env.GITHUB_ACTIONS);
const linha = (p) => String(p.mensagem).replace(/\r?\n/g, ' ');
const bloqueia = PROBLEMAS.filter((p) => p.classe === 'bloqueia');
if (CFG.lingua === 'pt') {
  for (const p of PROBLEMAS.filter((x) => x.classe === 'neutraliza')) {
    console.warn(noGitHub ? `::warning title=${p.ficheiro}::${linha(p)}` : `~ ${p.ficheiro}: ${linha(p)}`);
  }
}
if (bloqueia.length) {
  for (const p of bloqueia) console.error(noGitHub ? `::error title=${p.ficheiro}::${linha(p)}` : `✗ ${p.ficheiro}: ${linha(p)}`);
  console.error(`O site não foi gerado: ${bloqueia.length} problema(s) no conteúdo.`);
  process.exit(1);
}

const { variante } = await import('./site.mjs');
const { documento } = await import('./layout.mjs');
const { listaDePaginas, pecasJson, lojaJson } = await import('./paginas.mjs');

if (limpar) {
  if (existsSync(saida)) rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });
  const restos = join(raiz, 'assets', 'img');   // imagens antigas que tenham ficado na pasta (já não vão no git)
  cpSync(join(raiz, 'assets'), join(saida, 'assets'), { recursive: true, filter: (f) => !f.endsWith('.DS_Store') && !f.toLowerCase().endsWith('.md') && f !== restos && !f.startsWith(restos + '/') });
  // as versões web das fotografias (scripts/imagens.py): só as do manifesto (as da cache que já não são de nenhuma
  // fotografia ficam de fora)
  const cache = join(raiz, '.cache', 'imagens');
  mkdirSync(join(saida, 'assets', 'img'), { recursive: true });
  for (const m of Object.values(IMAGENS)) for (const f of m.ficheiros) copyFileSync(join(cache, f), join(saida, 'assets', 'img', f));
  // a conta dos portes (src/lib/portes.mjs) também corre no browser, na página do pedido: a mesma, sem «export», num
  // script clássico que a põe em window.LimasPortes (um browser antigo que não a leia fica com «confirmo na resposta»)
  const fontePortes = readFileSync(join(raiz, 'src', 'lib', 'portes.mjs'), 'utf8');
  const nomesPortes = [...fontePortes.matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => m[1]);
  writeFileSync(join(saida, 'assets', 'js', 'portes.js'), `/* Gerado pelo src/build.mjs a partir de src/lib/portes.mjs: não editar. */\n(function () {\n'use strict';\n${fontePortes.replace(/^export /gm, '')}\nwindow.LimasPortes = { ${nomesPortes.join(', ')} };\n})();\n`);
  writeFileSync(join(saida, '.nojekyll'), '');
  // na pré-visualização fecha-se aos motores de busca, mas abre-se aos leitores que fazem a imagem de uma ligação
  // partilhada (Instagram e Facebook, WhatsApp): sem isso, o limascrafts.pt saía sem imagem no Direct (10 dez 2026).
  // Cada um tem o seu grupo (RFC 9309: quem tem grupo próprio já não lê o «*»); o meta-externalagent (IA) fica fechado.
  writeFileSync(join(saida, 'robots.txt'), CFG.previa
    ? 'User-agent: facebookexternalhit\nAllow: /\n\nUser-agent: WhatsApp\nAllow: /\n\nUser-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\nSitemap: ${CFG.site}${CFG.base}/sitemap.xml\n`);
}

/** Escreve um ficheiro do site, e recusa escrever duas vezes no mesmo endereço (nesta construção). */
const escritos = new Set();
function escrever(caminho, html) {
  const ficheiro = /\.(html|json|xml|txt)$/.test(caminho) ? join(saida, caminho) : join(saida, caminho, 'index.html');
  if (escritos.has(ficheiro)) throw new Error(`Dois ficheiros no mesmo endereço: ${caminho}`);
  escritos.add(ficheiro);
  mkdirSync(dirname(ficheiro), { recursive: true });
  writeFileSync(ficheiro, html);
}

const paginas = listaDePaginas(variante);
for (const pg of paginas) escrever(traduzCaminho(pg.caminho), documento(variante, pg));
escrever(`${PREFIXO[CFG.lingua]}/pecas.json`, JSON.stringify(pecasJson()));
// os dados da empresa e uma fotografia por peça, para o Worker das encomendas: um só, na raiz (a passagem portuguesa)
if (CFG.lingua === 'pt') escrever('/loja.json', JSON.stringify(lojaJson()));

// as páginas fora do Google (noindex e fora do sitemap) são as de `indexar: false`, e as duas listas não se afastam
for (const pg of paginas) {
  if ((pg.indexar === false) !== FORA_DO_GOOGLE.includes(pg.caminho)) throw new Error(`${pg.caminho}: o indexar não bate com o FORA_DO_GOOGLE de src/seo.mjs`);
}

// ——— o que os motores de busca leem (só na construção pt, que escreve a raiz) ———
if (CFG.lingua === 'pt') {
  // O SITEMAP (11 dez 2026): as páginas abertas ao Google nas duas línguas, cada uma com as alternativas (hreflang e
  // x-default) e a data do último commit que mudou o que ela mostra: o código (src/, legal-comum/), a marca, as
  // categorias e os portes, que entram em todas, e as peças e as fotografias da própria página. A data do build mentia
  // («mudou hoje» a cada publicação). Sem a história do git (a cópia do ensaio do painel, ou um checkout raso: o CI faz
  // o seu com fetch-depth: 0), não há data, em vez de uma data falsa.
  const COMUNS = ['src', 'legal-comum', 'content/marca.json', 'content/categorias.json', 'content/portes.json'];
  const git = (a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const comGit = (() => { try { return git(['rev-parse', '--is-shallow-repository']) === 'false' && git(['rev-parse', '--show-toplevel']) === git(['-C', raiz, 'rev-parse', '--show-toplevel']); } catch { return false; } })();
  const dataDe = (fontes) => {
    if (!comGit) return null;
    try { return git(['log', '-1', '--format=%cI', '--', ...COMUNS, ...fontes]) || null; } catch { return null; }
  };
  if (!comGit) console.warn('~ sem a história do git: o sitemap vai sem <lastmod>');
  const daPeca = (p) => [`content/pecas/${p.id}.json`, ...p.fotos.map((f) => `media/fotos/${f}.jpg`)];
  const fontesDe = (pg) => (pg.peca ? daPeca(pg.peca)
    : pg.sub ? pecasDe(pg.sub).map((p) => `content/pecas/${p.id}.json`)
      : pg.inicio || pg.id === 'loja' ? ['content/pecas'] : []);
  const alternativas = (pg) => [
    ...LINGUAS.map((l) => `<xhtml:link rel="alternate" hreflang="${HREFLANG[l]}" href="${absoluto(pg.caminho, l)}"/>`),
    `<xhtml:link rel="alternate" hreflang="x-default" href="${absoluto(pg.caminho, 'pt')}"/>`,
  ].join('');
  const entradas = paginas.filter((pg) => pg.indexar !== false).flatMap((pg) => {
    const d = dataDe(fontesDe(pg));
    return LINGUAS.map((l) => `<url><loc>${absoluto(pg.caminho, l)}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}${alternativas(pg)}</url>`);
  });
  escrever('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entradas.join('\n')}\n</urlset>\n`);
  // a posse no Bing Webmaster Tools por ficheiro (a meta-etiqueta falhava com o noindex, noutro site) e a chave do IndexNow
  escrever('/BingSiteAuth.xml', `<?xml version="1.0"?>\n<users>\n\t<user>${VERIFICACOES['msvalidate.01']}</user>\n</users>\n`);
  escrever(`/${INDEXNOW}.txt`, INDEXNOW);
  // as peças para o Merchant Center da Clarisa (o Shopping do Google): o src/google.mjs
  // (importado aqui, como o site.mjs e o layout.mjs: o paginas.mjs que ele usa lê a língua quando carrega)
  const { feedGoogle } = await import('./google.mjs');
  escrever('/google-produtos.xml', feedGoogle());
}

/** Um reencaminhamento (noindex): `endereco` → a página `para` (o caminho português), na língua `lingua`. */
let stubs = 0;
function reencaminhar(endereco, para, lingua) {
  const href = urlNaLingua(para, lingua);
  escrever(endereco, `<!doctype html>
<html lang="${HTML_LANG[lingua]}">
<head>
<meta charset="utf-8">
<meta name="generator" content="redirect-stub">
<meta name="robots" content="noindex">
<title>Limas’Crafts</title>
<link rel="canonical" href="${esc(absoluto(para, lingua))}">
<meta http-equiv="refresh" content="0; url=${esc(href)}">
</head>
<body>
<p><a id="go" href="${esc(href)}">Limas’Crafts</a></p>
<script>location.replace(document.getElementById('go').href + location.hash);</script>
</body>
</html>
`);
  stubs += 1;
}

// ——— as peças escondidas: o endereço da ficha leva à categoria (nas duas línguas) ———
const escondidas = reencaminhamentosDasEscondidas(CFG.lingua);
for (const r of escondidas) reencaminhar(r.endereco, r.para, CFG.lingua);
// ——— as categorias fora do site (escondidas, apagadas ou sem peças): o endereço leva à loja ———
for (const r of reencaminhamentosDasCategorias(CFG.lingua)) reencaminhar(r.endereco, r.para, CFG.lingua);

// ——— os endereços das propostas B e C, que a Clarisa recebeu: levam à mesma página do site (só na construção pt) ———
if (CFG.lingua === 'pt') {
  const { PREFIXOS_ANTIGOS, CAMINHOS_ANTIGOS } = await import('./reencaminhar.mjs');
  const existe = new Set(paginas.map((pg) => pg.caminho));
  const daEscondida = new Map(escondidas.map((r) => [`/pecas/${r.id}/`, r.para]));
  const destino = (c) => (existe.has(c) ? c : daEscondida.get(c) || (c.startsWith('/pecas/') || c.startsWith('/loja/') ? '/loja/' : '/'));
  for (const prefixo of PREFIXOS_ANTIGOS) {
    for (const c of CAMINHOS_ANTIGOS) {
      const para = destino(c);
      if (para !== c) console.warn(`~ ${prefixo}${c} → ${para} (a página já não existe)`);
      reencaminhar(`${prefixo}${c}`, para, 'pt');
    }
  }
}

console.log(`${CFG.lingua}: ${paginas.length} páginas${stubs ? ` e ${stubs} reencaminhamentos` : ''} em ${saida.replace(raiz + '/', '')}${PREFIXO[CFG.lingua]}/`);
if (FALTA.size) {
  console.error(`Por traduzir (${FALTA.size}):\n${[...FALTA].map((x) => `  - ${x}`).join('\n')}`);
  process.exit(1);
}
