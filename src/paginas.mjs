// A lista das páginas, igual nas três propostas (cada proposta faz o corpo de cada uma à sua maneira).
import { MARCA, pecas, categorias, jpgDe, IMAGENS, absoluto, url, fotoUrl } from './util.mjs';
import { TERMOS, PRIVACIDADE, ENCOMENDAR, SOBRE, CONTACTOS, POR_ENCOMENDA } from './conteudo.mjs';
import { ldInicio } from './layout.mjs';

const migalhas = (itens) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: itens.map(([nome, caminho], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: absoluto(caminho) })),
});

export function listaDePaginas(v) {
  const L = [];
  L.push({ id: 'inicio', caminho: '/', inicio: true, titulo: MARCA.nome, corpo: v.inicio(), ld: ldInicio() });
  L.push({
    id: 'loja', caminho: '/loja/', titulo: 'Loja', corpo: v.loja(null),
    descricao: 'Pratos, peixes, máscaras, espanta-espíritos, jarras e presépios em cerâmica, feitos à mão em Paderne. Pedidos por email ou Instagram.',
    ld: [migalhas([['Início', '/'], ['Loja', '/loja/']])],
  });
  for (const c of categorias) {
    L.push({
      id: 'loja', sub: c.id, caminho: `/loja/${c.id}/`, titulo: c.nome, corpo: v.loja(c), classe: 'pg-categoria',
      descricao: `${c.nome} da Limas’Crafts: ${c.frase.charAt(0).toLowerCase()}${c.frase.slice(1)}`,
      ld: [migalhas([['Início', '/'], ['Loja', '/loja/'], [c.nome, `/loja/${c.id}/`]])],
    });
  }
  for (const p of pecas) {
    const f = p.fotos[0];
    const ld = {
      '@context': 'https://schema.org', '@type': 'Product', name: p.nome, description: p.frase,
      image: p.fotos.map(jpgDe), brand: { '@type': 'Brand', name: MARCA.nome }, material: 'Cerâmica',
    };
    if (typeof p.preco === 'number') ld.offers = { '@type': 'Offer', price: p.preco.toFixed(2), priceCurrency: 'EUR', availability: 'https://schema.org/InStock', url: absoluto(`/pecas/${p.id}/`) };
    L.push({
      id: 'peca', peca: p, caminho: `/pecas/${p.id}/`, titulo: p.nome, corpo: v.peca(p), descricao: p.frase,
      imagem: jpgDe(f), imagemW: IMAGENS[f].w, imagemH: IMAGENS[f].h,
      ld: [ld, migalhas([['Início', '/'], ['Loja', '/loja/'], [categorias.find((c) => c.id === p.categoria).nome, `/loja/${p.categoria}/`], [p.nome, `/pecas/${p.id}/`]])],
    });
  }
  L.push({ id: 'pedido', caminho: '/pedido/', titulo: 'O seu pedido', corpo: v.pedido(), indexar: false, descricao: 'As peças que escolheu. O pedido segue por email ou pelo Instagram.' });
  L.push({ id: 'por-encomenda', caminho: '/por-encomenda/', titulo: POR_ENCOMENDA.titulo, corpo: v.porEncomenda(), descricao: `${POR_ENCOMENDA.frase} E peças para lojas, em série ou exclusivas.` });
  L.push({ id: 'sobre', caminho: '/sobre/', titulo: 'Sobre', corpo: v.sobre(), descricao: `${SOBRE.titulo} ${MARCA.historia[0]}` });
  L.push({ id: 'encomendar', caminho: '/como-encomendar/', titulo: ENCOMENDAR.titulo, corpo: v.encomendar(), descricao: 'Como fazer o pedido, os envios para Portugal e para a Europa, os portes e o pagamento.' });
  L.push({ id: 'contactos', caminho: '/contactos/', titulo: CONTACTOS.titulo, corpo: v.contactos(), descricao: 'Fale com a Limas’Crafts por email, Instagram ou Facebook. Atelier em Paderne, Albufeira.' });
  L.push({ id: 'termos', caminho: '/termos/', titulo: TERMOS.titulo, corpo: v.legal(TERMOS), indexar: false, classe: 'pg-legal' });
  L.push({ id: 'privacidade', caminho: '/privacidade/', titulo: PRIVACIDADE.titulo, corpo: v.legal(PRIVACIDADE), indexar: false, classe: 'pg-legal' });
  L.push({ id: 'erro', caminho: '/404.html', titulo: 'Página não encontrada', corpo: v.erro(), indexar: false });
  return L;
}

/** As peças para o pedido desta proposta (assets partilhados, ligações desta proposta). */
export function pecasJson() {
  return pecas.map((p) => ({
    id: p.id,
    nome: p.nome,
    categoria: categorias.find((c) => c.id === p.categoria).nome,
    url: url(`/pecas/${p.id}/`),
    foto: fotoUrl(p.fotos[0], 360),
    preco: typeof p.preco === 'number' ? p.preco : null,
    unica: !!p.unica,
    opcoes: p.opcoes ? {
      rotulo: p.opcoes.rotulo,
      valores: p.opcoes.valores.map((o) => ({ id: o.id, rotulo: o.rotulo, ...(o.foto ? { foto: fotoUrl(o.foto, 360) } : {}) })),
    } : null,
  }));
}
