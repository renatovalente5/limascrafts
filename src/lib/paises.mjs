/* OS PAÍSES DA UNIÃO EUROPEIA PARA ONDE A LIMAS'CRAFTS ENVIA (sem Portugal, que tem as suas zonas; o Reino Unido ficou
 * de fora a 3 dez 2026, por causa da alfândega). Partilhados pelo site e pelo Worker das encomendas.
 *
 * id = código ISO 3166-1 alfa-2 (a Grécia é «GR»); pt e en = o nome do país, por ordem alfabética do nome em PT.
 *
 * É um ES module puro (nenhum import, nada de node:*), porque corre no gerador do site, no browser e num Worker.
 */

export const PAISES_UE = Object.freeze([
  Object.freeze({ id: 'DE', pt: 'Alemanha', en: 'Germany' }),
  Object.freeze({ id: 'AT', pt: 'Áustria', en: 'Austria' }),
  Object.freeze({ id: 'BE', pt: 'Bélgica', en: 'Belgium' }),
  Object.freeze({ id: 'BG', pt: 'Bulgária', en: 'Bulgaria' }),
  Object.freeze({ id: 'CZ', pt: 'Chéquia', en: 'Czechia' }),
  Object.freeze({ id: 'CY', pt: 'Chipre', en: 'Cyprus' }),
  Object.freeze({ id: 'HR', pt: 'Croácia', en: 'Croatia' }),
  Object.freeze({ id: 'DK', pt: 'Dinamarca', en: 'Denmark' }),
  Object.freeze({ id: 'SK', pt: 'Eslováquia', en: 'Slovakia' }),
  Object.freeze({ id: 'SI', pt: 'Eslovénia', en: 'Slovenia' }),
  Object.freeze({ id: 'ES', pt: 'Espanha', en: 'Spain' }),
  Object.freeze({ id: 'EE', pt: 'Estónia', en: 'Estonia' }),
  Object.freeze({ id: 'FI', pt: 'Finlândia', en: 'Finland' }),
  Object.freeze({ id: 'FR', pt: 'França', en: 'France' }),
  Object.freeze({ id: 'GR', pt: 'Grécia', en: 'Greece' }),
  Object.freeze({ id: 'HU', pt: 'Hungria', en: 'Hungary' }),
  Object.freeze({ id: 'IE', pt: 'Irlanda', en: 'Ireland' }),
  Object.freeze({ id: 'IT', pt: 'Itália', en: 'Italy' }),
  Object.freeze({ id: 'LV', pt: 'Letónia', en: 'Latvia' }),
  Object.freeze({ id: 'LT', pt: 'Lituânia', en: 'Lithuania' }),
  Object.freeze({ id: 'LU', pt: 'Luxemburgo', en: 'Luxembourg' }),
  Object.freeze({ id: 'MT', pt: 'Malta', en: 'Malta' }),
  Object.freeze({ id: 'NL', pt: 'Países Baixos', en: 'Netherlands' }),
  Object.freeze({ id: 'PL', pt: 'Polónia', en: 'Poland' }),
  Object.freeze({ id: 'RO', pt: 'Roménia', en: 'Romania' }),
  Object.freeze({ id: 'SE', pt: 'Suécia', en: 'Sweden' }),
]);

/** O código é de um país da UE (sem Portugal)? */
export function paisDaUe(id) {
  return PAISES_UE.some(function (p) { return p.id === id; });
}

/** O nome do país, em 'pt' ou 'en'; null se não é um país da lista. */
export function nomeDoPais(id, lingua) {
  const p = PAISES_UE.find(function (x) { return x.id === id; });
  return p ? (lingua === 'en' ? p.en : p.pt) : null;
}
