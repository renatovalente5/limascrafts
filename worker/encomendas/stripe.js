/* A STRIPE, sem o SDK: a REST API por fetch() (o Worker não tem dependências), a assinatura dos webhooks com
   crypto.subtle, a Checkout Session e a aplicação dos eventos à encomenda. A base é o stripe.js da Chama & Calma, com a
   língua (o locale e as páginas) da Franja Kids.
   Princípios:
     · «Dinheiro recebido» é payment_status !== 'unpaid'. Um checkout.session.completed, por si só, NÃO é pagamento:
       com o Multibanco chega com payment_status 'unpaid', a referência vem no payment_intent.requires_action, e o
       dinheiro no async_payment_succeeded.
     · A Stripe não garante a ordem dos eventos: um evento atrasado nunca desfaz um facto posterior (uma encomenda
       paga não volta a «pendente» nem a «falhou», uma «enviada» não volta a «paga»).
     · Só se aceitam eventos das sessões que ESTE Worker abriu (eDestaEncomenda).
     · Para a Stripe vai só o nome de cada peça, a quantidade, o preço e a opção, os portes, o email (para o
       pagamento) e o número da encomenda. O telefone, a morada, o NIF e as notas ficam SÓ na encomenda e nos emails. */

import { mudarEstado, anotarHistorico } from './encomenda.js';
import { METODO_STRIPE } from './validar.js';
import { LOCALE_STRIPE, PAGINA_DA_ENCOMENDA, NOME_DA_ZONA } from './lingua.js';

const API = 'https://api.stripe.com/v1';
/* Meia hora para pagar. A Stripe pede pelo menos 30 minutos contados da hora DELA: o minuto a mais evita que um
   relógio adiantado ou a demora do pedido façam a Stripe recusar a sessão. */
export const DURACAO_SESSAO_SEGUNDOS = 30 * 60;
export const MARGEM_SESSAO_SEGUNDOS = 60;
/* O rótulo da linha dos portes na página da Stripe, na língua da encomenda. */
const ROTULO_DOS_PORTES = Object.freeze({ pt: 'Portes', en: 'Shipping' });

/* A codificação form-urlencoded aninhada que a Stripe exige (não aceita JSON):
   line_items[0][price_data][unit_amount]=1990, expand[]=payment_intent. */
export function formEncode(obj, prefixo, saida) {
  saida = saida || [];
  for (const chave of Object.keys(obj)) {
    const v = obj[chave];
    if (v === undefined || v === null || v === '') continue;
    const caminho = prefixo ? `${prefixo}[${chave}]` : chave;
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        if (x !== null && typeof x === 'object') formEncode(x, `${caminho}[${i}]`, saida);
        else saida.push(`${encodeURIComponent(`${caminho}[]`)}=${encodeURIComponent(x)}`);
      });
    } else if (typeof v === 'object') {
      formEncode(v, caminho, saida);
    } else {
      saida.push(`${encodeURIComponent(caminho)}=${encodeURIComponent(v)}`);
    }
  }
  return saida.join('&');
}

export async function stripeFetch(env, caminho, { method = 'POST', body, idempotencyKey } = {}) {
  // trim(): um espaço colado à chave dá um 401 igual ao de uma chave revogada.
  const headers = {
    Authorization: `Bearer ${String(env.STRIPE_SECRET_KEY || '').trim()}`,
    'Stripe-Version': env.STRIPE_API_VERSION,
  };
  if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const r = await fetch(`${API}${caminho}`, { method, headers, body: body ? formEncode(body) : undefined });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error((dados && dados.error && dados.error.message) || `HTTP ${r.status}`);
    e.status = r.status;
    e.codigo = dados && dados.error && dados.error.code;
    throw e;
  }
  return dados;
}

/* ---------------------------------------------------------------- a assinatura dos webhooks
   Stripe-Signature: t=1699999999,v1=<hex>[,v1=<hex>]; assinado = HMAC-SHA256(`${t}.${corpo}`). O corpo TEM de ser o
   texto cru, byte a byte. */
const TOLERANCIA_SEGUNDOS = 300;

function iguaisHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function assinar(corpo, t, segredo) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${corpo}`)));
}

export async function verificarAssinatura(corpo, cabecalho, segredo, agoraSegundos) {
  if (!cabecalho) throw new Error('assinatura ausente');
  let t = null;
  const v1 = [];
  for (const parte of cabecalho.split(',')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    const k = parte.slice(0, i).trim(), v = parte.slice(i + 1).trim();
    if (k === 't') t = v; else if (k === 'v1') v1.push(v);
  }
  if (!t || !v1.length) throw new Error('assinatura malformada');
  const idade = Math.abs(agoraSegundos - parseInt(t, 10));
  if (!Number.isFinite(idade) || idade > TOLERANCIA_SEGUNDOS) throw new Error('timestamp fora da tolerância');
  const mac = await assinar(corpo, t, segredo);
  if (!v1.some((s) => iguaisHex(s, mac))) throw new Error('assinatura inválida');
  return JSON.parse(corpo);
}

/* ---------------------------------------------------------------- a Checkout Session */

/* Quando a sessão da encomenda acaba (expires_at, em segundos): meia hora e a margem depois da hora da ENCOMENDA, não da
   deste pedido. Repetir o criarSessao (um timeout, um 5xx) manda a mesma chave com o mesmo corpo, e a Stripe devolve a
   sessão original em vez de recusar por parâmetros diferentes. A encomenda nasce milissegundos antes, por isso a margem
   de 60 s continua a cobrir o relógio da Stripe. A reserva das peças conta daqui (index.js). */
export function expiraEmDaSessao(enc) {
  const criada = Date.parse(enc.criada);
  return (Number.isFinite(criada) ? Math.floor(criada / 1000) : Math.floor(Date.now() / 1000)) + DURACAO_SESSAO_SEGUNDOS + MARGEM_SESSAO_SEGUNDOS;
}

/* A página segura da Stripe para esta encomenda: na língua dela, só com o meio de pagamento escolhido, uma linha por
   peça com o preço que ESTE Worker calculou e os portes numa linha à parte. Devolve { id, url, expires_at }. */
export async function criarSessao(env, enc) {
  const metodo = METODO_STRIPE[enc.pagamento];
  if (!metodo) throw new Error(`meio de pagamento desconhecido: ${enc.pagamento}`);
  const pagina = `${env.SITE_URL}${PAGINA_DA_ENCOMENDA[enc.lingua]}`;
  const expiraEm = expiraEmDaSessao(enc);
  const params = {
    ui_mode: 'hosted_page',
    mode: 'payment',
    locale: LOCALE_STRIPE[enc.lingua],
    // um só meio, escrito com o índice (payment_method_types[0])
    payment_method_types: { 0: metodo },
    customer_email: enc.cliente.email,
    client_reference_id: enc.id,
    // o número e a chave vão nos dois endereços: o regresso lê a encomenda, e o «Voltar» fecha a página e a encomenda
    success_url: `${pagina}?e=${enc.id}&c=${enc.chave}&s={CHECKOUT_SESSION_ID}`,
    cancel_url: `${pagina}?cancelado=${enc.id}&c=${enc.chave}`,
    expires_at: expiraEm,
    line_items: enc.linhas.map((l) => ({
      quantity: l.qtd,
      price_data: { currency: 'eur', unit_amount: l.preco, product_data: { name: l.nome, description: l.opcao || undefined } },
    })),
    metadata: { encomenda: enc.id },
    payment_intent_data: { metadata: { encomenda: enc.id } },
  };
  if (enc.portes > 0) {
    const nomeDaZona = NOME_DA_ZONA[enc.lingua][enc.zona];
    params.line_items.push({
      quantity: 1,
      price_data: { currency: 'eur', unit_amount: enc.portes, product_data: { name: `${ROTULO_DOS_PORTES[enc.lingua]}: ${nomeDaZona}` } },
    });
  }
  const r = await stripeFetch(env, '/checkout/sessions', { body: params, idempotencyKey: `chk_${enc.id}` });
  return { id: r.id, url: r.url, expires_at: Number.isFinite(r.expires_at) ? r.expires_at : expiraEm };
}

/* Fecha a sessão (a encomenda foi cancelada ou o pagamento já não se espera). */
export const expirarSessao = (env, id) => stripeFetch(env, `/checkout/sessions/${encodeURIComponent(id)}/expire`);

/* Lê a sessão com o PaymentIntent já expandido (o alarme vê aí o estado e a referência Multibanco). */
export const lerSessao = (env, id) => stripeFetch(env, `/checkout/sessions/${encodeURIComponent(id)}?expand%5B%5D=payment_intent`, { method: 'GET' });

export const lerPi = (env, id) => stripeFetch(env, `/payment_intents/${encodeURIComponent(id)}`, { method: 'GET' });
export const cancelarPi = (env, id) => stripeFetch(env, `/payment_intents/${encodeURIComponent(id)}/cancel`);

/* ---------------------------------------------------------------- os eventos */

/* Os eventos a subscrever no endpoint da Stripe: um só por facto. */
export const EVENTOS = Object.freeze([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
  'payment_intent.requires_action',
  'charge.refunded',
  'refund.failed',
]);

/* A referência Multibanco de um PaymentIntent (next_action), na forma que se grava: a entidade, a referência, o valor
   em cêntimos, a validade (segundos desde 1970) e a página da Stripe com ela. Sem entidade ou referência, null. */
export function multibancoDe(pi) {
  const mb = pi && pi.next_action && pi.next_action.multibanco_display_details;
  if (!mb || !mb.entity || !mb.reference) return null;
  return {
    entidade: String(mb.entity),
    referencia: String(mb.reference),
    valor: Number.isInteger(pi.amount) ? pi.amount : null,
    validade: Number.isFinite(mb.expires_at) ? mb.expires_at : null,
    url: typeof mb.hosted_voucher_url === 'string' ? mb.hosted_voucher_url : null,
  };
}

/* Os estados que um pagamento ainda pode promover a «paga». Os outros já são posteriores (a loja marcou a encomenda, ou
   a Stripe devolveu o dinheiro) ou finais. */
const PODE_FICAR_PAGA = ['pendente', 'falhou', 'expirou'];

/* O meio de pagamento, quando a sessão o diz sem dúvida (aqui leva sempre um só). */
const metodoDe = (obj) => {
  const t = Array.isArray(obj.payment_method_types) ? obj.payment_method_types : [];
  return t.length === 1 && typeof t[0] === 'string' ? t[0] : null;
};

function marcarPaga(enc, obj, em, avisos) {
  if (PODE_FICAR_PAGA.includes(enc.estado)) {
    mudarEstado(enc, 'paga', { por: 'stripe', em });
    avisos.push('paga');
  } else if (enc.estado === 'anulada') {
    // A loja anulou a encomenda e a pessoa pagou na mesma: o dinheiro entrou e tem de voltar. O estado fica; o
    // histórico (uma só vez) e o aviso à loja dizem-no.
    if (!enc.stripe.pago_em) anotarHistorico(enc, { por: 'stripe', nota: 'O pagamento entrou depois de a encomenda ser anulada: é preciso devolvê-lo.', em });
    avisos.push('pagaDepoisDeAnulada');
  } else {
    // Já paga (ou mais adiante): uma reentrega. O aviso repete-se; o Worker não o manda duas vezes (enc.avisos).
    avisos.push('paga');
  }
  enc.stripe.pago_em = enc.stripe.pago_em || em;
  if (!enc.stripe.metodo && metodoDe(obj)) enc.stripe.metodo = metodoDe(obj);
}

/* Aplica um evento à encomenda (muda-a no sítio) e devolve os avisos que ele pede: 'paga', 'pagaDepoisDeAnulada',
   'multibanco', 'reembolsada' (no reembolso total) ou 'reembolsoFalhou'. Quem decide se cada aviso ainda vai (já foi
   mandado por um evento anterior?) é o webhook, pela marca enc.avisos. O «falhou», o «expirou» e o reembolso parcial não
   mandam avisos. Pode repetir-se com o mesmo evento (uma reentrega, ou outra escrita entretanto): o resultado é o mesmo. */
export function aplicarEvento(enc, evento, em = new Date().toISOString()) {
  const obj = (evento.data && evento.data.object) || {};
  const avisos = [];
  enc.stripe = enc.stripe || {};
  switch (evento.type) {
    case 'checkout.session.completed': {
      enc.stripe.session_id = enc.stripe.session_id || obj.id;
      // O PaymentIntent vem como id, ou já lido e expandido (o webhook lê-o para ter a referência Multibanco).
      const pi = obj.payment_intent && typeof obj.payment_intent === 'object' ? obj.payment_intent : null;
      const piId = typeof obj.payment_intent === 'string' ? obj.payment_intent : pi && pi.id;
      if (typeof piId === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || piId;
      if (obj.payment_status && obj.payment_status !== 'unpaid') {
        marcarPaga(enc, obj, em, avisos);
      } else {
        // Sem pagamento ainda (o Multibanco): fica «pendente» e guarda a referência, se a trouxe.
        if (!enc.stripe.metodo && metodoDe(obj)) enc.stripe.metodo = metodoDe(obj);
        const mb = multibancoDe(pi);
        if (mb) {
          enc.stripe.multibanco = mb;
          if (enc.estado === 'pendente') avisos.push('multibanco');
        }
      }
      break;
    }
    case 'checkout.session.async_payment_succeeded':
      if (typeof obj.payment_intent === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.payment_intent;
      marcarPaga(enc, obj, em, avisos);
      break;
    case 'checkout.session.async_payment_failed':
      if (enc.estado === 'pendente') mudarEstado(enc, 'falhou', { por: 'stripe', em });
      break;
    case 'checkout.session.expired':
      if (enc.estado === 'pendente') mudarEstado(enc, 'expirou', { por: 'stripe', em });
      break;
    case 'payment_intent.requires_action': {
      // A referência Multibanco (a entidade e a referência só vêm aqui, no next_action). Um 3-D Secure de cartão também
      // passa por este evento, sem referência: não muda nada.
      const mb = multibancoDe(obj);
      if (mb) {
        if (typeof obj.id === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.id;
        enc.stripe.multibanco = mb;
        // O «Falta pagar» só se ainda não pagou: este evento pode chegar depois do pagamento.
        if (enc.estado === 'pendente') avisos.push('multibanco');
      }
      break;
    }
    case 'charge.refunded': {
      if (typeof obj.payment_intent === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.payment_intent;
      const devolvido = Number.isFinite(obj.amount_refunded) ? obj.amount_refunded : 0;
      const total = Number.isFinite(obj.amount) ? obj.amount : enc.total;
      const antes = enc.stripe.reembolsado_cents || 0;
      enc.stripe.reembolsado_cents = Math.max(antes, devolvido);
      if (devolvido >= total) {
        if (enc.estado !== 'reembolsada') mudarEstado(enc, 'reembolsada', { por: 'stripe', em });
        // O «Reembolso feito» também numa reentrega (e com a encomenda já «reembolsada»): o avisarUmaVez não o repete,
        // e um email que falhou vai na reentrega.
        avisos.push('reembolsada');
      } else if (devolvido > antes) {
        // Um reembolso parcial é informação, não um estado: fica no histórico (uma vez por valor: uma reentrega não
        // o repete).
        anotarHistorico(enc, { por: 'stripe', nota: `Reembolso parcial: ${(devolvido / 100).toFixed(2).replace('.', ',')} €`, em });
      }
      break;
    }
    case 'refund.failed': {
      // O banco recusou-o, ou o saldo não chegou, às vezes dias depois de a Stripe o dar como feito: o cliente não
      // recebeu nada, e ela não volta a tentar. O estado fica; o histórico e o aviso à loja dizem-no, uma vez por
      // reembolso. O que se pediu no painel deixa de estar pedido: numa que não chegou a «reembolsada», o botão volta.
      if (typeof obj.payment_intent === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.payment_intent;
      const falhados = enc.stripe.reembolsos_falhados || [];
      if (!falhados.some((x) => x.id === obj.id)) {
        const valor = Number.isFinite(obj.amount) ? obj.amount : enc.total;
        enc.stripe.reembolsos_falhados = [...falhados, { id: obj.id, valor_cents: valor, em, razao: obj.failure_reason || null }];
        if (enc.stripe.reembolso && enc.stripe.reembolso.id === obj.id) enc.stripe.reembolso.estado = 'failed';
        if (enc.avisos) delete enc.avisos.reembolsoFalhou;   // cada reembolso que falha tem o seu email
        anotarHistorico(enc, { por: 'stripe', nota: `O reembolso de ${(valor / 100).toFixed(2).replace('.', ',')} € falhou, e o cliente não recebeu o dinheiro. É preciso devolvê-lo de outra forma.`, em });
      }
      avisos.push('reembolsoFalhou');
      break;
    }
    default:
      break;
  }
  return { avisos };
}

/* A encomenda a que um evento diz pertencer: a nossa metadata (a sessão e o PaymentIntent levam `encomenda`), a
   client_reference_id da sessão, ou os índices session:/pi: (a cobrança de um reembolso pode não trazer a metadata). */
export async function idDoEvento(env, obj) {
  const md = obj.metadata || {};
  let id = md.encomenda || obj.client_reference_id || null;
  if (!id && obj.object === 'checkout.session' && obj.id) id = await env.ORDERS.get(`session:${obj.id}`);
  if (!id && obj.object === 'payment_intent' && obj.id) id = await env.ORDERS.get(`pi:${obj.id}`);
  if (!id && typeof obj.payment_intent === 'string') id = await env.ORDERS.get(`pi:${obj.payment_intent}`);
  return typeof id === 'string' ? id : null;
}

/* O evento é MESMO desta encomenda? Uma sessão tem de ser a que este Worker abriu para ela (a que ficou gravada ao
   abrir); um PaymentIntent e uma cobrança, o pagamento que ela já conhece, ou, antes de o conhecer, a metadata que este
   Worker pôs. Outra sessão com o mesmo número na metadata (outra integração na mesma conta da Stripe, um pedido feito à
   mão) ignora-se. */
export function eDestaEncomenda(enc, evento) {
  const obj = (evento.data && evento.data.object) || {};
  const s = enc.stripe || {};
  const daMetadata = Boolean(obj.metadata) && obj.metadata.encomenda === enc.id;
  if (String(evento.type).startsWith('checkout.session.')) return Boolean(s.session_id) && obj.id === s.session_id;
  if (evento.type === 'payment_intent.requires_action') return s.payment_intent ? obj.id === s.payment_intent : daMetadata;
  if (evento.type === 'charge.refunded' || evento.type === 'refund.failed') return s.payment_intent ? obj.payment_intent === s.payment_intent : daMetadata;
  return false;
}

/* Fecha a página de pagamento da encomenda e diz como ficou (o painel, ao anular, e a pessoa, no «Pagar de outra forma»): 'fechada' (a Stripe confirmou) ou 'paga' (o dinheiro
   entrou). Se a Stripe deixa por saber, atira. */
export async function fecharPagamento(env, sessao) {
  try {
    await expirarSessao(env, sessao);
    return 'fechada';
  } catch (e) {
    console.error('A SESSÃO NÃO EXPIROU (vai ler-se)', sessao, e && e.status, e && e.message);
  }
  const s = await lerSessao(env, sessao);   // se também falha, o erro sobe: não se sabe
  if (s.payment_status && s.payment_status !== 'unpaid') return 'paga';
  if (s.status === 'expired') return 'fechada';
  if (s.status !== 'complete') throw new Error('a página da Stripe continua aberta');
  // Completa por pagar: o Multibanco, à espera no banco. Cancela-se a referência.
  const pi = s.payment_intent;
  const piId = typeof pi === 'string' ? pi : pi && pi.id;
  if (!piId) throw new Error('a sessão completa não traz o PaymentIntent');
  try {
    await cancelarPi(env, piId);
    return 'fechada';
  } catch (e) {
    console.error('O PAGAMENTO NÃO SE CANCELOU (vai ler-se)', piId, e && e.status, e && e.message);
  }
  const lido = await lerPi(env, piId);
  if (lido.status === 'succeeded') return 'paga';
  if (lido.status === 'canceled') return 'fechada';
  throw new Error('o pagamento na Stripe não se cancelou');
}
