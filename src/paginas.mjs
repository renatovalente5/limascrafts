// A lista das páginas, na língua da construção. O pg.caminho é sempre o português ('/loja/pratos/'): o url() e o
// absoluto() traduzem-no ('/en/shop/plates/'). A 404 só se faz em português (o GitHub Pages só tem uma).
import { MARCA, CFG, PORTES, pecas, categorias, categoriaDa, maximoDe, jpgDe, aVenda, IMAGENS, absoluto, url, fotoUrl, t, tx, emIngles, esgotada } from './util.mjs';
import { TERMOS, PRIVACIDADE, ENCOMENDAR, SOBRE, CONTACTOS, POR_ENCOMENDA, HISTORIA } from './conteudo.mjs';
import { ldInicio } from './layout.mjs';
import { ID_DA_LOJA, tituloDaCategoria, tituloNoGoogle } from './seo.mjs';
import { calcularPortes } from './lib/portes.mjs';

const EN = emIngles();
const LINGUA = EN ? 'en' : 'pt';
/** O fim da descrição de cada categoria: o que é e de onde vem, que a frase dela nem sempre diz. */
const DE_ONDE = EN ? 'Artistic ceramics made in Paderne, in the Algarve, Portugal.' : 'Cerâmica artística feita em Paderne, no Algarve.';
const comPonto = (s) => { const f = String(s ?? '').trim(); return !f || /[.!?…]$/.test(f) ? f : `${f}.`; };
const migalhas = (itens) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: itens.map(([nome, caminho], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: absoluto(caminho) })),
});
const INICIO = EN ? 'Home' : 'Início';
/** A descrição da ficha (a do Google e da partilha): a frase da peça. Uma frase curta (menos de 20 letras, como
 * «Pintado à mão.») leva antes o nome e a marca; sem frase, fica a da marca. */
const descricaoDaPeca = (nome, frase) => {
  const f = String(frase ?? '').trim();
  if (!f || f.length >= 20) return f;
  return EN ? `${nome} by Limas’Crafts. ${f}` : `${nome} da Limas’Crafts. ${f}`;
};

/** Os portes de uma peça (uma unidade) para Portugal continental, como o pedido os conta: '0.00' com os portes grátis,
 * null quando a conta não dá (sem peso, acima do último escalão). Vão nos dados estruturados da ficha. */
export const portesDeUma = (p) => {
  const c = calcularPortes(PORTES, [{ peso: p.peso, qtd: 1, preco: p.preco }], 'pt');
  return c.estado === 'gratis' ? '0.00' : c.estado === 'ok' ? c.preco.toFixed(2) : null;
};

export function listaDePaginas(v) {
  const L = [];
  // com o Worker das encomendas (CFG.api) o pedido paga-se no site, e há a página para onde a Stripe devolve a pessoa
  const paga = Boolean(CFG.api);
  const loja = t('Loja');
  L.push({ id: 'inicio', caminho: '/', inicio: true, titulo: MARCA.nome, corpo: v.inicio(), ld: ldInicio() });
  L.push({
    id: 'loja', caminho: '/loja/', titulo: loja, corpo: v.loja(null),
    noGoogle: EN ? 'Handmade ceramics from the Algarve, Portugal' : 'Loja de cerâmica e artesanato do Algarve',
    descricao: EN
      ? `Fish, swallows, plates, wind chimes and personalised pieces in ceramics, handmade in Paderne. ${paga ? 'Order and pay on the site.' : 'Orders by email or Instagram.'}`
      : `Peixes, andorinhas, pratos, espanta-espíritos e artigos personalizados em cerâmica, feitos à mão em Paderne. ${paga ? 'Encomende e pague no site.' : 'Pedidos por email ou Instagram.'}`,
    ld: [migalhas([[INICIO, '/'], [loja, '/loja/']])],
  });
  for (const c of categorias) {
    const nome = tx(c, 'nome');
    const frase = comPonto(tx(c, 'frase'));
    L.push({
      id: 'loja', sub: c.id, caminho: `/loja/${c.id}/`, titulo: nome, noGoogle: tituloDaCategoria(c, nome, LINGUA), corpo: v.loja(c), classe: 'pg-categoria',
      descricao: `${EN ? `${nome} by Limas’Crafts. ${frase}` : `${nome} da Limas’Crafts: ${frase.charAt(0).toLowerCase()}${frase.slice(1)}`} ${DE_ONDE}`,
      ld: [migalhas([[INICIO, '/'], [loja, '/loja/'], [nome, `/loja/${c.id}/`]])],
    });
  }
  for (const p of pecas) {
    const f = p.fotos[0];
    const nome = tx(p, 'nome');
    const cat = categoriaDa(p);
    const ld = {
      '@context': 'https://schema.org', '@type': 'Product', name: nome, description: tx(p, 'frase'),
      image: p.fotos.map(jpgDe), brand: { '@type': 'Brand', name: MARCA.nome }, material: EN ? 'Ceramic' : 'Cerâmica', sku: p.id,
    };
    if (typeof p.preco === 'number') {
      ld.offers = {
        '@type': 'Offer', price: p.preco.toFixed(2), priceCurrency: 'EUR', itemCondition: 'https://schema.org/NewCondition',
        availability: esgotada(p) ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', url: absoluto(`/pecas/${p.id}/`),
        seller: { '@id': ID_DA_LOJA },
      };
      const envio = portesDeUma(p);
      if (envio !== null) {
        ld.offers.shippingDetails = {
          '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: envio, currency: 'EUR' },
          shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'PT' },
        };
      }
    }
    L.push({
      id: 'peca', peca: p, caminho: `/pecas/${p.id}/`, titulo: nome, noGoogle: tituloNoGoogle(nome, LINGUA), corpo: v.peca(p), descricao: descricaoDaPeca(nome, tx(p, 'frase')),
      imagem: jpgDe(f), imagemW: IMAGENS[f].w, imagemH: IMAGENS[f].h,
      ld: [ld, migalhas([[INICIO, '/'], [loja, '/loja/'], [tx(cat, 'nome'), `/loja/${cat.id}/`], [nome, `/pecas/${p.id}/`]])],
    });
  }
  L.push({
    id: 'pedido', caminho: '/pedido/', titulo: t('O seu pedido'), corpo: v.pedido(), indexar: false,
    descricao: paga
      ? (EN ? 'The pieces you chose. You can pay on the site.' : 'As peças que escolheu. Pode pagar já, no site.')
      : (EN ? 'The pieces you chose. The order goes by email or Instagram.' : 'As peças que escolheu. O pedido segue por email ou pelo Instagram.'),
  });
  if (paga) L.push({ id: 'encomenda', caminho: '/encomenda/', titulo: t('A encomenda'), corpo: v.encomenda(), indexar: false, descricao: t('Como está a sua encomenda.') });
  L.push({
    id: 'por-encomenda', caminho: '/por-encomenda/', titulo: POR_ENCOMENDA.titulo, corpo: v.porEncomenda(),
    noGoogle: EN ? 'Personalised ceramics and gifts made to order' : 'Cerâmica personalizada e prendas por encomenda',
    descricao: POR_ENCOMENDA.descricao,
  });
  L.push({
    id: 'sobre', caminho: '/sobre/', titulo: t('Sobre'), corpo: v.sobre(), descricao: `${SOBRE.titulo} ${HISTORIA[0]}`,
    noGoogle: EN ? 'Ceramics studio in Paderne, Albufeira, Algarve' : 'Cerâmica de autor e artesanato em Paderne, Albufeira',
  });
  L.push({
    id: 'encomendar', caminho: '/como-encomendar/', titulo: ENCOMENDAR.titulo, corpo: v.encomendar(),
    descricao: EN
      ? 'How to place an order, shipping to Portugal and Europe, delivery costs and payment.'
      : 'Como fazer o pedido, os envios para Portugal e para a Europa, os portes e o pagamento.',
  });
  L.push({
    id: 'contactos', caminho: '/contactos/', titulo: CONTACTOS.titulo, corpo: v.contactos(),
    descricao: EN
      ? `Get in touch with Limas’Crafts by email, ${MARCA.telefone ? 'phone, ' : ''}Instagram or Facebook. Ceramics and pottery studio in Paderne, Albufeira.`
      : `Fale com a Limas’Crafts por email, ${MARCA.telefone ? 'telefone, ' : ''}Instagram ou Facebook. Atelier de cerâmica e olaria em Paderne, Albufeira.`,
  });
  L.push({ id: 'termos', caminho: '/termos/', titulo: TERMOS.titulo, corpo: v.legal(TERMOS), indexar: false, classe: 'pg-legal',
    descricao: EN
      ? `Who sells, how to order and pay, delivery times and costs, 14-day returns and the guarantee on ${MARCA.nome} pieces.`
      : `Quem vende, como se encomenda e paga, os prazos e os portes das entregas, as devoluções em 14 dias e a garantia das peças da ${MARCA.nome}.` });
  L.push({ id: 'privacidade', caminho: '/privacidade/', titulo: PRIVACIDADE.titulo, corpo: v.legal(PRIVACIDADE), indexar: false, classe: 'pg-legal',
    descricao: EN
      ? `What data I process when you visit the site or place an order with ${MARCA.nome}, what for, who receives it, and your rights.`
      : `Que dados trato quando visita o site ou faz uma encomenda na ${MARCA.nome}, para quê, quem os recebe, e os seus direitos.` });
  if (!EN) L.push({ id: 'erro', caminho: '/404.html', titulo: 'Página não encontrada', corpo: v.erro(), indexar: false });
  return L;
}

/** O /loja.json, que o Worker das encomendas lê: os dados da empresa para os emails e as faturas (com a morada, a mesma
 * dos Termos: o email «Encomenda paga» diz quem vende e onde), o prazo, e uma fotografia (endereço absoluto) por peça
 * à venda. */
export function lojaJson() {
  return {
    versao: 1,
    empresa: { nome: MARCA.empresa.nome, nif: MARCA.empresa.nif, morada: MARCA.empresa.morada, email: MARCA.email },
    prazo: { pt: MARCA.prazo, en: MARCA.prazo_en },
    fotos: Object.fromEntries(pecas.filter(aVenda).map((p) => [p.id, jpgDe(p.fotos[0])])),
  };
}

/** As peças para a página do pedido, nesta língua (o site.js lê-as de /pecas.json ou de /en/pecas.json): as do site,
 * com as esgotadas marcadas (uma que já estava no pedido aparece como esgotada e não conta) e o «maximo» de cada uma
 * (quantas se podem pedir: o pedido não passa disso). */
export function pecasJson() {
  return pecas.map((p) => ({
    id: p.id,
    nome: tx(p, 'nome'),
    categoria: tx(categoriaDa(p), 'nome'),
    url: url(`/pecas/${p.id}/`),
    foto: fotoUrl(p.fotos[0], 360),
    preco: typeof p.preco === 'number' ? p.preco : null,
    // em gramas, para os portes (src/lib/portes.mjs); null = sem peso, e os portes confirmam-se na resposta
    peso: Number.isInteger(p.peso) && p.peso > 0 ? p.peso : null,
    unica: !!p.unica,
    maximo: maximoDe(p),
    esgotada: esgotada(p),
    opcoes: p.opcoes ? {
      rotulo: tx(p.opcoes, 'rotulo'),
      valores: p.opcoes.valores.map((o) => ({ id: o.id, rotulo: tx(o, 'rotulo'), ...(o.foto ? { foto: fotoUrl(o.foto, 360) } : {}) })),
    } : null,
  }));
}
