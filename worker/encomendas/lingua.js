/* A LÍNGUA DO CLIENTE NO WORKER: o site manda `lingua: 'pt' | 'en'` no corpo do pedido; o Worker dá ao cliente tudo o
 * que ele vê (a página da Stripe, os emails, os erros) nessa língua. O português é a chave do dicionário (en.mjs): uma
 * frase sem tradução sai em português, nunca em branco. O email à loja fica sempre em português. */
import EN from './en.mjs';

export const LINGUAS = ['pt', 'en'];
const DICIONARIOS = { pt: {}, en: EN };

/* Qualquer coisa que não seja `en` dá o português. */
export const linguaValida = (l) => (l === 'en' ? 'en' : 'pt');

/* A frase em português na língua do dicionário: sem tradução (ou vazia) fica o português; cada {nome} troca-se por
   vars.nome (um marcador sem valor fica como está). */
export function frase(dicionario, pt, vars = {}) {
  const texto = dicionario && typeof dicionario[pt] === 'string' && dicionario[pt] !== '' ? dicionario[pt] : pt;
  return texto.replace(/\{(\w+)\}/g, (m, nome) => (Object.hasOwn(vars, nome) ? String(vars[nome]) : m));
}

/* A função de traduzir de uma língua: t(«português», { marcadores }). */
export const frasesDe = (lingua) => {
  const dicionario = DICIONARIOS[linguaValida(lingua)];
  return (pt, vars) => frase(dicionario, pt, vars);
};

export const LOCALE_STRIPE = Object.freeze({ pt: 'pt', en: 'en-GB' });

/* As páginas do site a que os emails e a Stripe levam o cliente. */
export const PAGINA_DA_ENCOMENDA = Object.freeze({ pt: '/encomenda/', en: '/en/order-status/' });
export const PAGINA_DO_PEDIDO = Object.freeze({ pt: '/pedido/', en: '/en/order/' });

/* O nome de cada zona de portes, na língua. */
export const NOME_DA_ZONA = Object.freeze({
  pt: Object.freeze({ pt: 'Portugal continental', ilhas: 'Açores e Madeira', ue: 'União Europeia' }),
  en: Object.freeze({ pt: 'Mainland Portugal', ilhas: 'Azores and Madeira', ue: 'European Union' }),
});
