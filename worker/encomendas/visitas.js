/* AS VISITAS DO SITE (14 dez 2026: a Clarisa quer ver as visitas; o Renato aprovou um contador próprio, com números
 * exatos, mostrado no ecrã «Visitas» do painel). Sem cookies, sem nada guardado no browser e sem guardar o IP.
 *
 *   POST /visita           o site a sério (o <body> com data-contar) manda, uma vez por página carregada, um sendBeacon
 *                          com { c, o }: o caminho da página e o nome do sítio de onde a pessoa veio ('' sem referrer).
 *                          Responde SEMPRE 204, depressa; a escrita vai no ctx.waitUntil. Pedido inválido, robô ou
 *                          travão: 204, e não conta nada.
 *   lerVisitas(env, dias)  o que a entrada Loja devolve ao painel (visitas(dias)): os últimos 7, 30 ou 90 dias.
 *
 * A D1 (binding VISITAS, base limascrafts-visitas; a tabela em migracoes/0001_visitas.sql) tem uma linha por dia,
 * caminho, origem e país, com duas contagens: `paginas` (cada página vista) e `visitas` (as páginas a que se chegou de
 * fora: de um motor de busca, de uma rede social, de outro sítio ou direto). A navegação dentro do site conta uma página
 * e não uma visita, com a origem ''. Os dias são os de Lisboa.
 *
 * O IP serve só de chave do travão (TRAVAO_VISITAS, 60 por minuto; no IPv6 conta a rede /64, como no /checkout): nunca
 * se guarda nem se escreve no registo (e o wrangler.toml desliga a linha que a Cloudflare escrevia por cada pedido, com
 * o IP nos cabeçalhos). O registo também não leva o caminho, a origem nem o país de uma página vista. */
import { lerTextoComLimite } from './http.js';
import { redeDoIp } from './validar.js';

/* O corpo de um sendBeacon do site tem umas dezenas de bytes: acima de 1 KiB não é do site. */
export const MAX_CORPO_VISITA = 1024;
/* Os períodos que o painel pede. */
export const DIAS = Object.freeze([7, 30, 90]);
/* Quantas linhas de cada lista o painel recebe. */
export const LIMITES = Object.freeze({ paginas: 40, origens: 10, paises: 10 });

const RE_CAMINHO = /^\/[a-z0-9/._-]{0,150}$/;
const RE_ORIGEM = /^[a-z0-9.-]{1,100}$/;
const RE_PAIS = /^[A-Z]{2}$/;
/* A página de pagamento da Stripe (checkout.stripe.com e afins): quem volta dela para a encomenda já estava no site, por
   isso conta como navegação interna, não como uma visita nova «vinda da Stripe». */
const DO_PAGAMENTO = /(^|\.)stripe\.com$/;
/* O painel da R-Digital: abrir o site a partir dele também não é uma visita. */
const PAINEL_DA_R_DIGITAL = 'painel.r-digital.pt';
const ROBOS = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse/i;
const DIA_MS = 86_400_000;

/* ---------------------------------------------------------------- os dias de Lisboa */

const LISBOA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' });

/* O dia de Lisboa de um instante (ms), AAAA-MM-DD. */
export function diaDeLisboa(quando = Date.now()) {
  const p = Object.fromEntries(LISBOA.formatToParts(new Date(quando)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/* O dia `n` dias antes de `dia` (conta-se no calendário, sem horas: a mudança da hora não mexe). */
const diasAntes = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) - n * DIA_MS).toISOString().slice(0, 10);

/* ---------------------------------------------------------------- o que vem no beacon */

/* O caminho da página, em minúsculas; null se não é um caminho do site (com query, #, letras de fora ou comprido). */
export function caminhoDe(c) {
  if (typeof c !== 'string') return null;
  const caminho = c.toLowerCase();
  return RE_CAMINHO.test(caminho) ? caminho : null;
}

/* Os nomes do próprio site (o do SITE_URL, com e sem «www.», e o do painel, backoffice.<domínio>): quem vem deles está a
   andar pelo site, ou abriu-o a partir do painel. */
function nomesDoSite(env) {
  let nome = 'limascrafts.pt';
  try { nome = new URL(env.SITE_URL).hostname.toLowerCase().replace(/^www\./, '') || nome; } catch { /* fica o de sempre */ }
  return new Set([nome, `www.${nome}`, `backoffice.${nome}`]);
}

/* De onde veio a página vista: { origem, visita }. '' → «direto»; o próprio site, um dos painéis ou a página de pagamento
   da Stripe → a navegação interna (origem '', não é visita); outro → o nome do sítio em minúsculas, sem «www.» (um nome
   estranho → «outro»). null se não é texto. */
export function origemDe(o, doSite) {
  if (typeof o !== 'string') return null;
  const nome = o.toLowerCase();
  if (nome === '') return { origem: 'direto', visita: true };
  if (doSite.has(nome) || nome === PAINEL_DA_R_DIGITAL || DO_PAGAMENTO.test(nome)) return { origem: '', visita: false };
  const semWww = nome.replace(/^www\./, '');
  return { origem: RE_ORIGEM.test(semWww) ? semWww : 'outro', visita: true };
}

/* O país que a Cloudflare dá ao pedido; «XX» quando não o sabe (ou dá um código que não é de um país, como o T1 do Tor). */
export const paisDe = (request) => {
  const p = request.cf && request.cf.country;
  return typeof p === 'string' && RE_PAIS.test(p) ? p : 'XX';
};

/* Os robôs (os motores de busca, as pré-visualizações das ligações, os browsers sem janela): não contam. */
const ehRobo = (request) => {
  const ua = request.headers.get('User-Agent') || '';
  return !ua.trim() || ROBOS.test(ua);
};

/* ---------------------------------------------------------------- POST /visita */

/* O travão da Cloudflare (60 por minuto por IP). Sem o binding, ou se ele falha, conta-se na mesma: uma página a mais
   não faz mal, e a resposta à pessoa não depende disto. O registo não leva o IP (nem a mensagem do erro, que o podia
   trazer). */
async function travado(env, ip) {
  const travao = env.TRAVAO_VISITAS;
  if (!travao || typeof travao.limit !== 'function') return false;
  try {
    const { success } = await travao.limit({ key: `visita:${redeDoIp(ip) || ip || 'sem-ip'}` });
    return !success;
  } catch (e) {
    console.error('visitas: o travão falhou (conta na mesma):', e && e.name);
    return false;
  }
}

const ESCRITA = `INSERT INTO visitas (dia, caminho, origem, pais, paginas, visitas) VALUES (?, ?, ?, ?, 1, ?)
  ON CONFLICT (dia, caminho, origem, pais) DO UPDATE SET paginas = paginas + 1, visitas = visitas + excluded.visitas`;

/* Depois da resposta (no ctx.waitUntil): o travão e a escrita. Nunca atira. */
async function contar(env, ip, { dia, caminho, origem, pais, visita }) {
  try {
    if (await travado(env, ip)) return;
    await env.VISITAS.prepare(ESCRITA).bind(dia, caminho, origem, pais, visita ? 1 : 0).run();
  } catch (e) {
    console.error('visitas: a página vista não se contou:', e && e.message);
  }
}

/* A rota: lê e confere o beacon, responde 204 e deixa a escrita para depois. `cors` vem do encaminhador (o corsDe). */
export async function visita(request, env, ctx, cors = {}) {
  const resposta = () => new Response(null, { status: 204, headers: { ...cors, 'Cache-Control': 'no-store' } });
  try {
    if (!env.VISITAS || ehRobo(request)) return resposta();
    const bruto = await lerTextoComLimite(request, MAX_CORPO_VISITA);
    if (bruto === null) return resposta();
    let corpo;
    try { corpo = JSON.parse(bruto); } catch { return resposta(); }
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return resposta();
    const caminho = caminhoDe(corpo.c);
    const de = origemDe(corpo.o, nomesDoSite(env));
    if (!caminho || !de) return resposta();
    const linha = { dia: diaDeLisboa(), caminho, origem: de.origem, pais: paisDe(request), visita: de.visita };
    const escrita = contar(env, request.headers.get('CF-Connecting-IP') || '', linha);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(escrita);
    else await escrita;
  } catch (e) {
    console.error('visitas: pedido por tratar:', e && e.message);
  }
  return resposta();
}

/* ---------------------------------------------------------------- o que o painel lê */

const inteiro = (n) => Math.max(0, Math.trunc(Number(n) || 0));

/* Os últimos `dias` dias (7, 30 ou 90; outro valor → null), de hoje para trás, em Lisboa:
     { dias, desde, ate, inicio, total: { visitas, paginas }, porDia: [{ dia, visitas, paginas }],
       paginas: [{ caminho, paginas, visitas }], origens: [{ origem, visitas }], paises: [{ pais, visitas }] }
   `inicio` é o primeiro dia da tabela (quando a contagem começou; null sem nada contado). `porDia` tem todos os dias,
   com zeros, por ordem. As páginas por páginas vistas; as origens (sem a navegação interna) e os países por visitas.
   Sem o binding VISITAS, ou se a D1 falha, atira (o painel diz que as visitas não estão disponíveis). Um só pedido à D1
   (batch). */
export async function lerVisitas(env, dias) {
  if (!DIAS.includes(dias)) return null;
  const db = env.VISITAS;
  if (!db) throw new Error('visitas: falta a base (o binding VISITAS)');
  const ate = diaDeLisboa();
  const desde = diasAntes(ate, dias - 1);
  const entre = (sql) => db.prepare(sql).bind(desde, ate);
  const [inicio, total, porDia, paginas, origens, paises] = (await db.batch([
    db.prepare('SELECT MIN(dia) AS inicio FROM visitas'),
    entre('SELECT SUM(visitas) AS visitas, SUM(paginas) AS paginas FROM visitas WHERE dia BETWEEN ? AND ?'),
    entre('SELECT dia, SUM(visitas) AS visitas, SUM(paginas) AS paginas FROM visitas WHERE dia BETWEEN ? AND ? GROUP BY dia'),
    entre(`SELECT caminho, SUM(paginas) AS paginas, SUM(visitas) AS visitas FROM visitas WHERE dia BETWEEN ? AND ?
      GROUP BY caminho ORDER BY SUM(paginas) DESC, caminho ASC LIMIT ${LIMITES.paginas}`),
    entre(`SELECT origem, SUM(visitas) AS visitas FROM visitas WHERE dia BETWEEN ? AND ? AND origem <> ''
      GROUP BY origem HAVING SUM(visitas) > 0 ORDER BY SUM(visitas) DESC, origem ASC LIMIT ${LIMITES.origens}`),
    entre(`SELECT pais, SUM(visitas) AS visitas FROM visitas WHERE dia BETWEEN ? AND ?
      GROUP BY pais HAVING SUM(visitas) > 0 ORDER BY SUM(visitas) DESC, pais ASC LIMIT ${LIMITES.paises}`),
  ])).map((r) => (r && Array.isArray(r.results) ? r.results : []));
  const doDia = new Map(porDia.map((r) => [r.dia, r]));
  return {
    dias,
    desde,
    ate,
    inicio: (inicio[0] && inicio[0].inicio) || null,
    total: { visitas: inteiro(total[0] && total[0].visitas), paginas: inteiro(total[0] && total[0].paginas) },
    porDia: Array.from({ length: dias }, (_, i) => {
      const dia = diasAntes(ate, dias - 1 - i);
      const r = doDia.get(dia);
      return { dia, visitas: inteiro(r && r.visitas), paginas: inteiro(r && r.paginas) };
    }),
    paginas: paginas.map((r) => ({ caminho: String(r.caminho), paginas: inteiro(r.paginas), visitas: inteiro(r.visitas) })),
    origens: origens.map((r) => ({ origem: String(r.origem), visitas: inteiro(r.visitas) })),
    paises: paises.map((r) => ({ pais: String(r.pais), visitas: inteiro(r.visitas) })),
  };
}
