/* O LOJA.JSON PUBLICADO: quem vende (empresa), o prazo e as fotos das peças. Lê-se de CATALOGO_URL (por omissão
 * SITE_URL/loja.json) com a cache da Cloudflare a 60 s no máximo: uma mudança vale no Worker um minuto depois de o site
 * se publicar, e um pico de pedidos não martela o site. Um .json não entra na cache por omissão, daí o cacheEverything.
 * Só se lê a versão 1: outra forma pára as encomendas (com a razão à vista) em vez de fazer contas sobre o que o Worker
 * não conhece.
 * E O STOCK DO MAIN, pelo painel (lerStockComLimite): o /checkout e a verificação do pagamento (webhook.js) lêem-no. */

export const VERSAO_LOJA = 1;
export const CACHE = Object.freeze({ cf: Object.freeze({ cacheTtl: 60, cacheEverything: true }) });

const eObjecto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export const urlDaLoja = (env) => env.CATALOGO_URL || `${String(env.SITE_URL || '').replace(/\/+$/, '')}/loja.json`;

/* O SITE é um Worker (limascrafts-site, na rota limascrafts.pt/*) e este está num domínio próprio da MESMA zona: aí um
   fetch() nunca chega a um Worker de rota (vai à origem dos registos A, e não há nenhuma). Por isso, com a ligação de
   serviço SITE, o loja.json pede-se por ela (direto ao Worker do site, sem cache: são só ficheiros); com um CATALOGO_URL
   (o ensaio, que vive noutra zona) lê-se pela rede, como antes. */
const pedirLoja = (env, url) => (env.SITE && !env.CATALOGO_URL ? env.SITE.fetch(new Request(url)) : fetch(url, { ...CACHE }));

/* Lança com a razão se a resposta não for 200, não for JSON, a versão for outra ou faltar empresa.nome. */
export async function lerLoja(env) {
  const url = urlDaLoja(env);
  const r = await pedirLoja(env, url);
  if (r.status !== 200) throw new Error(`loja.json ${url}: HTTP ${r.status}`);
  let loja;
  try { loja = await r.json(); } catch { throw new Error(`loja.json ${url}: não é JSON`); }
  if (!eObjecto(loja)) throw new Error(`loja.json ${url}: sem a forma esperada`);
  if (loja.versao !== VERSAO_LOJA) throw new Error(`loja.json ${url}: versão ${JSON.stringify(loja.versao ?? null)}, e o Worker só conhece a ${VERSAO_LOJA}`);
  if (!eObjecto(loja.empresa) || typeof loja.empresa.nome !== 'string' || !loja.empresa.nome.trim()) throw new Error(`loja.json ${url}: falta empresa.nome`);
  return { versao: loja.versao, empresa: loja.empresa, prazo: eObjecto(loja.prazo) ? loja.prazo : {}, fotos: eObjecto(loja.fotos) ? loja.fotos : {} };
}

/* O stock do main (o painel: env.PAINEL.lerStock) com 3 s de limite: um painel que não responde não prende quem pede.
   O pedido começa dentro de um then(): sem o binding (ou um lerStock que atira logo), a falha também passa pelo
   finally, e o temporizador não fica armado. */
export const LIMITE_DO_STOCK_MS = 3000;
export function lerStockComLimite(env, ids) {
  let temporizador;
  const limite = new Promise((_, rejeitar) => { temporizador = setTimeout(() => rejeitar(new Error('o painel não respondeu a tempo')), LIMITE_DO_STOCK_MS); });
  const pedido = Promise.resolve().then(() => env.PAINEL.lerStock(ids, { ramo: env.STOCK_RAMO }));
  return Promise.race([pedido, limite]).finally(() => clearTimeout(temporizador));
}
