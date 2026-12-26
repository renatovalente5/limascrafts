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
 * pessoa) e a 404. São as de `indexar: false` em src/paginas.mjs, e o scripts/testar.mjs confere as duas listas. Os
 * Termos e a Privacidade abriram a 26 dez 2026: é nos Termos que estão os envios, as devoluções e quem vende, e o Google
 * Merchant Center compara-os com o que a conta diz. */
export const FORA_DO_GOOGLE = Object.freeze(['/pedido/', '/encomenda/', '/404.html']);

/** O @id da loja nos dados estruturados: a oferta de cada peça diz que é ela que vende. */
export const ID_DA_LOJA = 'https://limascrafts.pt/#loja';
