/* OS MEIOS DE PAGAMENTO DA LIMAS'CRAFTS (pelo Stripe), partilhados pelo site e pelo Worker das encomendas.
 *
 * É um ES module puro (nenhum import, nada de node:*), porque corre no gerador do site, no browser e num Worker.
 */

/** Os meios que o pedido aceita, pela ordem em que aparecem. */
export const MEIOS_DE_PAGAMENTO = Object.freeze(['cartao', 'mbway', 'multibanco']);

/** Como cada meio se chama nos textos legais e nas mensagens, em PT e em EN. */
export const NOMES_DOS_PAGAMENTOS = Object.freeze({
  cartao: Object.freeze({ pt: 'cartão (com Apple Pay e Google Pay)', en: 'card (with Apple Pay and Google Pay)' }),
  mbway: Object.freeze({ pt: 'MB WAY', en: 'MB WAY' }),
  multibanco: Object.freeze({ pt: 'Multibanco', en: 'Multibanco' }),
});
