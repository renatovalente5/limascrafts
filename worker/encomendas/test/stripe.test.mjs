/* A Stripe: a codificação que ela exige, a assinatura dos webhooks, a sessão (um só meio, a língua, o prazo, o que
   vai e o que não vai), a leitura e o fecho de sessões e pagamentos, e os eventos aplicados à encomenda. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DURACAO_SESSAO_SEGUNDOS, MARGEM_SESSAO_SEGUNDOS, formEncode, stripeFetch, assinar, verificarAssinatura, criarSessao,
  expirarSessao, lerSessao, lerPi, cancelarPi, EVENTOS, multibancoDe, aplicarEvento, idDoEvento, eDestaEncomenda,
} from '../stripe.js';
import { envFalso, redeFalsa, MB, SEGREDO_WEBHOOK, eventoDaSessao, eventoMultibanco, eventoReembolso, eventoReembolsoFalhado } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const EM = '2026-12-10T10:00:00.000Z';
const ID = 'LC-20261210-AAAAAA';
const CHAVE = 'k'.repeat(20);

/* Uma encomenda na forma da Tarefa 6, com dados obviamente falsos. */
const encomenda = (sobre = {}) => ({
  v: 1, id: ID, chave: CHAVE, estado: 'pendente', lingua: 'pt', entrega: 'envio', zona: 'pt', pais: 'PT', pagamento: 'mbway',
  cliente: { nome: 'Nome Falso', email: 'cliente@exemplo.pt', telefone: '900000000', morada: 'Rua Falsa, 1', cp: '0000-000', localidade: 'Lugar', pais: 'PT', nif: '999999990' },
  notas: 'notas secretas',
  linhas: [{ id: 'prato', nome: 'Prato', qtd: 2, preco: 1250, peso: 300, opcao: null }],
  subtotal: 2500, portes: 500, total: 3000, criada: EM,
  historico: [{ em: EM, estado: 'pendente', por: 'site' }], avisos: {}, stripe: {}, verificacao: null,
  ...sobre,
});

/* ---------------------------------------------------------------- a codificação */

test('formEncode: a Stripe não aceita JSON, tem de sair aninhado', () => {
  assert.equal(formEncode({ mode: 'payment' }), 'mode=payment');
  assert.equal(formEncode({ a: { b: { c: 1 } } }), 'a%5Bb%5D%5Bc%5D=1');
  assert.equal(formEncode({ line_items: [{ quantity: 2, price_data: { currency: 'eur' } }] }),
    'line_items%5B0%5D%5Bquantity%5D=2&line_items%5B0%5D%5Bprice_data%5D%5Bcurrency%5D=eur');
  assert.equal(formEncode({ a: 1, b: null, c: undefined, d: '' }), 'a=1');
  assert.ok(formEncode({ n: 'Prato «azul» & mais' }).includes('%C2%AB'));
});

/* ---------------------------------------------------------------- a assinatura */

const AGORA = 1_800_000_000;
const CORPO = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_1' } } });

test('verificarAssinatura: HMAC sobre o corpo cru, 300 s de tolerância, várias v1', async () => {
  const mac = await assinar(CORPO, AGORA, SEGREDO_WEBHOOK);
  assert.match(mac, /^[0-9a-f]{64}$/);
  assert.equal((await verificarAssinatura(CORPO, `t=${AGORA},v1=${mac}`, SEGREDO_WEBHOOK, AGORA)).id, 'evt_1');
  // a rotação do segredo: a Stripe manda duas v1, e basta uma bater
  const outra = await assinar(CORPO, AGORA, 'whsec_antigo');
  assert.equal((await verificarAssinatura(CORPO, `t=${AGORA},v1=${outra},v1=${mac}`, SEGREDO_WEBHOOK, AGORA)).id, 'evt_1');
  // a tolerância: 300 s passam, 301 não (para os dois lados)
  await verificarAssinatura(CORPO, `t=${AGORA},v1=${mac}`, SEGREDO_WEBHOOK, AGORA + 300);
  await verificarAssinatura(CORPO, `t=${AGORA},v1=${mac}`, SEGREDO_WEBHOOK, AGORA - 300);
  await assert.rejects(verificarAssinatura(CORPO, `t=${AGORA},v1=${mac}`, SEGREDO_WEBHOOK, AGORA + 301), /tolerância/);
  await assert.rejects(verificarAssinatura(CORPO, `t=${AGORA},v1=${mac}`, SEGREDO_WEBHOOK, AGORA - 301), /tolerância/);
  // o corpo tem de ser o cru: um byte a mais, ou outro segredo, ou o t trocado, recusam
  await assert.rejects(verificarAssinatura(`${CORPO} `, `t=${AGORA},v1=${mac}`, SEGREDO_WEBHOOK, AGORA), /inválida/);
  await assert.rejects(verificarAssinatura(CORPO, `t=${AGORA},v1=${mac}`, 'whsec_outro', AGORA), /inválida/);
  await assert.rejects(verificarAssinatura(CORPO, `t=${AGORA + 1},v1=${mac}`, SEGREDO_WEBHOOK, AGORA), /inválida/);
  await assert.rejects(verificarAssinatura(CORPO, `t=${AGORA},v1=${mac.slice(0, 63)}`, SEGREDO_WEBHOOK, AGORA), /inválida/);
  // sem cabeçalho, sem t ou sem v1
  await assert.rejects(verificarAssinatura(CORPO, null, SEGREDO_WEBHOOK, AGORA), /ausente/);
  await assert.rejects(verificarAssinatura(CORPO, `v1=${mac}`, SEGREDO_WEBHOOK, AGORA), /malformada/);
  await assert.rejects(verificarAssinatura(CORPO, `t=${AGORA}`, SEGREDO_WEBHOOK, AGORA), /malformada/);
});

/* ---------------------------------------------------------------- a sessão */

const parametros = (rede) => rede.stripe.pedidos.find((p) => p.caminho === '/checkout/sessions').params;

test('a sessão: um só meio, a língua, 30 minutos, o número da encomenda e o email', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const criada = Math.floor(Date.parse(EM) / 1000);
  const r = await criarSessao(env, encomenda());
  assert.match(r.id, /^cs_test_/);
  assert.ok(r.url.startsWith('https://checkout.stripe.com/'));
  assert.equal(DURACAO_SESSAO_SEGUNDOS, 1800);
  assert.equal(MARGEM_SESSAO_SEGUNDOS, 60);
  assert.ok(r.expires_at >= criada + 1800 && r.expires_at <= criada + 1800 + 60, 'a Stripe recusa menos de 30 minutos pelo relógio dela');
  const p = parametros(rede);
  assert.equal(Number(p.get('expires_at')), r.expires_at);
  assert.equal(p.get('mode'), 'payment');
  assert.equal(p.get('payment_method_types[0]'), 'mb_way');
  assert.equal(p.getAll('payment_method_types[1]').length, 0);
  assert.equal(p.get('locale'), 'pt');
  assert.equal(p.get('customer_email'), 'cliente@exemplo.pt');
  assert.equal(p.get('client_reference_id'), ID);
  assert.equal(p.get('metadata[encomenda]'), ID);
  assert.equal(p.get('payment_intent_data[metadata][encomenda]'), ID);
  assert.equal(p.get('success_url'), `https://limascrafts.pt/encomenda/?e=${ID}&c=${CHAVE}&s={CHECKOUT_SESSION_ID}`);
  assert.equal(p.get('cancel_url'), `https://limascrafts.pt/encomenda/?cancelado=${ID}&c=${CHAVE}`);
  const pedido = rede.stripe.pedidos[0];
  assert.equal(pedido.idem, `chk_${ID}`);
  assert.equal(pedido.metodo, 'POST');
  const cab = rede.chamadas[0].init.headers;
  assert.equal(cab['Stripe-Version'], env.STRIPE_API_VERSION);
  assert.equal(cab.Authorization, 'Bearer sk_test_x');
});

test('repetir o criarSessao da mesma encomenda manda o mesmo pedido: a mesma chave e o mesmo expires_at', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const enc = encomenda();
  const relogio = Date.now;
  try {
    await criarSessao(env, enc);
    const t0 = relogio();
    Date.now = () => t0 + 7000;
    await criarSessao(env, enc);
  } finally { Date.now = relogio; }
  const [a, b] = rede.stripe.pedidos;
  assert.equal(a.idem, `chk_${ID}`);
  assert.equal(b.idem, a.idem);
  assert.equal(b.params.toString(), a.params.toString(), 'a Stripe recusa a mesma chave com outro corpo');
});

test('o meio de pagamento segue a encomenda: cartão, MB WAY e Multibanco', async () => {
  rede = redeFalsa();
  const env = envFalso();
  for (const [pagamento, tipo] of [['cartao', 'card'], ['mbway', 'mb_way'], ['multibanco', 'multibanco']]) {
    await criarSessao(env, encomenda({ pagamento }));
    assert.equal(rede.stripe.pedidos.at(-1).params.get('payment_method_types[0]'), tipo);
  }
  await assert.rejects(criarSessao(env, encomenda({ pagamento: 'paypal' })), /meio de pagamento desconhecido/);
});

test('cada peça é uma linha com o nome na língua da encomenda; os portes vão à parte e só quando passam de 0', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const enc = encomenda({
    linhas: [
      { id: 'prato', nome: 'Prato', qtd: 2, preco: 1250, peso: 300, opcao: 'Azul' },
      { id: 'tigela', nome: 'Tigela', qtd: 1, preco: 800, peso: 200, opcao: null },
    ],
    subtotal: 3300, portes: 500, total: 3800,
  });
  await criarSessao(env, enc);
  const p = parametros(rede);
  assert.equal(p.get('line_items[0][price_data][currency]'), 'eur');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '1250');
  assert.equal(p.get('line_items[0][price_data][product_data][name]'), 'Prato');
  assert.equal(p.get('line_items[0][price_data][product_data][description]'), 'Azul');
  assert.equal(p.get('line_items[0][quantity]'), '2');
  assert.equal(p.get('line_items[1][price_data][unit_amount]'), '800');
  assert.equal(p.get('line_items[1][price_data][product_data][name]'), 'Tigela');
  assert.equal(p.get('line_items[1][quantity]'), '1');
  assert.equal(p.has('line_items[1][price_data][product_data][description]'), false, 'sem opção, sem descrição');
  assert.equal(p.get('line_items[2][price_data][product_data][name]'), 'Portes: Portugal continental');
  assert.equal(p.get('line_items[2][price_data][unit_amount]'), '500');
  assert.equal(p.get('line_items[2][quantity]'), '1');
  assert.equal(p.has('line_items[3][quantity]'), false);

  await criarSessao(env, encomenda({ portes: 0, total: 2500 }));
  const sem = rede.stripe.pedidos.at(-1).params;
  assert.equal(sem.has('line_items[1][quantity]'), false, 'portes a 0 não são uma linha');
});

test('para a Stripe só vai o que o §2 pede: nunca o telefone, a morada, o NIF nem as notas', async () => {
  rede = redeFalsa();
  await criarSessao(envFalso(), encomenda());
  const corpo = decodeURIComponent(parametros(rede).toString().replace(/\+/g, ' '));
  for (const segredo of ['900000000', 'Rua Falsa', '0000-000', '999999990', 'notas secretas', 'Nome Falso']) {
    assert.ok(!corpo.includes(segredo), `não podia ir ${segredo}`);
  }
  assert.ok(corpo.includes('cliente@exemplo.pt'));
});

test('em inglês: locale en-GB, «Shipping: Mainland Portugal» e as páginas /en/order-status/', async () => {
  rede = redeFalsa();
  await criarSessao(envFalso(), encomenda({ lingua: 'en', linhas: [{ id: 'prato', nome: 'Plate', qtd: 1, preco: 1250, peso: 300, opcao: null }] }));
  const p = parametros(rede);
  assert.equal(p.get('locale'), 'en-GB');
  assert.equal(p.get('line_items[0][price_data][product_data][name]'), 'Plate');
  assert.equal(p.get('line_items[1][price_data][product_data][name]'), 'Shipping: Mainland Portugal');
  assert.equal(p.get('success_url'), `https://limascrafts.pt/en/order-status/?e=${ID}&c=${CHAVE}&s={CHECKOUT_SESSION_ID}`);
  assert.equal(p.get('cancel_url'), `https://limascrafts.pt/en/order-status/?cancelado=${ID}&c=${CHAVE}`);
});

test('stripeFetch: um erro da Stripe sobe com a mensagem, o estado e o código; o espaço colado à chave sai', async () => {
  rede = redeFalsa();
  rede.stripe.falhas.sessao = () => Response.json({ error: { message: 'chave inválida', code: 'api_key_expired' } }, { status: 401 });
  await assert.rejects(criarSessao(envFalso({ STRIPE_SECRET_KEY: '  sk_test_x \n' }), encomenda()), (e) => e.message === 'chave inválida' && e.status === 401 && e.codigo === 'api_key_expired');
  assert.equal(rede.chamadas[0].init.headers.Authorization, 'Bearer sk_test_x');
  await assert.rejects(stripeFetch(envFalso(), '/nao-existe', { method: 'GET' }), (e) => e.status === 404);
});

/* ---------------------------------------------------------------- ler e fechar */

test('expirarSessao, lerSessao, lerPi e cancelarPi falam com a Stripe como o alarme precisa', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const { id } = await criarSessao(env, encomenda());
  rede.stripe.completar(id, { paga: false, pi: 'pi_abc' });
  rede.stripe.pis.set('pi_abc', { id: 'pi_abc', status: 'requires_action', next_action: { type: 'multibanco_display_details', multibanco_display_details: MB } });

  const s = await lerSessao(env, id);
  assert.equal(s.status, 'complete');
  assert.equal(s.payment_intent.id, 'pi_abc', 'a sessão vem com o PaymentIntent expandido');
  assert.equal(multibancoDe(s.payment_intent).referencia, '123 456 789');
  assert.equal((await lerPi(env, 'pi_abc')).status, 'requires_action');
  assert.equal((await cancelarPi(env, 'pi_abc')).status, 'canceled');
  assert.deepEqual(rede.stripe.canceladas, ['pi_abc']);

  const outra = await criarSessao(env, encomenda());
  assert.equal((await expirarSessao(env, outra.id)).status, 'expired');
  await assert.rejects(expirarSessao(env, outra.id), /open/);
});

/* ---------------------------------------------------------------- a referência Multibanco */

test('multibancoDe: a entidade, a referência, o valor e a validade do next_action', () => {
  const pi = { id: 'pi_1', amount: 3000, next_action: { type: 'multibanco_display_details', multibanco_display_details: MB } };
  assert.deepEqual(multibancoDe(pi), { entidade: '12345', referencia: '123 456 789', valor: 3000, validade: 1800600000, url: MB.hosted_voucher_url });
  // o que falta fica null; sem entidade ou referência não há referência
  const incompleto = { amount: 12.5, next_action: { multibanco_display_details: { entity: '12345', reference: '987' } } };
  assert.deepEqual(multibancoDe(incompleto), { entidade: '12345', referencia: '987', valor: null, validade: null, url: null });
  assert.equal(multibancoDe({ next_action: { multibanco_display_details: { entity: '12345' } } }), null);
  assert.equal(multibancoDe({ next_action: { type: 'redirect_to_url' } }), null);
  assert.equal(multibancoDe({}), null);
  assert.equal(multibancoDe(null), null);
});

/* ---------------------------------------------------------------- os eventos */

test('EVENTOS: os 7 da Chama & Calma', () => {
  assert.deepEqual([...EVENTOS], [
    'checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed',
    'checkout.session.expired', 'payment_intent.requires_action', 'charge.refunded', 'refund.failed',
  ]);
});

const estados = (enc) => enc.historico.map((h) => h.estado);

test('aplicarEvento: o completed pago dá paga, com o aviso, a sessão, o PaymentIntent e o meio', () => {
  const enc = encomenda();
  const { avisos } = aplicarEvento(enc, eventoDaSessao('completed', ID, 'cs_1', { paga: true, pi: 'pi_1' }), EM);
  assert.equal(enc.estado, 'paga');
  assert.deepEqual(avisos, ['paga']);
  assert.equal(enc.stripe.session_id, 'cs_1');
  assert.equal(enc.stripe.payment_intent, 'pi_1');
  assert.equal(enc.stripe.metodo, 'mb_way');
  assert.equal(enc.stripe.pago_em, EM);
  assert.deepEqual(estados(enc), ['pendente', 'paga']);
});

test('aplicarEvento: o completed por pagar (Multibanco) guarda a referência e fica pendente', () => {
  const enc = encomenda({ pagamento: 'multibanco' });
  const pi = { id: 'pi_1', object: 'payment_intent', amount: 3000, next_action: { type: 'multibanco_display_details', multibanco_display_details: MB } };
  const { avisos } = aplicarEvento(enc, eventoDaSessao('completed', ID, 'cs_1', { paga: false, pi, metodo: 'multibanco' }), EM);
  assert.equal(enc.estado, 'pendente');
  assert.deepEqual(avisos, ['multibanco']);
  assert.deepEqual(enc.stripe.multibanco, { entidade: '12345', referencia: '123 456 789', valor: 3000, validade: 1800600000, url: MB.hosted_voucher_url });
  assert.equal(enc.stripe.session_id, 'cs_1');
  assert.equal(enc.stripe.payment_intent, 'pi_1');
  assert.deepEqual(estados(enc), ['pendente']);
});

test('aplicarEvento: o completed por pagar com o PaymentIntent só como texto guarda os ids e nada mais', () => {
  const enc = encomenda({ pagamento: 'multibanco' });
  const { avisos } = aplicarEvento(enc, eventoDaSessao('completed', ID, 'cs_1', { paga: false, pi: 'pi_1', metodo: 'multibanco' }), EM);
  assert.equal(enc.estado, 'pendente');
  assert.deepEqual(avisos, []);
  assert.equal(enc.stripe.multibanco, undefined);
  assert.equal(enc.stripe.session_id, 'cs_1');
  assert.equal(enc.stripe.payment_intent, 'pi_1');
});

test('aplicarEvento: o requires_action guarda a referência (o aviso só se pendente); o 3-D Secure não muda nada', () => {
  const enc = encomenda({ pagamento: 'multibanco' });
  const r = aplicarEvento(enc, eventoMultibanco(ID), EM);
  assert.deepEqual(r.avisos, ['multibanco']);
  assert.equal(enc.stripe.multibanco.entidade, '12345');
  assert.equal(enc.stripe.payment_intent, 'pi_1');
  // chegou depois do pagamento: guarda, mas já não avisa que falta pagar
  const paga = encomenda({ estado: 'paga' });
  assert.deepEqual(aplicarEvento(paga, eventoMultibanco(ID), EM).avisos, []);
  assert.equal(paga.stripe.multibanco.referencia, '123 456 789');
  assert.equal(paga.estado, 'paga');
  // um cartão com 3-D Secure: sem referência
  const cartao = encomenda({ pagamento: 'cartao' });
  const tds = { id: 'evt_3ds', type: 'payment_intent.requires_action', data: { object: { id: 'pi_9', object: 'payment_intent', metadata: { encomenda: ID }, next_action: { type: 'use_stripe_sdk' } } } };
  assert.deepEqual(aplicarEvento(cartao, tds, EM), { avisos: [] });
  assert.deepEqual(cartao.stripe, {});
  assert.deepEqual(estados(cartao), ['pendente']);
});

test('aplicarEvento: o async_payment_succeeded dá paga, também depois de falhou ou expirou', () => {
  for (const antes of ['pendente', 'falhou', 'expirou']) {
    const enc = encomenda({ estado: antes });
    const { avisos } = aplicarEvento(enc, eventoDaSessao('async_payment_succeeded', ID, 'cs_1', { paga: true, pi: 'pi_1', metodo: 'multibanco' }), EM);
    assert.equal(enc.estado, 'paga', antes);
    assert.deepEqual(avisos, ['paga']);
    assert.equal(enc.stripe.payment_intent, 'pi_1');
  }
});

test('aplicarEvento: o async_payment_failed dá falhou e o expired dá expirou, sem avisos', () => {
  const falhada = encomenda();
  assert.deepEqual(aplicarEvento(falhada, eventoDaSessao('async_payment_failed', ID, 'cs_1'), EM), { avisos: [] });
  assert.equal(falhada.estado, 'falhou');
  const expirada = encomenda();
  assert.deepEqual(aplicarEvento(expirada, eventoDaSessao('expired', ID, 'cs_1'), EM), { avisos: [] });
  assert.equal(expirada.estado, 'expirou');
  assert.deepEqual(estados(expirada), ['pendente', 'expirou']);
});

test('aplicarEvento: nunca rebaixa um estado — um evento atrasado não desfaz um facto posterior', () => {
  for (const estado of ['paga', 'pronta', 'enviada', 'entregue', 'anulada', 'reembolsada', 'falhou', 'expirou']) {
    for (const tipo of ['async_payment_failed', 'expired']) {
      const enc = encomenda({ estado });
      aplicarEvento(enc, eventoDaSessao(tipo, ID, 'cs_1'), EM);
      assert.equal(enc.estado, estado, `${tipo} sobre ${estado}`);
      assert.deepEqual(estados(enc), ['pendente'], `${tipo} sobre ${estado} não escreve no histórico`);
    }
    const por_pagar = encomenda({ estado });
    aplicarEvento(por_pagar, eventoDaSessao('completed', ID, 'cs_1', { paga: false, pi: 'pi_1' }), EM);
    assert.equal(por_pagar.estado, estado, `completed por pagar sobre ${estado}`);
  }
  // o dinheiro chega a uma encomenda já enviada: continua enviada
  for (const estado of ['pronta', 'enviada', 'entregue', 'reembolsada']) {
    const enc = encomenda({ estado });
    aplicarEvento(enc, eventoDaSessao('async_payment_succeeded', ID, 'cs_1', { paga: true }), EM);
    assert.equal(enc.estado, estado, `pago sobre ${estado}`);
    assert.deepEqual(estados(enc), ['pendente']);
  }
});

test('aplicarEvento: o pagamento que chega a uma encomenda anulada deixa o estado, anota-o uma vez e avisa à parte', () => {
  const enc = encomenda({ estado: 'anulada' });
  const ev = eventoDaSessao('completed', ID, 'cs_1', { paga: true, pi: 'pi_1' });
  assert.deepEqual(aplicarEvento(enc, ev, EM).avisos, ['pagaDepoisDeAnulada']);
  assert.equal(enc.estado, 'anulada');
  assert.equal(enc.historico.length, 2);
  assert.equal(enc.historico[1].estado, 'anulada');
  assert.match(enc.historico[1].nota, /devolv/);
  // a reentrega: o mesmo aviso (o Worker dedupa por enc.avisos), sem repetir a nota
  assert.deepEqual(aplicarEvento(enc, ev, EM).avisos, ['pagaDepoisDeAnulada']);
  assert.equal(enc.historico.length, 2);
});

test('aplicarEvento: uma reentrega do mesmo pagamento não repete o histórico', () => {
  const enc = encomenda();
  const ev = eventoDaSessao('completed', ID, 'cs_1', { paga: true, pi: 'pi_1' });
  aplicarEvento(enc, ev, EM);
  const r = aplicarEvento(enc, ev, '2026-12-10T11:00:00.000Z');
  assert.deepEqual(estados(enc), ['pendente', 'paga']);
  assert.equal(enc.stripe.pago_em, EM);
  assert.deepEqual(r.avisos, ['paga'], 'o aviso repete-se: quem decide se ainda vai é o Worker, pelo enc.avisos');
});

test('aplicarEvento: o charge.refunded total dá reembolsada e o aviso «reembolsada» (também numa reentrega); o parcial é uma nota, sem aviso, uma vez por valor', () => {
  const total = encomenda({ estado: 'enviada', stripe: { payment_intent: 'pi_1' } });
  assert.deepEqual(aplicarEvento(total, eventoReembolso(ID, { devolvido: 3000, total: 3000 }), EM), { avisos: ['reembolsada'] });
  assert.equal(total.estado, 'reembolsada');
  assert.equal(total.stripe.reembolsado_cents, 3000);
  assert.deepEqual(aplicarEvento(total, eventoReembolso(ID, { devolvido: 3000, total: 3000 }), EM), { avisos: ['reembolsada'] }, 'a reentrega repete o aviso: o avisarUmaVez é que o trava');
  assert.deepEqual(estados(total), ['pendente', 'reembolsada'], 'a reentrega não repete o estado');

  const parcial = encomenda({ estado: 'paga', stripe: { payment_intent: 'pi_1' } });
  assert.deepEqual(aplicarEvento(parcial, eventoReembolso(ID, { devolvido: 500, total: 3000 }), EM), { avisos: [] });
  assert.equal(parcial.estado, 'paga');
  assert.equal(parcial.stripe.reembolsado_cents, 500);
  assert.equal(parcial.historico.length, 2);
  assert.match(parcial.historico[1].nota, /Reembolso parcial: 5,00 €/);
  aplicarEvento(parcial, eventoReembolso(ID, { devolvido: 500, total: 3000 }), EM);
  assert.equal(parcial.historico.length, 2, 'o mesmo valor não se anota duas vezes');
  aplicarEvento(parcial, eventoReembolso(ID, { devolvido: 1250, total: 3000 }), EM);
  assert.equal(parcial.historico.length, 3);
  assert.match(parcial.historico[2].nota, /12,50 €/);
  assert.equal(parcial.stripe.reembolsado_cents, 1250);
  // um evento atrasado com menos nunca baixa o que já se sabe
  aplicarEvento(parcial, eventoReembolso(ID, { devolvido: 500, total: 3000 }), EM);
  assert.equal(parcial.stripe.reembolsado_cents, 1250);
  assert.equal(parcial.historico.length, 3);
  // sem o total na cobrança, vale o da encomenda
  const sem = encomenda({ estado: 'paga', stripe: { payment_intent: 'pi_1' } });
  aplicarEvento(sem, eventoReembolso(ID, { devolvido: 3000, total: undefined }), EM);
  assert.equal(sem.estado, 'reembolsada');
});

test('aplicarEvento: o refund.failed fica guardado e no histórico, uma vez por reembolso; o estado não muda, e o aviso repete-se', () => {
  const enc = encomenda({ estado: 'reembolsada', stripe: { payment_intent: 'pi_1', reembolsado_cents: 3000, reembolso: { id: 're_1', estado: 'pending' } }, avisos: { reembolsada: { cliente: 'enviado' } } });
  const falhou = eventoReembolsoFalhado(ID, { re: 're_1', valor: 3000, razao: 'insufficient_funds' });
  assert.deepEqual(aplicarEvento(enc, falhou, EM), { avisos: ['reembolsoFalhou'] });
  assert.equal(enc.estado, 'reembolsada');
  assert.deepEqual(enc.stripe.reembolsos_falhados, [{ id: 're_1', valor_cents: 3000, em: EM, razao: 'insufficient_funds' }]);
  assert.equal(enc.stripe.reembolso.estado, 'failed', 'o que se pediu no painel deixa de estar pedido');
  assert.deepEqual(enc.historico.at(-1), { em: EM, estado: 'reembolsada', por: 'stripe', nota: 'O reembolso de 30,00 € falhou, e o cliente não recebeu o dinheiro. É preciso devolvê-lo de outra forma.' });
  const linhas = enc.historico.length;
  enc.avisos.reembolsoFalhou = { loja: 'enviado' };
  assert.deepEqual(aplicarEvento(enc, falhou, EM), { avisos: ['reembolsoFalhou'] }, 'a reentrega repete o aviso: o avisarUmaVez é que o trava');
  assert.deepEqual([enc.historico.length, enc.stripe.reembolsos_falhados.length, enc.avisos.reembolsoFalhou.loja], [linhas, 1, 'enviado']);
  // outro reembolso que falha é outro aviso; sem valor, vale o total; um que se fez no Dashboard não mexe no do painel
  aplicarEvento(enc, eventoReembolsoFalhado(ID, { re: 're_2', valor: null, razao: null }), EM);
  assert.deepEqual(enc.stripe.reembolsos_falhados[1], { id: 're_2', valor_cents: 3000, em: EM, razao: null });
  assert.deepEqual([enc.historico.length, enc.avisos.reembolsoFalhou, enc.stripe.reembolso.id], [linhas + 1, undefined, 're_1']);
});

/* ---------------------------------------------------------------- de quem é o evento */

test('idDoEvento: a metadata, a client_reference_id ou os índices session: e pi:', async () => {
  const env = envFalso();
  await env.ORDERS.put('session:cs_1', ID);
  await env.ORDERS.put('pi:pi_1', ID);
  assert.equal(await idDoEvento(env, { metadata: { encomenda: ID } }), ID);
  assert.equal(await idDoEvento(env, { client_reference_id: ID }), ID);
  assert.equal(await idDoEvento(env, { object: 'checkout.session', id: 'cs_1' }), ID);
  assert.equal(await idDoEvento(env, { object: 'payment_intent', id: 'pi_1' }), ID);
  assert.equal(await idDoEvento(env, { object: 'charge', id: 'ch_1', payment_intent: 'pi_1' }), ID);
  assert.equal(await idDoEvento(env, { object: 'charge', id: 'ch_2', payment_intent: 'pi_desconhecido' }), null);
  assert.equal(await idDoEvento(env, {}), null);
});

test('eDestaEncomenda: só a sessão que este Worker abriu, e o pagamento que ela já conhece', () => {
  const enc = encomenda({ stripe: { session_id: 'cs_1', payment_intent: 'pi_1' } });
  assert.equal(eDestaEncomenda(enc, eventoDaSessao('completed', ID, 'cs_1')), true);
  assert.equal(eDestaEncomenda(enc, eventoDaSessao('completed', ID, 'cs_outra')), false, 'outra sessão com o mesmo número na metadata');
  assert.equal(eDestaEncomenda(encomenda(), eventoDaSessao('completed', ID, 'cs_1')), false, 'sem sessão gravada, nenhuma serve');
  assert.equal(eDestaEncomenda(enc, eventoMultibanco(ID, { pi: 'pi_1' })), true);
  assert.equal(eDestaEncomenda(enc, eventoMultibanco(ID, { pi: 'pi_2' })), false);
  assert.equal(eDestaEncomenda(enc, eventoReembolso(ID, { pi: 'pi_1', devolvido: 1, total: 2 })), true);
  assert.equal(eDestaEncomenda(enc, eventoReembolso(ID, { pi: 'pi_2', devolvido: 1, total: 2 })), false);
  assert.equal(eDestaEncomenda(enc, eventoReembolsoFalhado(ID, { pi: 'pi_1', metadata: {} })), true);
  assert.equal(eDestaEncomenda(enc, eventoReembolsoFalhado(ID, { pi: 'pi_2' })), false);
  // ainda sem PaymentIntent conhecido: vale a metadata que este Worker pôs, com o id desta encomenda
  const nova = encomenda({ stripe: { session_id: 'cs_1' } });
  assert.equal(eDestaEncomenda(nova, eventoMultibanco(ID)), true);
  assert.equal(eDestaEncomenda(nova, eventoMultibanco('LC-20261210-BBBBBB')), false);
  assert.equal(eDestaEncomenda(nova, eventoReembolso(ID, { devolvido: 1, total: 2 })), true);
  assert.equal(eDestaEncomenda(nova, eventoReembolso(ID, { devolvido: 1, total: 2, metadata: {} })), false);
  assert.equal(eDestaEncomenda(enc, { type: 'customer.created', data: { object: {} } }), false);
});
