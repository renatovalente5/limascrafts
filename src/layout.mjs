// O esqueleto de todas as páginas: o <head> (com as ligações à mesma página na outra língua), o cabeçalho e o rodapé.
import { CFG, MARCA, TELEFONE_INT, esc, asset, absoluto, absolutoAsset, t, tx, HTML_LANG, HREFLANG, OG_LOCALE, PREFIXO, LINGUAS, emIngles } from './util.mjs';
import { VERIFICACOES, ID_DA_LOJA, OUTROS_NOMES, FICHA_NO_GOOGLE, PINTEREST } from './seo.mjs';

/** As mesmas páginas nas duas línguas (hreflang); o português é a predefinição. A 404 não tem. */
function alternativas(pg) {
  if (pg.id === 'erro') return '';
  return [
    ...LINGUAS.map((l) => `<link rel="alternate" hreflang="${HREFLANG[l]}" href="${absoluto(pg.caminho, l)}">`),
    `<link rel="alternate" hreflang="x-default" href="${absoluto(pg.caminho, 'pt')}">`,
  ].join('\n');
}

/* A CONTAGEM DAS VISITAS (14 dez 2026: a Clarisa quer ver as visitas do site; o Renato aprovou um contador próprio, com
 * números exatos, sem cookies, sem nada guardado no browser e sem o IP). Só no site a sério (--final=sim) e com o Worker
 * das encomendas (CFG.api): o <body> leva data-contar com o endereço do /visita, e o site.js manda-lhe um beacon por
 * página carregada (o caminho e de onde a pessoa veio). A pré-visualização e o servidor de ensaio não contam. */
const contarEm = () => (!CFG.previa && CFG.api ? ` data-contar="${esc(CFG.api + '/visita')}"` : '');

export function documento(v, pg) {
  const nome = MARCA.nome;
  const lingua = CFG.lingua;
  const outra = LINGUAS.find((l) => l !== lingua);
  const titulo = pg.inicio
    ? `${nome} — ${emIngles() ? 'handmade artistic ceramics from the Algarve' : 'cerâmica artística feita à mão no Algarve'}`
    : `${pg.noGoogle || pg.titulo} · ${nome}`; // o que o Google mostra (src/seo.mjs); na partilha vai o pg.titulo
  const descricao = pg.descricao || tx(MARCA, 'descricao');
  const imagem = pg.imagem || absolutoAsset('/assets/marca/partilha.jpg');
  const indexar = !CFG.previa && pg.indexar !== false;
  const ld = (pg.ld || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n');
  const q = `?v=${CFG.versao}`;
  const ic = (f) => asset(`/assets/marca/${f}`);
  return `<!doctype html>
<html lang="${HTML_LANG[lingua]}" data-base="${esc(CFG.base + PREFIXO[lingua])}" data-email="${esc(MARCA.email)}" data-ig="${esc(MARCA.instagram)}"${CFG.api ? ` data-api="${esc(CFG.api)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
${indexar ? `<link rel="canonical" href="${absoluto(pg.caminho)}">` : '<meta name="robots" content="noindex, nofollow">'}
${alternativas(pg)}${pg.inicio ? VERIFICACOES['google-site-verification'].map((c) => `\n<meta name="google-site-verification" content="${c}">`).join('') : ''}
<meta property="og:type" content="${pg.peca ? 'product' : 'website'}">
<meta property="og:locale" content="${OG_LOCALE[lingua]}">
<meta property="og:locale:alternate" content="${OG_LOCALE[outra]}">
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
<link rel="stylesheet" href="${asset('/assets/css/site.css')}${q}">
${pg.id === 'pedido' ? `<script src="${asset('/assets/js/portes.js')}${q}" defer></script>\n` : ''}<script src="${asset('/assets/js/site.js')}${q}" defer></script>
${ld}
</head>
<body class="pg-${esc(pg.id)}${pg.classe ? ' ' + pg.classe : ''}" data-pagina="${esc(pg.id)}"${contarEm()}>
<a class="saltar" href="#conteudo">${t('Saltar para o conteúdo')}</a>
${v.cabecalho(pg)}
<main id="conteudo">
${pg.corpo}
</main>
${v.rodape(pg)}
<div class="aviso" role="status" aria-live="polite" hidden></div>
</body>
</html>
`;
}

/** Os dados estruturados da página inicial (o negócio e o site). */
export function ldInicio() {
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: MARCA.nome, alternateName: OUTROS_NOMES, url: absoluto('/'), inLanguage: HTML_LANG[CFG.lingua] },
    {
      // a loja: a oferta de cada peça aponta para ela (seller), e a política de devoluções vale para todas as peças (os
      // 14 dias da livre resolução, pelo correio, como nos Termos)
      '@context': 'https://schema.org', '@type': 'OnlineStore', '@id': ID_DA_LOJA, name: MARCA.nome, alternateName: OUTROS_NOMES, url: absoluto('/'),
      logo: absolutoAsset('/assets/marca/icone-512.png'), slogan: tx(MARCA, 'lema'), email: MARCA.email, ...(TELEFONE_INT ? { telephone: TELEFONE_INT } : {}),
      founder: { '@type': 'Person', name: MARCA.dona },
      address: { '@type': 'PostalAddress', addressLocality: 'Paderne', addressRegion: 'Faro', addressCountry: 'PT' },
      sameAs: [`https://www.instagram.com/${MARCA.instagram}/`, `https://www.facebook.com/${MARCA.facebook}/`, PINTEREST, FICHA_NO_GOOGLE],
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy', applicableCountry: 'PT',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14,
        returnMethod: 'https://schema.org/ReturnByMail', merchantReturnLink: `${absoluto('/termos/')}#livre-resolucao`,
        // os portes da devolução são do cliente (a Clarisa, 14 dez 2026), como dizem os termos
        returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
      },
    },
  ];
}
