/* O QUE O PAINEL LÊ E MUDA: a lista das encomendas (listarEncomendas), a ficha de uma (verEncomenda), a mudança de
 * estado (mudarEstado → mudarNoPainel) e o reembolso (reembolsar → reembolsarNoPainel). São funções (a entrada `Loja`
 * chama-as por RPC): não há HTTP nem segredo aqui.
 *
 * A LISTA faz-se SÓ dos metadados das chaves `order:` do KV (o `metadadosDe`): ler cada encomenda esgotava os
 * subpedidos de um pedido. Por isso uma mudança de estado pode levar até um minuto a chegar à lista. A FICHA lê a
 * encomenda de agora e nunca leva a `chave` (a da página pública). */
import { ESTADOS, RE_ID, lerEncomenda, alterarEncomenda, mudarEstado, razaoParaNao, anotarHistorico } from './encomenda.js';
import { stripeFetch } from './stripe.js';
import { eur } from './email.js';
import { anularPendente } from './anular.js';
import { avisarUmaVez } from './webhook.js';

export const POR_PAGINA = 100;
const MAX_PROCURA = 120;

/* Todas as chaves order:, com os metadados (o list() dá 1 000 de cada vez). */
async function todasAsChaves(env) {
  const chaves = [];
  let cursor;
  do {
    const r = await env.ORDERS.list({ prefix: 'order:', cursor, limit: 1000 });
    chaves.push(...(r.keys || []));
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return chaves;
}

/* Sem acentos nem maiúsculas, para a procura (\p{M}: as marcas que a NFD separa das letras). */
const normalizar = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const soAlgarismos = (s) => String(s || '').replace(/\D/g, '');

/* O número, o nome e o email; com 3 ou mais algarismos, também o telefone. */
function corresponde(id, m, texto) {
  if (normalizar(id).includes(texto)) return true;
  if (!m) return false;
  if (normalizar(m.nome).includes(texto) || normalizar(m.email).includes(texto)) return true;
  const algarismos = soAlgarismos(texto);
  return algarismos.length >= 3 && soAlgarismos(m.telefone).includes(algarismos);
}

/* Os metadados guardam cada linha como [nome, qtd, peça] (as antigas, sem a peça); o painel recebe { nome, qtd, id? }. */
function resumo(id, m) {
  if (!m) return { id, estado: null };
  return {
    id,
    estado: m.estado,
    entrega: m.entrega,
    pagamento: m.pagamento,
    total: m.total,
    criada: m.criada,
    actualizada_em: m.actualizada_em,
    nome: m.nome,
    telefone: m.telefone,
    email: m.email,
    linhas: (Array.isArray(m.linhas) ? m.linhas : []).map(([nome, qtd, peca]) => ({ nome, qtd, ...(peca ? { id: peca } : {}) })),
    mais: Number(m.mais) || 0,
  };
}

export async function listarEncomendas(env, { estados = [], q = '', pagina = 1 } = {}) {
  const quais = (Array.isArray(estados) ? estados : []).filter((e) => ESTADOS.includes(e));
  const texto = normalizar(String(q || '').slice(0, MAX_PROCURA));
  let itens = (await todasAsChaves(env)).map((k) => ({ id: k.name.replace(/^order:/, ''), m: k.metadata || null }));
  if (quais.length) itens = itens.filter((x) => x.m && quais.includes(x.m.estado));
  if (texto) itens = itens.filter((x) => corresponde(x.id, x.m, texto));
  // As mais recentes primeiro, pela hora de criação (a seguir, pelo id).
  itens.sort((a, b) => {
    const ca = (a.m && a.m.criada) || '', cb = (b.m && b.m.criada) || '';
    if (ca !== cb) return cb < ca ? -1 : 1;
    return b.id < a.id ? -1 : b.id > a.id ? 1 : 0;
  });
  const total = itens.length;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const n = Math.min(paginas, Math.max(1, Math.floor(Number(pagina)) || 1));
  const fatia = itens.slice((n - 1) * POR_PAGINA, n * POR_PAGINA);
  return { encomendas: fatia.map((x) => resumo(x.id, x.m)), pagina: n, paginas, total };
}

export async function verEncomenda(env, id) {
  if (typeof id !== 'string' || !RE_ID.test(id)) return null;
  const enc = await lerEncomenda(env, id);
  if (!enc) return null;
  const { chave, ...resto } = enc;   // a chave é a da página pública: nunca sai para o painel
  return resto;
}

/* ---------------------------------------------------------------- mudar o estado */

/* Os estados que os botões do ecrã marcam (a «paga» e a «reembolsada» são da Stripe). */
export const ESTADOS_DO_ECRA = Object.freeze(['pronta', 'enviada', 'entregue', 'anulada']);
const MAX_NOTA = 300;

/* A nota: sem caracteres de controlo (as quebras de linha ficam), até 300 caracteres. */
const limparNota = (n) => (typeof n === 'string' ? n.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, MAX_NOTA) : '');
/* Quem marcou: o email da sessão do painel (vai ao histórico, nunca ao registo). */
const limparPor = (por) => (typeof por === 'string' ? por.trim().slice(0, 160) : '') || 'painel';
const semChave = (enc) => { const { chave, ...resto } = enc; return resto; };

/* → { ok: true, encomenda, email } ou { ok: false, motivo, estado?, erro? }. `de` é o estado que o ecrã mostrou: se a
   encomenda já é outra (outro aparelho, um pagamento que chegou), recusa-se com 'mudou' e o estado de agora, sem
   gravar nem mandar email. O email (uma vez só, pelo avisarUmaVez) sai depois de gravar; um que falha não desfaz a
   mudança: vem `email: 'falhou'`. O «entregue» não manda nada (email: null). */
export async function mudarNoPainel(env, id, pedido) {
  const { estado, de, nota: nota0, por: por0 } = pedido && typeof pedido === 'object' ? pedido : {};
  if (!ESTADOS_DO_ECRA.includes(estado) || !ESTADOS.includes(de)) return { ok: false, motivo: 'valor' };
  if (typeof id !== 'string' || !RE_ID.test(id)) return { ok: false, motivo: 'nao-existe' };
  const nota = limparNota(nota0);
  const por = limparPor(por0);
  const atual = await lerEncomenda(env, id);
  if (!atual) return { ok: false, motivo: 'nao-existe' };
  if (atual.estado !== de) return { ok: false, motivo: 'mudou', estado: atual.estado };
  const razao = razaoParaNao(atual, estado);
  if (razao) return { ok: false, motivo: 'transicao', erro: razao };

  // Uma por pagar: fecha a página da Stripe, liberta a reserva e avisa (o mesmo que a peça vendida fora do site).
  if (de === 'pendente' && estado === 'anulada') {
    const saida = {};
    const r = await anularPendente(env, id, { por, nota, origem: 'painel', saida });
    if (r === 'paga') return { ok: false, motivo: 'mudou', estado: 'paga' };
    if (r === 'sem-pagina') return { ok: false, motivo: 'transicao', erro: 'Esta encomenda ainda está a abrir a página de pagamento. Tenta daqui a um minuto.' };
    if (r === 'nao-existe') return { ok: false, motivo: 'nao-existe' };
    const agora = await lerEncomenda(env, id);
    if (r !== 'anulada') return { ok: false, motivo: 'mudou', estado: agora ? agora.estado : null };
    return { ok: true, encomenda: semChave(agora), email: saida.email || null };
  }

  const r = await alterarEncomenda(env, id, (x) => {
    if (x.estado !== de) return { parar: true, motivo: 'mudou' };
    const porque = razaoParaNao(x, estado);
    if (porque) return { parar: true, motivo: 'transicao', erro: porque };
    mudarEstado(x, estado, { por, nota });
    return { mudou: true };
  });
  if (!r.enc) return { ok: false, motivo: 'nao-existe' };
  if (!r.mudou) return r.motivo === 'transicao' ? { ok: false, motivo: 'transicao', erro: r.erro } : { ok: false, motivo: 'mudou', estado: r.enc.estado };
  let email = null;
  if (estado !== 'entregue') {
    try {
      email = await avisarUmaVez(env, id, estado, r.enc, { origem: 'painel', nota });
    } catch (e) {
      console.error('EMAIL POR ENVIAR', estado, id, e && e.message);
      email = 'falhou';
    }
  }
  return { ok: true, encomenda: semChave((await lerEncomenda(env, id)) || r.enc), email };
}

/* ---------------------------------------------------------------- reembolsar */

/* O que ainda falta devolver, em cêntimos: o total menos o que a Stripe diz que já voltou. Só conta se a Stripe
   confirmou o pagamento (`pago_em`); senão não há nada a devolver. */
export function porDevolver(enc) {
  const s = (enc && enc.stripe) || {};
  if (!s.pago_em) return 0;
  return Math.max(0, (Number(enc.total) || 0) - (Number(s.reembolsado_cents) || 0));
}

const RECUSA_SEM_STRIPE = 'Esta encomenda não foi paga pela Stripe: não há nada a devolver.';
const RECUSA_JA_REEMBOLSADA = 'Esta encomenda já foi reembolsada.';
const RECUSA_PERMISSAO = 'A Stripe não deixou: a chave da loja não tem a permissão dos reembolsos. Fala com o Renato.';
const RECUSA_FALHOU = 'A Stripe não conseguiu fazer o reembolso. Fala com o Renato.';
const recusa = (erro) => ({ ok: false, motivo: 'recusado', erro });
/* Um reembolso que a Stripe já dá como perdido: nada voltou ao cliente. */
const FALHADOS = new Set(['failed', 'canceled']);

/* → { ok: true, encomenda } ou { ok: false, motivo: 'nao-existe' | 'recusado', erro? }. Devolve tudo o que falta
   devolver (os parciais fazem-se na Stripe). A Idempotency-Key leva o que já estava devolvido: dois toques seguidos
   pedem o mesmo reembolso e a Stripe só o faz uma vez. O estado NÃO muda aqui: só o webhook (`charge.refunded`) a põe
   «reembolsada». A Stripe chama-se fora do alterarEncomenda, que só grava o que ela respondeu. Um reembolso que ela
   devolve `failed` ou `canceled` é recusa: não se grava nada (os outros, `pending` incluído, gravam-se). */
export async function reembolsarNoPainel(env, id, pedido) {
  if (typeof id !== 'string' || !RE_ID.test(id)) return { ok: false, motivo: 'nao-existe' };
  const por = limparPor(pedido && typeof pedido === 'object' ? pedido.por : '');
  const enc = await lerEncomenda(env, id);
  if (!enc) return { ok: false, motivo: 'nao-existe' };
  const s = enc.stripe || {};
  if (!s.pago_em || !s.payment_intent) return recusa(RECUSA_SEM_STRIPE);
  const valor = porDevolver(enc);
  if (enc.estado === 'reembolsada' || valor <= 0) return recusa(RECUSA_JA_REEMBOLSADA);
  const devolvido = Number(s.reembolsado_cents) || 0;

  let re;
  try {
    re = await stripeFetch(env, '/refunds', {
      body: { payment_intent: s.payment_intent, reason: 'requested_by_customer', metadata: { encomenda: id } },
      idempotencyKey: `reembolso-${id}-${devolvido}`,
    });
  } catch (e) {
    // Sem `status` não foi a Stripe a recusar (rede, avaria): isso atira-se.
    if (!e || typeof e.status !== 'number') throw e;
    console.error('REEMBOLSO RECUSADO', id, e.status, e.codigo || '', String(e.message || '').slice(0, 200));
    if (e.status === 401 || e.status === 403 || /permission/i.test(String(e.message || ''))) return recusa(RECUSA_PERMISSAO);
    return recusa(`A Stripe recusou o reembolso: ${String(e.message || '').slice(0, 200)}`);
  }
  if (re && FALHADOS.has(re.status)) {
    console.error('REEMBOLSO FALHADO', id, re.status);
    return recusa(RECUSA_FALHOU);
  }

  const em = new Date().toISOString();
  const r = await alterarEncomenda(env, id, (x) => {
    x.stripe = x.stripe || {};
    x.stripe.reembolso = { id: re && re.id, estado: re && re.status, valor_cents: valor, devolvido_antes: devolvido, pedido_em: em, por };
    anotarHistorico(x, { por, nota: `Reembolso de ${eur(valor)} pedido à Stripe.`, em });
    return { mudou: true };
  });
  if (!r.enc) return { ok: false, motivo: 'nao-existe' };
  return { ok: true, encomenda: semChave(r.enc) };
}
