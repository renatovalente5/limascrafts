// O site nos motores de busca (aberto ao Google a 11 dez 2026): a posse no Search Console e no Bing Webmaster Tools,
// a chave do IndexNow e as páginas que ficam fora do Google. Estes códigos são públicos por natureza (a meta-etiqueta,
// o BingSiteAuth.xml e o ficheiro da chave estão no site); o do Bing é o da conta, o mesmo em todos os sites dela.

export const VERIFICACOES = Object.freeze({
  // Uma meta-etiqueta por código: o do Search Console (propriedade https://limascrafts.pt/) e o do Merchant Center
  // da Clarisa (a conta limascrafts@gmail.com, para o Google Shopping).
  'google-site-verification': Object.freeze([
    'XNglVeTzK24db_B8ntCggzQvwcUbCb5Xn_0-vNaFexY',
    'OTCApdyYYUUo010XVHfFOc_ej18jV58dMKST3sNAotg',
  ]),
  'msvalidate.01': 'DE1BA388910A8DC62D873CAEEF7B2BB8',
});

/** A chave do IndexNow: o site serve-a em /<chave>.txt, e o scripts/indexnow.mjs avisa o Bing (e os outros) depois
 * de publicar. */
export const INDEXNOW = '7a3ff31529d7291c8a251bf7e873e906';

/** As páginas (o caminho português) que levam noindex e ficam fora do sitemap: o pedido e a encomenda (são de cada
 * pessoa), os legais (não são para quem procura cerâmica, e tiravam o lugar à loja) e a 404. São as de `indexar: false` em
 * src/paginas.mjs, e o scripts/testar.mjs confere as duas listas. O Google Merchant Center lê os Termos na mesma: o noindex
 * só os tira da pesquisa, e o robots.txt não os fecha. */
export const FORA_DO_GOOGLE = Object.freeze(['/pedido/', '/encomenda/', '/termos/', '/privacidade/', '/404.html']);

/** O TÍTULO QUE O GOOGLE MOSTRA (26 dez 2026, com as palavras-chave que a Clarisa mandou): o <title> diz o que há na página,
 * «Pratos de cerâmica pintados à mão» e não só «Pratos». O nome que se lê na página, nos menus e na partilha continua a ser
 * o que ela escreveu no painel. Um nome que já diga o material fica como está. */
const DIZ_O_MATERIAL = /cerâmic|faiança|barro|terracota|azulejo|ceramic|clay|pottery|terracotta|tile/i;
export const tituloNoGoogle = (nome, lingua) => {
  if (DIZ_O_MATERIAL.test(nome)) return nome;
  return lingua === 'en' ? `${nome}, handmade ceramics` : `${nome} em cerâmica`;
};

/** Os das categorias. O `nome` é o que cada uma tinha no painel quando isto se escreveu: se a Clarisa o mudar, ou criar uma
 * categoria nova, o título passa a ser o nome dela com «em cerâmica». */
const DAS_CATEGORIAS = Object.freeze({
  nauticas: { nome: 'Náuticas', pt: 'Peixes e decoração náutica em cerâmica', en: 'Ceramic fish and nautical decor' },
  parede: { nome: 'Decorações de parede', pt: 'Andorinhas e decorações de parede em cerâmica', en: 'Ceramic swallows and wall decorations' },
  pratos: { nome: 'Pratos', pt: 'Pratos de cerâmica pintados à mão', en: 'Hand-painted ceramic plates' },
  'espanta-espiritos': { nome: 'Espanta-espíritos', pt: 'Espanta-espíritos de cerâmica feitos à mão', en: 'Handmade ceramic wind chimes' },
  natal: { nome: 'Presépios e Natal', pt: 'Presépios e decorações de Natal em cerâmica', en: 'Ceramic nativity scenes and Christmas decorations' },
  casticais: { nome: 'Castiçais', pt: 'Castiçais de cerâmica feitos à mão', en: 'Handmade ceramic candle holders' },
  incenso: { nome: 'Incenso e óleos', pt: 'Queimadores de incenso e de óleos em cerâmica', en: 'Ceramic incense and oil burners' },
  prendinhas: { nome: 'O canto dos encantos', pt: 'Lembranças, prendas e souvenirs de cerâmica', en: 'Handmade ceramic gifts and souvenirs' },
  'ultimas-pecas': { nome: 'Últimas peças', pt: 'Últimas peças de cerâmica feitas à mão', en: 'Last handmade ceramic pieces' },
  saboneteiras: { nome: 'Saboneteiras', pt: 'Saboneteiras de cerâmica feitas à mão', en: 'Handmade ceramic soap dishes' },
});
export const tituloDaCategoria = (c, nome, lingua) => {
  const feito = DAS_CATEGORIAS[c.id];
  return feito && feito.nome === c.nome ? feito[lingua] : tituloNoGoogle(nome, lingua);
};

/** O @id da loja nos dados estruturados: a oferta de cada peça diz que é ela que vende. */
export const ID_DA_LOJA = 'https://limascrafts.pt/#loja';

/** O NOME DA LOJA, COMO AS PESSOAS O ESCREVEM (26 dez 2026): com «limas crafts» e «limas'crafts» o Google mostrava o Facebook
 * e o Instagram dela, e não o site. Vão nos dados estruturados da página inicial (alternateName), pela ordem de preferência,
 * que é como o Google pede: https://developers.google.com/search/docs/appearance/site-names */
export const OUTROS_NOMES = Object.freeze(['Limas Crafts', 'LimasCrafts', 'Limascraft']);

/** A ficha dela no Google (o Perfil da Empresa, criado a 26 dez 2026): diz ao Google que a ficha e o site são a mesma loja. */
export const FICHA_NO_GOOGLE = 'https://www.google.com/maps?cid=984555895715397684';

/** O Pinterest dela, que o Google mostra quando se procura a loja. Aponta para o site desde 26 dez 2026 (antes ia para a Etsy). */
export const PINTEREST = 'https://www.pinterest.com/coryamor/';
