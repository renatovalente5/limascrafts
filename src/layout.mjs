// O esqueleto de todas as páginas: <head>, cabeçalho e rodapé da proposta, e a barrinha para trocar de proposta.
import { CFG, MARCA, esc, asset, absoluto, absolutoAsset } from './util.mjs';

export const PROPOSTAS = { a: 'Azulejo', b: 'Assinatura', c: 'Marafada' };

function propostas(caminho) {
  // sem barrinha numa proposta que não está à vista (a A, desde que à Clarisa só foram a B e a C)
  if (!CFG.previa || !CFG.propostas || Object.keys(CFG.propostas).length < 2 || !(CFG.variante in CFG.propostas)) return '';
  const links = Object.entries(CFG.propostas).map(([v, base]) => {
    const atual = v === CFG.variante;
    return `<a href="${base}${caminho === '/404.html' ? '/' : caminho}"${atual ? ' aria-current="true"' : ''}><strong>${v.toUpperCase()}</strong> ${esc(PROPOSTAS[v])}</a>`;
  }).join('');
  return `<aside class="propostas" aria-label="As três propostas do site"><span>Proposta</span>${links}</aside>`;
}

export function documento(v, pg) {
  const nome = MARCA.nome;
  const titulo = pg.inicio ? `${nome} — cerâmica artística feita à mão no Algarve` : `${pg.titulo} · ${nome}`;
  const descricao = pg.descricao || MARCA.descricao;
  const imagem = pg.imagem || absolutoAsset(`/assets/marca/partilha-${CFG.variante}.jpg`);
  const indexar = !CFG.previa && pg.indexar !== false;
  const ld = (pg.ld || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n');
  const q = `?v=${CFG.versao}`;
  const ic = (f) => asset(`/assets/marca/${CFG.variante}-${f}`);
  return `<!doctype html>
<html lang="pt-PT" class="v-${CFG.variante}" data-base="${esc(CFG.base)}" data-email="${esc(MARCA.email)}" data-ig="${esc(MARCA.instagram)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
${indexar ? `<link rel="canonical" href="${absoluto(pg.caminho)}">` : '<meta name="robots" content="noindex, nofollow">'}
<meta property="og:type" content="${pg.peca ? 'product' : 'website'}">
<meta property="og:locale" content="pt_PT">
<meta property="og:site_name" content="${esc(nome)}">
<meta property="og:title" content="${esc(pg.inicio ? nome : pg.titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${absoluto(pg.caminho)}">
<meta property="og:image" content="${imagem}">
<meta property="og:image:width" content="${pg.imagemW || 1200}">
<meta property="og:image:height" content="${pg.imagemH || 630}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${v.tema}">
<link rel="icon" href="${ic('favicon.ico')}" sizes="48x48">
<link rel="icon" href="${ic('simbolo.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${ic('icone-180.png')}">
${v.fontes.map((f) => `<link rel="preload" href="${asset('/assets/fontes/' + f)}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${asset('/assets/fontes/fontes.css')}${q}">
<link rel="stylesheet" href="${asset('/assets/css/comum.css')}${q}">
<link rel="stylesheet" href="${asset(`/assets/css/${CFG.variante}.css`)}${q}">
<script src="${asset('/assets/js/site.js')}${q}" defer></script>
${ld}
</head>
<body class="pg-${esc(pg.id)}${pg.classe ? ' ' + pg.classe : ''}" data-pagina="${esc(pg.id)}">
<a class="saltar" href="#conteudo">Saltar para o conteúdo</a>
${v.cabecalho(pg)}
<main id="conteudo">
${pg.corpo}
</main>
${v.rodape(pg)}
${v.extra ? v.extra(pg) : ''}
${propostas(pg.caminho)}
<div class="aviso" role="status" aria-live="polite" hidden></div>
</body>
</html>
`;
}

/** Os dados estruturados da página inicial (o negócio e o site). */
export function ldInicio() {
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: MARCA.nome, url: absoluto('/') },
    {
      '@context': 'https://schema.org', '@type': 'Organization', name: MARCA.nome, url: absoluto('/'),
      logo: absolutoAsset(`/assets/marca/${CFG.variante}-icone-512.png`), slogan: MARCA.lema, email: MARCA.email,
      founder: { '@type': 'Person', name: MARCA.dona },
      address: { '@type': 'PostalAddress', addressLocality: 'Paderne', addressRegion: 'Faro', addressCountry: 'PT' },
      sameAs: [`https://www.instagram.com/${MARCA.instagram}/`, `https://www.facebook.com/${MARCA.facebook}/`],
    },
  ];
}
