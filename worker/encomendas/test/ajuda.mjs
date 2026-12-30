/* As peças comuns dos testes (as da Chama & Calma, sem os códigos de desconto): o loja.json de ensaio, um KV de
   faz-de-conta, os objetos duráveis de faz-de-conta (com os métodos da instância, como RPC), o binding EMAIL, o painel
   (o stock), uma Stripe de faz-de-conta, a rede (só o loja.json e a Stripe respondem; tudo o resto é proibido), um pedido
   ao Worker, um webhook assinado e os eventos da Stripe.

   As classes dos objetos duráveis (Encomenda, LivroDasReservas) vêm do index.js quando existirem (Tarefas 5 e 6). */
import * as modulo from '../index.js';
import { lerEncomenda } from '../encomenda.js';

export const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------------------------------------------------------------- o loja.json */

/* O loja.json de um cenário: a versão 1, uma empresa de ensaio, o prazo e as fotos. `sobre` muda chaves inteiras. */
export const lojaDeEnsaio = (sobre = {}) => ({
  versao: 1,
  empresa: { nome: "Limas'Crafts", nif: '123456789', morada: 'Rua do Atelier, 1, 8200-000 Paderne', email: 'limascrafts@gmail.com' },
  prazo: { pt: 'prazo', en: 'lead time' },
  fotos: {},
  ...sobre,
});

/* ---------------------------------------------------------------- o painel (o stock) */

/* A tabela de portes da Tarefa 1 (os valores congelados de scripts/test-portes.mjs). */
export const PORTES = Object.freeze({
  embalagem: 0,
  zonas: [
    { id: 'pt', nome: 'Portugal continental', nome_en: 'Mainland Portugal', para: 'para Portugal continental', para_en: 'to mainland Portugal', gratis_a_partir: 60,
      escaloes: [{ ate: 500, preco: 5 }, { ate: 2000, preco: 7 }, { ate: 5000, preco: 9 }, { ate: 10000, preco: 13 }] },
    { id: 'ilhas', nome: 'Açores e Madeira', nome_en: 'Azores and Madeira', para: 'para os Açores e a Madeira', para_en: 'to the Azores and Madeira', gratis_a_partir: null,
      escaloes: [{ ate: 500, preco: 5 }, { ate: 2000, preco: 7 }, { ate: 5000, preco: 12 }, { ate: 10000, preco: 17 }] },
    { id: 'ue', nome: 'Outro país da União Europeia', nome_en: 'Another EU country', para: 'para a União Europeia', para_en: 'to the European Union', gratis_a_partir: null,
      escaloes: [{ ate: 100, preco: 7 }, { ate: 250, preco: 8 }, { ate: 500, preco: 11 }, { ate: 1000, preco: 15 }, { ate: 2000, preco: 23 }] },
  ],
});

/* Uma peça do stock do painel. */
export const peca = (sobre = {}) => ({ estado: 'a-venda', maximo: 1, preco: 12, peso: 300, nome: 'Prato', nome_en: 'Plate', opcoes: null, ...sobre });

/* Os commits de faz-de-conta do painel (40 hexadecimais). */
export const HEAD_FALSO = 'a'.repeat(40);
export const COMMIT_FALSO = 'b'.repeat(40);

/* O binding PAINEL (a entrada Stock do painel) de faz-de-conta, com o contrato verdadeiro:
   lerStock(ids, { ramo }) → { head, pecas: { [id]: peca | null }, portes } (só os ids pedidos; null se não existe);
   marcarVendidas(encomenda, linhas, { ramo }) → { ok: true, commit, saltadas } e, à segunda vez para a mesma encomenda,
   { ok: true, commit, saltadas: [], repetida: true }. `saltadas` é o que a 1.ª chamada devolve (por omissão, nada).
   `chamadas` guarda cada chamada ({ metodo, args }); com `falhas.lerStock` ou `falhas.marcarVendidas` a chamada atira. */
export function painelFalso({ pecas = {}, portes = PORTES, saltadas = [] } = {}) {
  const registadas = new Set();
  const p = {
    chamadas: [],
    falhas: {},
    async lerStock(ids = [], opcoes = {}) {
      p.chamadas.push({ metodo: 'lerStock', args: [ids, opcoes] });
      if (p.falhas.lerStock) throw new Error('o painel não respondeu (lerStock)');
      const dasPecas = {};
      for (const id of ids) dasPecas[id] = Object.hasOwn(pecas, id) ? clone(pecas[id]) : null;
      return { head: HEAD_FALSO, pecas: dasPecas, portes: clone(portes) };
    },
    async marcarVendidas(encomenda, linhas, opcoes = {}) {
      p.chamadas.push({ metodo: 'marcarVendidas', args: [encomenda, linhas, opcoes] });
      if (p.falhas.marcarVendidas) throw new Error('o painel não respondeu (marcarVendidas)');
      if (registadas.has(encomenda)) return { ok: true, commit: COMMIT_FALSO, saltadas: [], repetida: true };
      registadas.add(encomenda);
      return { ok: true, commit: COMMIT_FALSO, saltadas: clone(saltadas) };
    },
  };
  return p;
}

/* ---------------------------------------------------------------- o KV */

/* Um KV com a API que o Worker usa (get, put com metadata, delete, list com prefixo e cursor). Como o da Cloudflare,
   recusa metadados acima de 1 024 bytes. */
export function kvFalso() {
  const m = new Map();
  return {
    dados: m,
    escritas: 0,
    async get(k) { const e = m.get(k); return e ? e.valor : null; },
    async put(k, v, o = {}) {
      if (o.metadata && new TextEncoder().encode(JSON.stringify(o.metadata)).length > 1024) throw new Error('KV PUT failed: 413 Metadata length exceeds limit');
      this.escritas += 1;
      m.set(k, { valor: v, metadata: o.metadata || null });
    },
    async delete(k) { m.delete(k); },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      const chaves = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const inicio = cursor ? Number(cursor) : 0;
      const fatia = chaves.slice(inicio, inicio + limit);
      const fim = inicio + fatia.length >= chaves.length;
      return { keys: fatia.map((name) => ({ name, metadata: m.get(name).metadata })), list_complete: fim, cursor: fim ? undefined : String(inicio + limit) };
    },
  };
}

/* ---------------------------------------------------------------- os objetos duráveis
   Uma instância por nome, com um storage em memória e o blockConcurrencyWhile como uma fila (como na Cloudflare: o que
   corre lá dentro não se mistura). O get() devolve um stub com o fetch e também os métodos da instância, como RPC.
   A jurisdição devolve o mesmo espaço (aqui não há sítios). `instancias` deixa os testes ver dentro; `antes(nome,
   corpo)` corre antes de cada fetch (para simular outra escrita, ou uma falha). */
function ctxFalso() {
  const m = new Map();
  let fila = Promise.resolve();
  let alarme = null;
  return {
    dados: m,
    storage: {
      async get(k) { return m.has(k) ? structuredClone(m.get(k)) : undefined; },
      async put(k, v) { m.set(k, structuredClone(v)); },
      async delete(k) { return m.delete(k); },
      async deleteAll() { m.clear(); },
      /* O alarme guarda só a hora (ms), como o da Cloudflare: nada dispara sozinho. Os testes correm-no com
         correrAlarme(). Uma hora que não é um número atira, como lá. */
      async setAlarm(quando) {
        const ms = quando instanceof Date ? quando.getTime() : quando;
        if (!Number.isFinite(ms)) throw new TypeError(`setAlarm: hora inválida (${quando})`);
        alarme = ms;
      },
      async getAlarm() { return alarme; },
      async deleteAlarm() { alarme = null; },
    },
    blockConcurrencyWhile(fn) { const p = fila.then(fn); fila = p.catch(() => {}); return p; },
  };
}
export function objectosFalsos(Classe, env) {
  const instancias = new Map();
  const ns = {
    instancias,
    antes: null,
    jurisdiction(j) { if (j !== 'eu') throw new Error(`jurisdição inesperada: ${j}`); return ns; },
    idFromName(n) { return String(n); },
    get(id) {
      if (!instancias.has(id)) instancias.set(id, new Classe(ctxFalso(), env));
      const o = instancias.get(id);
      const fetch = async (url, init) => {
        if (ns.antes) await ns.antes(id, JSON.parse(init.body));
        return o.fetch(new Request(url, init));
      };
      return new Proxy({}, {
        get(_, nome) {
          if (nome === 'fetch') return fetch;
          return typeof o[nome] === 'function' ? (...args) => o[nome](...args) : undefined;
        },
      });
    },
  };
  return ns;
}

/* O livro das reservas de faz-de-conta (o único da loja), pelos objetos de faz-de-conta do env. */
export function livroDeEnsaio(env = envFalso()) {
  const eu = env.STOCK.jurisdiction('eu');
  return eu.get(eu.idFromName('loja'));
}

/* O livro por dentro: a instância (não o stub), para ler o que ele guarda e a hora do alarme. */
export function livroPorDentro(env) {
  livroDeEnsaio(env);
  return env.STOCK.instancias.get('loja');
}
/* O que o livro guarda: { reservas, vendidas, gravadas }. */
export const lerLivro = async (env) => (await livroPorDentro(env).ctx.storage.get('livro')) || { reservas: {}, vendidas: {}, gravadas: {} };
/* A hora (ms) do alarme marcado, ou null. */
export const alarmeDoLivro = (env) => livroPorDentro(env).ctx.storage.getAlarm();

/* A Cloudflare a disparar o alarme do livro: só se estiver marcado e já for a hora. Como lá, o alarme que dispara deixa
   de estar marcado enquanto o alarm() corre (o getAlarm() dá null até alguém marcar outro). */
export async function correrAlarme(env) {
  const livro = livroPorDentro(env);
  const quando = await livro.ctx.storage.getAlarm();
  if (quando === null) throw new Error('o livro não tem alarme marcado');
  if (quando > Date.now()) throw new Error(`o alarme do livro só dispara daqui a ${quando - Date.now()} ms`);
  await livro.ctx.storage.deleteAlarm();
  await livro.alarm();
}

/* ---------------------------------------------------------------- o email (o binding EMAIL da Cloudflare) */

export function emailFalso() {
  const e = {
    enviados: [],
    tentativas: 0,
    falhar: null,   // (mensagem) => true para recusar esse email
    async send(msg) {
      e.tentativas += 1;
      if (e.falhar && e.falhar(msg)) { const erro = new Error('a Cloudflare recusou'); erro.code = 'E_DELIVERY_FAILED'; throw erro; }
      e.enviados.push(structuredClone(msg));
      return { messageId: `msg_${e.enviados.length}` };
    },
  };
  return e;
}

/* ---------------------------------------------------------------- o env */

export const SITE = 'https://limascrafts.pt';
export const LOJA_URL = `${SITE}/loja.json`;
export const ORIGEM = SITE;
export const SEGREDO_WEBHOOK = 'whsec_teste_1234567890';
export const LOJA_EMAIL = 'caixa-da-loja@exemplo.pt';
export const REMETENTE = 'encomendas@limascrafts.pt';

export function envFalso(extra = {}) {
  const env = {
    ORDERS: kvFalso(),
    TRAVAO_CHECKOUT: { limit: async () => ({ success: true }) },
    EMAIL: emailFalso(),
    PAINEL: painelFalso(),
    SITE_URL: SITE,
    CATALOGO_URL: '',
    ALLOWED_ORIGINS: SITE,
    LOGO_URL: `${SITE}/assets/marca/logo-email.png`,
    STORE_EMAIL: LOJA_EMAIL,
    FROM_EMAIL: REMETENTE,
    STRIPE_API_VERSION: '2026-07-29.dahlia',
    STOCK_RAMO: 'main',
    ENSAIO: '',
    STRIPE_SECRET_KEY: 'sk_test_x',
    STRIPE_WEBHOOK_SECRET: SEGREDO_WEBHOOK,
    ...extra,
  };
  if (!('ENCOMENDA' in extra)) env.ENCOMENDA = objectosFalsos(modulo.Encomenda, env);
  if (!('STOCK' in extra)) env.STOCK = objectosFalsos(modulo.LivroDasReservas, env);
  return env;
}

/* ---------------------------------------------------------------- a Stripe de faz-de-conta
   Guarda as sessões (cada uma com um id seu), os PaymentIntents, os reembolsos e os cancelamentos.
   `falhas.<o quê>` = uma função () => Response para fazer essa chamada falhar (sessao, expirar, ler, cancelar,
   reembolso). `estadoReembolso` é o `status` com que o reembolso volta (por omissão, 'succeeded'), e `razaoReembolso` o
   `failure_reason` de um que volta falhado.
   A IDEMPOTENCY-KEY do /refunds é como a verdadeira: a primeira resposta de cada chave fica guardada, também um erro, e
   a mesma chave repete-a (um dia, na Stripe). Um pagamento já todo devolvido não se devolve outra vez. */
const erroStripe = (mensagem, status = 400, code) => Response.json({ error: { message: mensagem, code } }, { status });

export function stripeFalsa() {
  const st = {
    n: 0,
    sessoes: new Map(),
    pis: new Map(),
    reembolsos: [],
    canceladas: [],
    pedidos: [],
    falhas: {},
    respostas: new Map(),
    estadoReembolso: 'succeeded',
    razaoReembolso: null,
    /* Devolve tudo (o /refunds e o Dashboard da Stripe). → o reembolso, ou null se já estava devolvido. */
    devolver(pi, { params = null, idem = null } = {}) {
      if (st.reembolsos.some((r) => r.payment_intent === pi && r.status !== 'failed' && r.status !== 'canceled')) return null;
      const r = { id: `re_${++st.n}`, object: 'refund', status: st.estadoReembolso, failure_reason: st.razaoReembolso, payment_intent: pi, params, idem };
      st.reembolsos.push(r);
      return r;
    },
    /* A pessoa pagou (ou completou com o Multibanco, sem pagar): a sessão fica completa. */
    completar(id, { paga = true, pi = `pi_${id.slice(-6)}` } = {}) {
      const s = st.sessoes.get(id);
      s.status = 'complete';
      s.payment_status = paga ? 'paid' : 'unpaid';
      s.payment_intent = pi;
      return s;
    },
  };
  st.responder = async (url, init = {}) => {
    const u = new URL(url);
    const caminho = u.pathname.replace(/^\/v1/, '');
    const metodo = init.method || 'GET';
    const params = new URLSearchParams(init.body ? String(init.body) : '');
    const idem = (init.headers && init.headers['Idempotency-Key']) || null;
    st.pedidos.push({ metodo, caminho, params, idem, url });
    const falha = (k) => (st.falhas[k] ? st.falhas[k]() : null);
    let m;
    if (metodo === 'POST' && caminho === '/checkout/sessions') {
      const f = falha('sessao'); if (f) return f;
      const id = `cs_test_${String(++st.n).padStart(12, '0')}`;
      const s = { id, object: 'checkout.session', url: `https://checkout.stripe.com/c/pay/${id}`, status: 'open', payment_status: 'unpaid', payment_intent: null, params, idem };
      st.sessoes.set(id, s);
      return Response.json({ id, url: s.url, status: s.status, payment_status: s.payment_status });
    }
    if ((m = /^\/checkout\/sessions\/([^/]+)\/expire$/.exec(caminho)) && metodo === 'POST') {
      const f = falha('expirar'); if (f) return f;
      const s = st.sessoes.get(decodeURIComponent(m[1]));
      if (!s) return erroStripe('No such checkout.session', 404);
      if (s.status !== 'open') return erroStripe('Only Checkout Sessions with a status of open can be expired.');
      s.status = 'expired';
      return Response.json({ id: s.id, status: s.status });
    }
    if ((m = /^\/checkout\/sessions\/([^/]+)$/.exec(caminho)) && metodo === 'GET') {
      const f = falha('ler'); if (f) return f;
      const s = st.sessoes.get(decodeURIComponent(m[1]));
      if (!s) return erroStripe('No such checkout.session', 404);
      const expandir = u.searchParams.getAll('expand[]').includes('payment_intent');
      const pi = s.payment_intent && expandir ? (st.pis.get(s.payment_intent) || { id: s.payment_intent }) : s.payment_intent;
      return Response.json({ id: s.id, object: 'checkout.session', status: s.status, payment_status: s.payment_status, payment_intent: pi });
    }
    if ((m = /^\/payment_intents\/([^/]+)\/cancel$/.exec(caminho)) && metodo === 'POST') {
      const f = falha('cancelar'); if (f) return f;
      st.canceladas.push(decodeURIComponent(m[1]));
      return Response.json({ id: m[1], status: 'canceled' });
    }
    if ((m = /^\/payment_intents\/([^/]+)$/.exec(caminho)) && metodo === 'GET') {
      const pi = st.pis.get(decodeURIComponent(m[1]));
      return pi ? Response.json(pi) : erroStripe('No such payment_intent', 404);
    }
    if (metodo === 'POST' && caminho === '/refunds') {
      const antes = idem && st.respostas.get(idem);
      if (antes) {
        return antes.corpo === String(params) ? Response.json(antes.dados, { status: antes.status })
          : erroStripe('Keys for idempotent requests can only be used with the same parameters they were first used with.');
      }
      const r = falha('reembolso') || (() => {
        const feito = st.devolver(params.get('payment_intent'), { params, idem });
        if (!feito) return erroStripe('Charge has already been refunded.', 400, 'charge_already_refunded');
        return Response.json({ id: feito.id, object: feito.object, status: feito.status, failure_reason: feito.failure_reason });
      })();
      if (idem) st.respostas.set(idem, { corpo: String(params), status: r.status, dados: await r.clone().json() });
      return r;
    }
    return erroStripe(`a Stripe de faz-de-conta não conhece ${metodo} ${caminho}`, 404);
  };
  return st;
}

/* ---------------------------------------------------------------- a rede
   `loja`: o objeto (ou uma função que o devolve, para o mudar a meio; null dá 404). Só o loja.json e a Stripe
   respondem; tudo o resto é proibido. */
export function redeFalsa({ loja = lojaDeEnsaio(), stripe = stripeFalsa() } = {}) {
  const chamadas = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    chamadas.push({ url, init });
    if (url === LOJA_URL) {
      const l = typeof loja === 'function' ? loja() : loja;
      if (l === null || l === undefined) return new Response('não há', { status: 404 });
      return typeof l === 'string' ? new Response(l) : Response.json(l);
    }
    if (url.startsWith('https://api.stripe.com/')) return stripe.responder(url, init);
    throw new Error(`rede proibida nos testes: ${url}`);
  };
  return { chamadas, stripe, repor() { globalThis.fetch = original; } };
}

/* ---------------------------------------------------------------- os pedidos */

/* Cada pedido vem de um IP diferente, salvo quando o teste diz o seu: o travão de memória do Worker é por IP e vive no
   módulo, e os testes do mesmo ficheiro partilham-no. */
let ipSeguinte = 1;
export async function pedir(worker, env, metodo, caminho, { corpo, cabecalhos = {} } = {}) {
  const init = { method: metodo, headers: { 'CF-Connecting-IP': `10.0.${Math.floor(ipSeguinte / 256) % 256}.${ipSeguinte++ % 256}`, ...cabecalhos } };
  if (corpo !== undefined) { init.body = typeof corpo === 'string' ? corpo : JSON.stringify(corpo); init.headers['content-type'] = 'application/json'; }
  const r = await worker.fetch(new Request(`https://limascrafts-encomendas.test${caminho}`, init), env);
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* texto simples */ }
  return { status: r.status, json, texto, headers: r.headers };
}

/* Uma encomenda feita pelo /checkout (o pedido-padrão com `sobre`): { encomenda, chave, sessao }. */
export async function encomendar(worker, env, sobre = {}) {
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(sobre) });
  if (r.status !== 200) throw new Error(`o /checkout respondeu ${r.status}: ${r.texto}`);
  return { encomenda: r.json.encomenda, chave: r.json.chave, sessao: (await lerEncomenda(env, r.json.encomenda)).stripe.session_id };
}

/* Um webhook assinado como a Stripe o manda (o `assinar` é do stripe.js, da Tarefa 7: só se carrega quando se usa). */
export async function webhook(worker, env, evento, { segredo = SEGREDO_WEBHOOK } = {}) {
  const { assinar } = await import('../stripe.js');
  const corpo = JSON.stringify({ created: Math.floor(Date.now() / 1000), ...evento });
  const t = Math.floor(Date.now() / 1000);
  const r = await worker.fetch(new Request('https://limascrafts-encomendas.test/stripe/webhook', {
    method: 'POST', body: corpo, headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${await assinar(corpo, t, segredo)}` },
  }), env);
  return { status: r.status, texto: await r.text() };
}

/* ---------------------------------------------------------------- os pedidos do site */

export const clienteValido = (sobre = {}) => ({
  nome: 'Ana Maria Sousa', email: 'ana.sousa@exemplo.pt', telefone: '912 345 678', nif: '123456789',
  morada: 'Rua das Flores, 10, 2.º Esq.', cp: '2735-000', localidade: 'Agualva-Cacém', pais: null, ...sobre,
});

/* O pedido-padrão (o corpo do /checkout, na forma do validar.js): uma peça, envio para o continente, MB WAY, termos
   aceites. `sobre` muda chaves inteiras; o total vem de `total_cents` (a Tarefa 9 põe o certo quando o testa). */
export const pedidoValido = (sobre = {}) => ({
  lingua: 'pt',
  linhas: [{ id: 'prato', qtd: 1, opcao: null }],
  entrega: 'envio',
  zona: 'pt',
  pagamento: 'mbway',
  cliente: clienteValido(),
  notas: '',
  termos: true,
  total_cents: 1700,
  ...sobre,
});

/* ---------------------------------------------------------------- os eventos da Stripe */

let evento = 0;
const agora = () => Math.floor(Date.now() / 1000);
/* Um evento de uma sessão (completed, async_payment_succeeded, async_payment_failed, expired). */
export const eventoDaSessao = (tipo, encomenda, sessao, { paga = false, pi = 'pi_1', metodo = 'mb_way', id, extra = {} } = {}) => ({
  id: id || `evt_${tipo}_${++evento}`,
  type: `checkout.session.${tipo}`,
  created: agora(),
  data: { object: { id: sessao, object: 'checkout.session', payment_status: paga ? 'paid' : 'unpaid', payment_intent: pi, payment_method_types: [metodo], client_reference_id: encomenda, metadata: { encomenda }, ...extra } },
});
export const MB = Object.freeze({ entity: '12345', reference: '123 456 789', expires_at: 1800600000, hosted_voucher_url: 'https://payments.stripe.com/multibanco/voucher/x' });
/* O PaymentIntent de um Multibanco à espera do pagamento, como o lerPi o devolve (para a Stripe de faz-de-conta). */
export const piMultibanco = (id = 'pi_mb', sobre = {}) => ({
  id, object: 'payment_intent', status: 'requires_action', amount: 1700,
  next_action: { type: 'multibanco_display_details', multibanco_display_details: { ...MB } }, ...sobre,
});
/* A referência Multibanco (payment_intent.requires_action). */
export const eventoMultibanco = (encomenda, { pi = 'pi_1', id } = {}) => ({
  id: id || `evt_mb_${++evento}`,
  type: 'payment_intent.requires_action',
  created: agora(),
  data: { object: { id: pi, object: 'payment_intent', status: 'requires_action', metadata: { encomenda }, next_action: { type: 'multibanco_display_details', multibanco_display_details: MB } } },
});
/* Um reembolso (charge.refunded): `devolvido` de `total` cêntimos. */
export const eventoReembolso = (encomenda, { pi = 'pi_1', devolvido, total, id, metadata = { encomenda } } = {}) => ({
  id: id || `evt_reembolso_${++evento}`,
  type: 'charge.refunded',
  created: agora(),
  data: { object: { id: `ch_${pi}`, object: 'charge', payment_intent: pi, amount: total, amount_refunded: devolvido, metadata } },
});

/* Um reembolso que falhou depois de a Stripe o dar como feito (refund.failed), às vezes dias depois. Um que se fez no
   Dashboard não traz a nossa metadata. */
export const eventoReembolsoFalhado = (encomenda, { pi = 'pi_1', re = 're_1', valor = 1700, razao = 'expired_or_canceled_card', id, metadata = { encomenda } } = {}) => ({
  id: id || `evt_reembolso_falhado_${++evento}`,
  type: 'refund.failed',
  created: agora(),
  data: { object: { id: re, object: 'refund', status: 'failed', amount: valor, failure_reason: razao, payment_intent: pi, charge: `ch_${pi}`, metadata } },
});

/* ---------------------------------------------------------------- o texto dos emails */

/* A frase que o Renato não quer em lado nenhum, montada por pedaços para nem este ficheiro a ter; procura-se sem
   acentos nem maiúsculas. */
export const semAcentos = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const FRASE_PROIBIDA = new RegExp(['obrigacao', 'de', 'pagar'].join('\\s+'));
/* A desistência nunca se empurra: nada de «sem dar justificação», «basta dizer-nos»… (PT, sem acentos) nem «without
   giving any reason», «just tell us»… (EN). Montadas por pedaços, como a de cima. */
export const DESISTENCIA_EMPURRADA = new RegExp([
  ['sem', 'dar', 'justificacao'], ['sem', 'indicar', 'o', 'motivo'], ['basta', 'dizer-nos'], ['sem', 'complicacoes'],
  ['without', 'giving', 'any', 'reason'], ['just', 'tell', 'us'], ['pode', 'devolver'], ['devolucao', 'gratuita'], ['no', 'questions', 'asked'],
].map((partes) => partes.join('\\s+')).join('|'), 'i');
/* A primeira pessoa do plural: a loja é uma só pessoa («recebi», «combino»), nunca «nós» nem «we». Palavras inteiras
   (o «\b» do JavaScript não conhece letras acentuadas). O «nos» de «nos Termos» (em + os) não conta. */
export const PLURAL = /(?<!\p{L})(nós|nossa|nossas|nosso|nossos|connosco|recebemos|enviámos|enviamos|mandamos|mandámos|devolvemos|combinamos|vamos|temos|estamos|somos|podemos|fazemos|agradecemos|we|our|ours|us|we'll|we're)(?!\p{L})/iu;
/* O texto de um HTML de email, para comparar os factos com os do texto: sem etiquetas e sem as entidades. */
export function textoDoHtml(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|title)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(a|strong|span|b|em|i)\b[^>]*>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ');
}
