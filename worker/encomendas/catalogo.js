/* O LOJA.JSON PUBLICADO: quem vende (empresa), o prazo e as fotos das peças. Lê-se de CATALOGO_URL (por omissão
 * SITE_URL/loja.json) com a cache da Cloudflare a 60 s no máximo: uma mudança vale no Worker um minuto depois de o site
 * se publicar, e um pico de pedidos não martela o site. Um .json não entra na cache por omissão, daí o cacheEverything.
 * Só se lê a versão 1: outra forma pára as encomendas (com a razão à vista) em vez de fazer contas sobre o que o Worker
 * não conhece. */

export const VERSAO_LOJA = 1;
export const CACHE = Object.freeze({ cf: Object.freeze({ cacheTtl: 60, cacheEverything: true }) });

const eObjecto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export const urlDaLoja = (env) => env.CATALOGO_URL || `${String(env.SITE_URL || '').replace(/\/+$/, '')}/loja.json`;

/* Lança com a razão se a resposta não for 200, não for JSON, a versão for outra ou faltar empresa.nome. */
export async function lerLoja(env) {
  const url = urlDaLoja(env);
  const r = await fetch(url, { ...CACHE });
  if (r.status !== 200) throw new Error(`loja.json ${url}: HTTP ${r.status}`);
  let loja;
  try { loja = await r.json(); } catch { throw new Error(`loja.json ${url}: não é JSON`); }
  if (!eObjecto(loja)) throw new Error(`loja.json ${url}: sem a forma esperada`);
  if (loja.versao !== VERSAO_LOJA) throw new Error(`loja.json ${url}: versão ${JSON.stringify(loja.versao ?? null)}, e o Worker só conhece a ${VERSAO_LOJA}`);
  if (!eObjecto(loja.empresa) || typeof loja.empresa.nome !== 'string' || !loja.empresa.nome.trim()) throw new Error(`loja.json ${url}: falta empresa.nome`);
  return { versao: loja.versao, empresa: loja.empresa, prazo: eObjecto(loja.prazo) ? loja.prazo : {}, fotos: eObjecto(loja.fotos) ? loja.fotos : {} };
}
