/* OS EVENTOS DA STRIPE NA ENCOMENDA E NO LIVRO: o que o POST /stripe/webhook (index.js) faz depois de conferir a
 * assinatura e a marca evt:, e o que o alarme do livro (livro.js) faz quando a Stripe lhe diz o que o webhook não
 * disse. Vive à parte para o livro.js o poder importar sem um ciclo com o index.js.
 *
 * O aplicarEvento (stripe.js) decide o estado e os avisos; aqui fica o resto:
 *   · ao passar a «paga»: ANTES de gravar, lê o main uma vez (3 s de limite) e guarda com o estado a verificação
 *     { em, saltadas } — as peças que já não estavam à venda, ou não chegavam (o «Atenção» do email da loja). Sem
 *     resposta do painel, null: o «Atenção» chega quando o alarme gravar a venda. A reserva passa a vendida por gravar.
 *   · o Multibanco por pagar: a referência (lê-se o PaymentIntent), a reserva até à validade + 1 h e o «Falta pagar».
 *   · falhou ou expirou: a reserva sai, sem emails.
 *   · o dinheiro numa encomenda anulada: um email à loja, e nada se vende.
 *   · o reembolso total: o estado e o «Reembolso feito» (cliente e loja); o parcial, só o histórico.
 *   · o reembolso que falhou (refund.failed, às vezes dias depois): o histórico e um email à loja; o estado não muda.
 * Cada email vai uma vez (a marca enc.avisos); se falhar, 500, e na reentrega só vai a quem falhou. */
import { livroDe } from './objecto.js';
import { lerEncomenda, alterarEncomenda, RE_ID, TTL_ENCOMENDA } from './encomenda.js';
import { aplicarEvento, idDoEvento, eDestaEncomenda, lerPi } from './stripe.js';
import { avisar, falhou, juntarAvisos } from './email.js';
import { lerStockComLimite } from './catalogo.js';

/* Uma encomenda que ainda não se vê pede reentrega (409) só na primeira hora do evento; depois, desiste-se. */
const JANELA_DE_REENTREGA_SEGUNDOS = 3600;
/* O livro lembra-se 24 h de uma venda já gravada no main (livro.js). Um pagamento repetido só acaba o que outro deixou a
   meio enquanto o livro se lembra (com 1 h de folga): depois, o vender voltava a pôr por gravar uma venda que o main já
   tem. Uma venda a meio há mais tempo acaba-a o alarme, quando a reserva passar da hora. */
const VENDER_REPETIDO_ATE_MS = 23 * 3600000;

const resposta = (status, texto, marcar = false) => ({ status, texto, marcar });

/* As linhas juntas por peça ([{ peca, qtd }]): a mesma peça pode vir em duas linhas, com opções diferentes. */
export function juntarPorPeca(linhas) {
  const m = new Map();
  for (const { peca, qtd } of linhas) m.set(peca, (m.get(peca) || 0) + qtd);
  return [...m].map(([peca, qtd]) => ({ peca, qtd }));
}

/* As linhas de uma encomenda na forma do livro e do painel, juntas por peça. */
export const linhasDe = (enc) => juntarPorPeca((enc.linhas || []).map((l) => ({ peca: l.id, qtd: l.qtd })));

/* As peças da encomenda que já não estavam à venda (ou não chegavam) no main quando o pagamento entrou, na forma das
   saltadas do marcarVendidas: { em, saltadas: [{ peca, nome, qtd, motivo: 'fora-de-venda' | 'faltam', havia? }] }.
   O painel sem resposta: null. */
async function verificar(env, enc, em) {
  const linhas = linhasDe(enc);
  try {
    const stock = await lerStockComLimite(env, linhas.map((l) => l.peca));
    if (!stock || !stock.pecas) throw new Error('o painel respondeu sem as peças');
    const saltadas = [];
    for (const { peca, qtd } of linhas) {
      const p = stock.pecas[peca];
      const nome = ((enc.linhas || []).find((l) => l.id === peca) || {}).nome || peca;
      if (!p || p.estado !== 'a-venda') saltadas.push({ peca, nome, qtd, motivo: 'fora-de-venda' });
      else if (p.maximo < qtd) saltadas.push({ peca, nome, qtd, motivo: 'faltam', havia: p.maximo });
    }
    return { em, saltadas };
  } catch (e) {
    console.error('VERIFICAÇÃO POR FAZER', enc.id, e && e.message);
    return null;
  }
}

/* Quanto tempo uma entrega a meio (a marca a_enviar) vale: passado isto, a que a escreveu morreu e outra pode enviar. */
export const ENVIO_EM_CURSO_MS = 10 * 60000;

/* Um aviso (os emails dele) uma vez só: a marca enc.avisos[aviso], lida da encomenda de agora. Quem envia primeiro
   reclama o aviso DENTRO do alterarEncomenda (a marca a_enviar, que guarda o resultado anterior, para só se repetir o
   destinatário que falhou), e só envia se ganhou a reclamação: duas entregas ao mesmo tempo (o requires_action e o
   completed do Multibanco) não mandam o mesmo email duas vezes. O resultado grava-se mesmo quando um email falha, e
   substitui a marca. Se o envio rebentar, grava-se como falhado: a marca não bloqueia as reentregas durante 10 min.
   Sem poder ler a encomenda, envia-se sobre a `recente` (como antes), sem marca.
   → 'já' | 'enviado' | 'falhou' | 'em-curso' (outra entrega está a enviar: quem chama pede reentrega ou volta a tentar). */
export async function avisarUmaVez(env, id, aviso, recente, extras = {}) {
  let anterior = null;
  const reclamacao = await alterarEncomenda(env, id, (x) => {
    const marca = x.avisos && x.avisos[aviso];
    if (marca && marca.a_enviar && Date.now() - Date.parse(marca.a_enviar) < ENVIO_EM_CURSO_MS) return { parar: true, estado: 'em-curso' };
    if (marca && !marca.a_enviar && !falhou(marca)) return { parar: true, estado: 'já' };
    const { a_enviar, ...antes } = marca || {};
    anterior = Object.keys(antes).length ? antes : null;
    x.avisos = { ...(x.avisos || {}), [aviso]: { ...antes, a_enviar: new Date().toISOString() } };
    return { estado: 'a-enviar' };
  });
  if (reclamacao.estado === 'já' || reclamacao.estado === 'em-curso') return reclamacao.estado;
  const actual = reclamacao.enc || recente;
  const mais = { ...extras };
  if (anterior) mais.so = { cliente: anterior.cliente === 'falhou', loja: anterior.loja === 'falhou' };
  let resultado;
  try {
    resultado = juntarAvisos(anterior, await avisar(env, aviso, actual, mais));
  } catch (e) {
    console.error('o envio rebentou', aviso, id, e && e.message);
    const devido = (quem) => (!mais.so || mais.so[quem] ? 'falhou' : 'não se aplica');
    resultado = juntarAvisos(anterior, { em: new Date().toISOString(), cliente: devido('cliente'), loja: devido('loja') });
  }
  await alterarEncomenda(env, id, (x) => { x.avisos = { ...(x.avisos || {}), [aviso]: resultado }; return {}; });
  if (falhou(resultado)) {
    console.error('EMAIL NÃO ENVIADO', aviso, id, JSON.stringify(resultado));
    return 'falhou';
  }
  return 'enviado';
}

/* O livro segundo a encomenda gravada: paga → a reserva passa a vendida por gravar (na passagem; num pagamento
   repetido, só enquanto o livro se lembra da venda); a referência Multibanco → a reserva estica-se; falhou ou expirou →
   sai. Devolve false se o livro não respondeu (a Stripe reentrega). */
async function acertarLivro(env, livro, enc, { avisos, passou }) {
  try {
    const l = livro || livroDe(env);
    if (avisos.includes('paga')) {
      const pagaHa = Date.now() - Date.parse(enc.stripe.pago_em);
      if (passou || !(pagaHa >= VENDER_REPETIDO_ATE_MS)) await l.vender(enc.id, linhasDe(enc));
    } else if (avisos.includes('multibanco')) {
      const validade = enc.stripe.multibanco && enc.stripe.multibanco.validade;
      if (Number.isFinite(validade)) await l.estender(enc.id, validade * 1000);
    } else if (enc.estado === 'falhou' || enc.estado === 'expirou') {
      await l.libertar(enc.id);
    }
    return true;
  } catch (e) {
    console.error('RESERVA POR ACERTAR', enc.id, e && e.message);
    return false;
  }
}

/* Um evento da Stripe (já verificado) na encomenda, no livro e nos emails. `livro`: o livro a usar (o alarme passa-se
   a si próprio, para não se chamar pelo próprio stub); por omissão, o livroDe(env).
   → { status, texto, marcar }: `marcar` quando houve efeitos que não se querem repetir (a marca evt: do index.js). */
export async function tratarEvento(env, evento, { livro } = {}) {
  const obj = (evento.data && evento.data.object) || {};
  const id = await idDoEvento(env, obj);
  const enc = id && RE_ID.test(id) ? await lerEncomenda(env, id) : null;
  if (!enc) {
    if (id && RE_ID.test(id)) {
      // Sabe-se a encomenda, mas ainda não se vê (a Stripe entrega em segundos): pede-se reentrega em vez de deitar
      // fora um pagamento.
      const idade = Math.floor(Date.now() / 1000) - (evento.created || 0);
      if (idade < JANELA_DE_REENTREGA_SEGUNDOS) return resposta(409, 'encomenda ainda não visível');
      console.error('ENCOMENDA NÃO ENCONTRADA', id, evento.type, 'ao fim de', idade, 's');
    } else {
      console.log('evento sem encomenda nossa', evento.type, obj.id);
    }
    return resposta(200, 'sem encomenda');
  }
  // Só as sessões que este Worker abriu para ESTA encomenda (e os pagamentos delas).
  if (!eDestaEncomenda(enc, evento)) {
    console.log('evento de outra sessão ignorado', evento.type, obj.id, id);
    return resposta(200, 'ignorado');
  }

  // A sessão completa por pagar (o Multibanco): a referência só vem no PaymentIntent. Só interessa enquanto a encomenda
  // está pendente (o «Falta pagar» e a reserva). Se a Stripe não responder, o erro sobe: 500, e ela reentrega.
  let ev = evento;
  if (evento.type === 'checkout.session.completed' && obj.payment_status === 'unpaid' && typeof obj.payment_intent === 'string' && enc.estado === 'pendente') {
    ev = { ...evento, data: { ...evento.data, object: { ...obj, payment_intent: await lerPi(env, obj.payment_intent) } } };
  }

  // A passagem a «paga» prevê-se numa cópia: só então se lê o main, uma vez, antes de gravar.
  const em = new Date().toISOString();
  const ensaio = structuredClone(enc);
  aplicarEvento(ensaio, ev, em);
  const verificacao = ensaio.estado === 'paga' && enc.estado !== 'paga' ? await verificar(env, enc, em) : null;

  // O evento aplica-se à encomenda de AGORA (outra escrita pelo meio: relê-se e repete-se). A verificação grava-se com a
  // mudança de estado; num evento repetido fica a que já lá está.
  const r = await alterarEncomenda(env, id, (x) => {
    const antes = JSON.stringify(x);
    const estado = x.estado;
    const { avisos } = aplicarEvento(x, ev, em);
    const passou = x.estado === 'paga' && estado !== 'paga';
    if (passou) x.verificacao = verificacao;
    const mudou = JSON.stringify(x) !== antes;
    return mudou ? { avisos, passou, mudou } : { avisos, passou, mudou, parar: true };
  }, { em });
  if (!r.enc) return resposta(200, 'sem encomenda');

  // O índice pi: (é por ele que um reembolso chega cá).
  const pi = r.enc.stripe && r.enc.stripe.payment_intent;
  if (pi && (await env.ORDERS.get(`pi:${pi}`)) !== id) await env.ORDERS.put(`pi:${pi}`, id, { expirationTtl: TTL_ENCOMENDA });

  const livroCerto = await acertarLivro(env, livro, r.enc, r);

  let enviou = false;
  for (const aviso of r.avisos) {
    const feito = await avisarUmaVez(env, id, aviso, r.enc);
    if (feito === 'falhou') return resposta(500, 'emails por enviar');
    if (feito === 'em-curso') return resposta(503, 'aviso em curso');   // outra entrega está a enviar: a Stripe reentrega
    if (feito === 'enviado') enviou = true;
  }
  if (!livroCerto) return resposta(500, 'reserva por acertar');
  return resposta(200, 'ok', r.mudou || enviou);
}
