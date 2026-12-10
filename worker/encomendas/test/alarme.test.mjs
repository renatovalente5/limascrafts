/* O alarme do livro: as reservas que passaram da hora (a Stripe tem a última palavra, e o que ela diz passa pelo mesmo
   tratarEvento do webhook), as vendas por gravar no main (o commit pelo painel, as tentativas e o aviso ao fim de 1 hora)
   e o agendamento (o próximo alarme vem do livro inteiro; fora do alarme, uma escrita só o adianta). O relógio é o de
   faz-de-conta, e o alarme corre-se à mão (correrAlarme). */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { lerEncomenda, alterarEncomenda, mudarEstado } from '../encomenda.js';
import {
  lojaDeEnsaio, envFalso, redeFalsa, painelFalso, peca, PORTES, webhook, encomendar, pedir, pedidoValido, clienteValido,
  eventoDaSessao, piMultibanco, MB, LOJA_EMAIL, livroDeEnsaio, livroPorDentro, lerLivro, alarmeDoLivro, correrAlarme,
} from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const AGORA = Date.UTC(2026, 11, 10, 10, 0);
const MIN = 60e3;
const CLIENTE = 'ana.sousa@exemplo.pt';
const OUTRO = clienteValido({ email: 'rui.santos@exemplo.pt' });
const COPO = { id: 'copo', qtd: 1, opcao: null };

const cenario = (pecas = { prato: peca(), copo: peca({ nome: 'Copo' }) }) => {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  return envFalso({ PAINEL: painelFalso({ pecas, portes: PORTES }) });
};
const relogio = (t) => t.mock.timers.enable({ apis: ['Date'], now: AGORA });
/* As falhas esperadas escrevem no console: apanham-se (e vêem-se onde interessa). */
const silenciar = (t, metodo = 'error') => t.mock.method(console, metodo, () => {});
const mensagens = (espiao) => espiao.mock.calls.map((c) => String(c.arguments[0]));
const assuntos = (env) => env.EMAIL.enviados.map((m) => `${m.to} | ${m.subject}`);
const chamadas = (env, metodo) => env.PAINEL.chamadas.filter((c) => c.metodo === metodo);
const reservaDe = async (env, encomenda) => (await lerLivro(env)).reservas[encomenda];
/* Quantas vezes se perguntou à Stripe por esta sessão. */
const leiturasDa = (sessao) => rede.stripe.pedidos.filter((p) => p.metodo === 'GET' && p.caminho === `/checkout/sessions/${sessao}`).length;
/* O relógio anda até à hora do alarme marcado, e o alarme corre. */
async function aHoraDoAlarme(t, env) {
  const quando = await alarmeDoLivro(env);
  if (quando !== null && quando > Date.now()) t.mock.timers.tick(quando - Date.now());
  await correrAlarme(env);
}

test('webhook perdido: o alarme encontra a sessão paga na Stripe, a encomenda passa a paga, saem os emails e a peça fica vendida por gravar', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'cartao' });
  const { ate } = await reservaDe(env, x.encomenda);
  assert.equal(await alarmeDoLivro(env), ate, 'a reserva marcou o alarme para a hora dela');
  rede.stripe.completar(x.sessao, { paga: true, pi: 'pi_cartao' });   // pagou, e o webhook perdeu-se
  await aHoraDoAlarme(t, env);
  assert.equal(leiturasDa(x.sessao), 1, 'perguntou à Stripe');
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'paga');
  assert.deepEqual(enc.historico.map((h) => [h.estado, h.por]), [['pendente', 'site'], ['paga', 'stripe']]);
  assert.deepEqual(enc.verificacao, { em: new Date(ate).toISOString(), saltadas: [] });
  assert.equal(await env.ORDERS.get('pi:pi_cartao'), x.encomenda);
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Encomenda paga — ${x.encomenda}`, `${LOJA_EMAIL} | Encomenda paga ${x.encomenda} — 17,00 €`]);
  const livro = await lerLivro(env);
  assert.deepEqual(livro.reservas, {});
  assert.deepEqual(livro.vendidas[x.encomenda].linhas, [{ peca: 'prato', qtd: 1 }]);
  assert.equal(chamadas(env, 'marcarVendidas').length, 0, 'por gravar: o commit é da volta seguinte…');
  assert.equal(await alarmeDoLivro(env), Date.now(), '…que é já');
  await correrAlarme(env);
  assert.deepEqual(chamadas(env, 'marcarVendidas').map((c) => c.args[0]), [x.encomenda]);
  // o webhook verdadeiro, se ainda chegar, não repete nada
  const tarde = await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true, pi: 'pi_cartao', metodo: 'card' }));
  assert.equal(tarde.status, 200, tarde.texto);
  assert.equal(env.EMAIL.enviados.length, 2);
  assert.equal(chamadas(env, 'lerStock').length, 2, 'o do /checkout e o da verificação');
  assert.equal(chamadas(env, 'marcarVendidas').length, 1);
});

test('o webhook marcou a encomenda como paga, mas a reserva ficou: o alarme passa-a a vendida e não a liberta', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'cartao' });
  // o webhook gravou «paga» e caiu antes de chegar ao livro
  await alterarEncomenda(env, x.encomenda, (e) => { mudarEstado(e, 'paga', { por: 'stripe' }); return {}; });
  await aHoraDoAlarme(t, env);
  assert.equal(leiturasDa(x.sessao), 0, 'a encomenda já diz que foi paga: não se pergunta à Stripe');
  const livro = await lerLivro(env);
  assert.deepEqual(livro.reservas, {});
  assert.deepEqual(Object.keys(livro.vendidas), [x.encomenda]);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), { prato: { reservadas: 0, vendidas: 1, ate: null, multibanco: false } });
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'paga');
  assert.equal(env.EMAIL.enviados.length, 0, 'os emails são do webhook (a Stripe reentrega-o)');
  await correrAlarme(env);
  assert.deepEqual(chamadas(env, 'marcarVendidas').map((c) => c.args[0]), [x.encomenda]);
});

test('Multibanco: a referência caducou sem pagamento e o webhook não chegou: o alarme liberta', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'multibanco' });
  const daSessao = await alarmeDoLivro(env);
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco());
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { pi: 'pi_mb', metodo: 'multibanco' }));
  const daReferencia = MB.expires_at * 1000 + 3600e3;
  // à hora da sessão não há nada por ver (a reserva já é da referência): o alarme passa para a hora dela
  await aHoraDoAlarme(t, env);
  assert.equal(Date.now(), daSessao);
  assert.equal(leiturasDa(x.sessao), 0);
  assert.equal(await alarmeDoLivro(env), daReferencia);
  // a referência caducou sem pagamento (a Stripe já nem a mostra) e o async_payment_failed perdeu-se
  Object.assign(rede.stripe.pis.get('pi_mb'), { status: 'requires_payment_method', next_action: null });
  await aHoraDoAlarme(t, env);
  assert.equal(leiturasDa(x.sessao), 1);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'falhou');
  assert.deepEqual(enc.historico.map((h) => [h.estado, h.por]), [['pendente', 'site'], ['falhou', 'stripe']]);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(await alarmeDoLivro(env), null);
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Falta pagar — ${x.encomenda}`], 'só o «Falta pagar» de antes');
  // o dinheiro que ainda chegue passa-a a paga na mesma, e a peça fica vendida
  rede.stripe.completar(x.sessao, { paga: true, pi: 'pi_mb' });
  const tarde = await webhook(worker, env, eventoDaSessao('async_payment_succeeded', x.encomenda, x.sessao, { paga: true, pi: 'pi_mb', metodo: 'multibanco' }));
  assert.equal(tarde.status, 200, tarde.texto);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'paga');
  assert.deepEqual(Object.keys((await lerLivro(env)).vendidas), [x.encomenda]);
});

test('o alarme liberta uma reserva cuja sessão expirou, e só depois de perguntar à Stripe', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'cartao' });
  const { ate } = await reservaDe(env, x.encomenda);
  // passou a hora, e o alarme ainda não correu: a reserva continua (a hora nunca a liberta sozinha)
  t.mock.timers.tick(ate + MIN - Date.now());
  assert.equal((await livroDeEnsaio(env).estado(['prato'])).prato.reservadas, 1);
  // a página ainda está aberta (a Stripe atrasou-se a fechá-la): fica, e vê-se daqui a 15 min
  await correrAlarme(env);
  assert.equal(leiturasDa(x.sessao), 1);
  assert.equal((await reservaDe(env, x.encomenda)).ate, Date.now() + 15 * MIN);
  assert.equal(await alarmeDoLivro(env), Date.now() + 15 * MIN);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente');
  // fechou-se, e o checkout.session.expired perdeu-se: a encomenda fica «expirou», e a peça sai
  rede.stripe.sessoes.get(x.sessao).status = 'expired';
  await aHoraDoAlarme(t, env);
  assert.equal(leiturasDa(x.sessao), 2);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'expirou');
  assert.deepEqual(enc.historico.map((h) => [h.estado, h.por]), [['pendente', 'site'], ['expirou', 'stripe']]);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(await alarmeDoLivro(env), null);
  assert.equal(env.EMAIL.enviados.length, 0);
  // o webhook verdadeiro, se ainda chegar, não muda nada
  assert.equal((await webhook(worker, env, eventoDaSessao('expired', x.encomenda, x.sessao))).status, 200);
  assert.equal((await lerEncomenda(env, x.encomenda)).historico.length, 2);
});

test('a Stripe não responde: a reserva fica, e o alarme volta daqui a 15 min', async (t) => {
  relogio(t);
  const erros = silenciar(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'cartao' });
  rede.stripe.falhas.ler = () => Response.json({ error: { message: 'em baixo' } }, { status: 500 });
  await aHoraDoAlarme(t, env);
  const daqui15 = Date.now() + 15 * MIN;
  assert.equal((await reservaDe(env, x.encomenda)).ate, daqui15);
  assert.equal(await alarmeDoLivro(env), daqui15);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente');
  assert.ok(mensagens(erros).some((m) => /^A STRIPE NÃO RESPONDEU/.test(m)));
  // daqui a 15 min já responde: tinha pago
  delete rede.stripe.falhas.ler;
  rede.stripe.completar(x.sessao, { paga: true });
  await aHoraDoAlarme(t, env);
  assert.equal(Date.now(), daqui15);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'paga');
  assert.deepEqual(Object.keys((await lerLivro(env)).vendidas), [x.encomenda]);
});

test('o commit falhado tenta outra vez e continua a bloquear; ao fim de 1 hora, a loja recebe «Venda por marcar no painel: …» uma só vez', async (t) => {
  relogio(t);
  const erros = silenciar(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  env.PAINEL.falhas.marcarVendidas = true;
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  const venda = async () => (await lerLivro(env)).vendidas[x.encomenda];
  const porMarcar = () => assuntos(env).filter((a) => a.includes('Venda por marcar no painel'));
  await aHoraDoAlarme(t, env);   // a 1.ª tentativa, logo a seguir ao pagamento
  assert.equal((await venda()).tentativas, 1);
  assert.equal(await alarmeDoLivro(env), Date.now() + 10 * MIN, 'tenta outra vez daqui a 10 min');
  assert.ok(mensagens(erros).some((m) => /^COMMIT POR FAZER/.test(m)));
  // continua a bloquear: mais ninguém leva a peça
  const outra = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido({ cliente: OUTRO }) });
  assert.deepEqual([outra.status, outra.json.motivo], [409, 'vendida']);
  // de 10 em 10 min; a loja só sabe ao fim de 1 hora
  for (let n = 2; n <= 6; n++) {
    await aHoraDoAlarme(t, env);
    assert.equal((await venda()).tentativas, n);
  }
  assert.equal(Date.now() - AGORA, 50 * MIN);
  assert.deepEqual(porMarcar(), []);
  await aHoraDoAlarme(t, env);
  assert.equal(Date.now() - AGORA, 60 * MIN);
  assert.deepEqual(porMarcar(), [`${LOJA_EMAIL} | Venda por marcar no painel: Prato (${x.encomenda})`]);
  assert.equal((await venda()).avisada, true);
  for (let n = 0; n < 3; n++) await aHoraDoAlarme(t, env);
  assert.equal(porMarcar().length, 1, 'uma só vez');
  assert.equal((await venda()).tentativas, 10);
  assert.equal(chamadas(env, 'marcarVendidas').length, 10);
});

/* O commit falha `voltas` vezes (10 min cada); depois entra, e o painel devolve o prato como fora de venda. */
async function commitFalhadoEDepoisSaltado(t, voltas) {
  relogio(t);
  silenciar(t);
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  const env = envFalso({ PAINEL: painelFalso({ pecas: { prato: peca() }, portes: PORTES, saltadas: [{ peca: 'prato', nome: 'Prato', qtd: 1, motivo: 'fora-de-venda' }] }) });
  const x = await encomendar(worker, env);
  env.PAINEL.falhas.marcarVendidas = true;
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  for (let n = 0; n < voltas; n++) await aHoraDoAlarme(t, env);
  env.PAINEL.falhas.marcarVendidas = false;   // o GitHub voltou
  await aHoraDoAlarme(t, env);
  return { env, x };
}

test('depois do «Venda por marcar no painel», a peça que a Clarisa marcou à mão não dá um «Atenção» falso: a venda grava-se em silêncio', async (t) => {
  const { env, x } = await commitFalhadoEDepoisSaltado(t, 7);   // 1 h de commits falhados
  const lista = assuntos(env);
  assert.equal(lista.filter((a) => a.includes('Venda por marcar no painel')).length, 1);
  assert.deepEqual(lista.filter((a) => a.includes('Atenção')), []);
  const livro = await lerLivro(env);
  assert.deepEqual(livro.vendidas, {}, 'a venda ficou gravada');
  assert.deepEqual(Object.keys(livro.gravadas), [x.encomenda]);
  assert.equal((await lerEncomenda(env, x.encomenda)).avisos.atencao, undefined);
});

test('o mesmo commit saltado, sem o aviso «por marcar» ter ido, ainda manda o «Atenção»', async (t) => {
  const { env, x } = await commitFalhadoEDepoisSaltado(t, 2);   // menos de 1 h
  const lista = assuntos(env);
  assert.deepEqual(lista.filter((a) => a.includes('Venda por marcar no painel')), []);
  assert.deepEqual(lista.filter((a) => a.includes('Atenção')), [`${LOJA_EMAIL} | Atenção: encomenda ${x.encomenda}`]);
  assert.equal((await lerEncomenda(env, x.encomenda)).avisos.atencao.loja, 'enviado');
});

test('quando o commit entra, a peça deixa de bloquear', async (t) => {
  relogio(t);
  silenciar(t);
  const pecas = { tacas: peca({ nome: 'Taças', maximo: 3 }) };
  const env = cenario(pecas);
  const tacas = (qtd) => [{ id: 'tacas', qtd, opcao: null }];
  const x = await encomendar(worker, env, { linhas: tacas(1) });
  env.PAINEL.falhas.marcarVendidas = true;
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  await aHoraDoAlarme(t, env);   // o commit falha: a venda fica por gravar, e conta
  const tres = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido({ linhas: tacas(3), total_cents: 4300, cliente: OUTRO }) });
  assert.deepEqual([tres.status, tres.json.motivo], [409, 'vendida']);
  // o painel volta: o commit entra, e o main passa a ter 2
  env.PAINEL.falhas.marcarVendidas = false;
  const marcar = env.PAINEL.marcarVendidas;
  env.PAINEL.marcarVendidas = async (...args) => { const r = await marcar(...args); pecas.tacas.maximo = 2; return r; };
  await aHoraDoAlarme(t, env);
  assert.deepEqual(Object.keys((await lerLivro(env)).gravadas), [x.encomenda]);
  assert.deepEqual(await livroDeEnsaio(env).estado(['tacas']), {}, 'já não conta como vendida por gravar');
  assert.equal(await alarmeDoLivro(env), null);
  // quem lê o main depois do commit (passado o minuto de margem) leva as 2 que restam
  t.mock.timers.tick(MIN + 1000);
  const duas = await encomendar(worker, env, { linhas: tacas(2), total_cents: 3100, cliente: OUTRO });
  assert.equal((await reservaDe(env, duas.encomenda)).linhas[0].qtd, 2);
});

/* ---------------------------------------------------------------- além do brief: R27 e R29 */

test('a sessão completa por pagar: com o pagamento em processamento fica; com o PaymentIntent cancelado, falhou e a peça sai', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);   // MB WAY: espera que a pessoa aceite na app
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mbway' });
  rede.stripe.pis.set('pi_mbway', { id: 'pi_mbway', object: 'payment_intent', status: 'processing', amount: 1700 });
  await aHoraDoAlarme(t, env);
  assert.equal((await reservaDe(env, x.encomenda)).ate, Date.now() + 15 * MIN);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente');
  rede.stripe.pis.get('pi_mbway').status = 'canceled';
  await aHoraDoAlarme(t, env);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'falhou');
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('uma reserva sem encomenda (o /checkout caiu a meio) sai quando passa a hora, sem perguntar à Stripe', async (t) => {
  relogio(t);
  const env = cenario();
  const fantasma = 'LC-20261210-ZZZZZZ';
  await livroDeEnsaio(env).reservar({ encomenda: fantasma, linhas: [{ peca: 'prato', qtd: 1 }], noMain: { prato: 1 }, ate: AGORA + 35 * MIN, metodo: 'cartao', email: 'e1', lidoEm: AGORA });
  await aHoraDoAlarme(t, env);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(rede.stripe.pedidos.length, 0);
  assert.equal(await alarmeDoLivro(env), null);
});

test('o agendamento: reservar e estender só adiantam o alarme, o vender marca-o para já, e sem nada por fazer não há alarme', async (t) => {
  relogio(t);
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  const reservar = (encomenda, pecaDela, ate, metodo = 'cartao') =>
    livro.reservar({ encomenda, linhas: [{ peca: pecaDela, qtd: 1 }], noMain: { [pecaDela]: 1 }, ate, metodo, email: encomenda, lidoEm: AGORA });
  const [A, B, C] = ['LC-20261210-AAAAAA', 'LC-20261210-BBBBBB', 'LC-20261210-CCCCCC'];
  assert.equal(await alarmeDoLivro(env), null);
  await reservar(A, 'prato', AGORA + 35 * MIN);
  assert.equal(await alarmeDoLivro(env), AGORA + 35 * MIN);
  await reservar(B, 'copo', AGORA + 20 * MIN, 'multibanco');
  assert.equal(await alarmeDoLivro(env), AGORA + 20 * MIN, 'uma reserva que acaba antes adianta-o');
  await reservar(C, 'jarra', AGORA + 50 * MIN);
  assert.equal(await alarmeDoLivro(env), AGORA + 20 * MIN, 'uma que acaba depois não o atrasa');
  await livro.estender(B, AGORA + 7 * 24 * 60 * MIN);   // a referência de B vale 7 dias
  assert.equal(await alarmeDoLivro(env), AGORA + 20 * MIN, 'o estender não atrasa a varredura das outras');
  await livro.vender(A, [{ peca: 'prato', qtd: 1 }]);
  assert.equal(await alarmeDoLivro(env), AGORA, 'o vender marca-o para já');
  await livro.libertar(B);
  await livro.libertar(C);
  assert.equal(await alarmeDoLivro(env), AGORA, 'ainda há a venda por gravar');
  await livro.gravada(A);
  assert.equal(await alarmeDoLivro(env), null, 'sem reservas nem vendas por gravar, não há alarme');
});

test('o alarme reagenda-se sempre: a volta que falha inteira volta a ficar marcada, e uma entrada que falha fica para a volta seguinte sem parar as outras', async (t) => {
  relogio(t);
  const erros = silenciar(t);
  const env = cenario();
  const a = await encomendar(worker, env, { pagamento: 'cartao' });
  const b = await encomendar(worker, env, { linhas: [COPO], pagamento: 'cartao' });
  const { ate } = await reservaDe(env, a.encomenda);
  for (const s of [a.sessao, b.sessao]) rede.stripe.sessoes.get(s).status = 'expired';
  // o disco do livro falha na primeira escrita: a volta não faz nada, mas o alarme volta a ficar marcado
  const storage = livroPorDentro(env).ctx.storage;
  const put = storage.put;
  storage.put = async () => { storage.put = put; throw new Error('o disco do objeto falhou'); };
  await aHoraDoAlarme(t, env);
  assert.equal(await alarmeDoLivro(env), ate, 'as duas continuam por ver');
  assert.ok(mensagens(erros).some((m) => /^ALARME DO LIVRO/.test(m)));
  // a encomenda A não se lê (o objeto dela não responde): a B segue, e a A fica para daqui a 15 min
  env.ENCOMENDA.antes = (id) => { if (id === a.encomenda) throw new Error('o objeto da encomenda não respondeu'); };
  await correrAlarme(env);
  assert.equal((await lerEncomenda(env, b.encomenda)).estado, 'expirou');
  assert.deepEqual(Object.keys((await lerLivro(env)).reservas), [a.encomenda]);
  assert.equal(await alarmeDoLivro(env), Date.now() + 15 * MIN);
  assert.ok(mensagens(erros).some((m) => /^RESERVA POR VER/.test(m)));
  // na volta seguinte já se lê
  env.ENCOMENDA.antes = null;
  await aHoraDoAlarme(t, env);
  assert.equal((await lerEncomenda(env, a.encomenda)).estado, 'expirou');
  assert.equal(await alarmeDoLivro(env), null);
});

/* ---------------------------------------------------------------- R31: a sessão completa com o pagamento por fazer
   falhou; R32: o painel tem 60 s para gravar uma venda */

test('Multibanco sem referência guardada (os webhooks perderam-se): a sessão completa com o PaymentIntent em requires_payment_method falhou, e a peça sai sem emails', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'multibanco' });
  // a pessoa tirou a referência, não pagou, e a referência caducou: nenhum webhook chegou
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco('pi_mb', { status: 'requires_payment_method', next_action: null }));
  assert.ok(!(await lerEncomenda(env, x.encomenda)).stripe.multibanco, 'a encomenda não guardou a referência');
  assert.equal((await reservaDe(env, x.encomenda)).validade, null, 'nem o livro');
  await aHoraDoAlarme(t, env);
  assert.equal(leiturasDa(x.sessao), 1);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'falhou');
  assert.deepEqual(enc.historico.map((h) => [h.estado, h.por]), [['pendente', 'site'], ['falhou', 'stripe']]);
  assert.deepEqual((await lerLivro(env)).reservas, {});
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(await alarmeDoLivro(env), null);
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('a página ainda aberta com o PaymentIntent em requires_payment_method (o cartão foi recusado): a reserva fica, e vê-se daqui a 15 min', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'cartao' });
  // a pessoa ainda pode tentar outro cartão na mesma página
  rede.stripe.sessoes.get(x.sessao).payment_intent = 'pi_recusado';
  rede.stripe.pis.set('pi_recusado', { id: 'pi_recusado', object: 'payment_intent', status: 'requires_payment_method', amount: 1700, next_action: null });
  await aHoraDoAlarme(t, env);
  assert.equal(leiturasDa(x.sessao), 1);
  assert.equal((await reservaDe(env, x.encomenda)).ate, Date.now() + 15 * MIN);
  assert.equal(await alarmeDoLivro(env), Date.now() + 15 * MIN);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente');
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('Multibanco com o webhook perdido: a referência ainda válida estende a reserva até à validade dela (+1 h); caducada, e a Stripe ainda a mostrar, falhou', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco());   // a referência saiu, e o webhook perdeu-se
  await aHoraDoAlarme(t, env);
  const validade = MB.expires_at * 1000;
  const r = await reservaDe(env, x.encomenda);
  assert.deepEqual([r.referencia, r.validade, r.ate], [true, validade, validade + 3600e3]);
  assert.equal(await alarmeDoLivro(env), validade + 3600e3);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente');
  // passou a hora sem pagamento, e o PaymentIntent ainda mostra a referência (a Stripe por o mudar)
  await aHoraDoAlarme(t, env);
  assert.equal(leiturasDa(x.sessao), 2);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'falhou');
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(await alarmeDoLivro(env), null);
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('o painel que não responde ao commit: ao fim de 60 s é uma tentativa falhada e o alarme volta a ficar marcado; na volta seguinte o painel responde «repetida» e a venda grava-se', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: AGORA });
  const erros = silenciar(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  // o painel recebe o pedido (e grava a venda), mas a resposta nunca chega
  const marcar = env.PAINEL.marcarVendidas;
  let chamado = false;
  env.PAINEL.marcarVendidas = (...args) => { chamado = true; marcar(...args); return new Promise(() => {}); };
  let acabou = false;
  const volta = correrAlarme(env).then(() => { acabou = true; });
  /* Dá a vez ao alarme, sem esperar por ele às cegas (sem o limite, nunca acaba). */
  const darAVez = async (n) => { for (let i = 0; i < n && !acabou; i++) await new Promise((r) => setImmediate(r)); };
  for (let i = 0; i < 1000 && !chamado; i++) await new Promise((r) => setImmediate(r));
  assert.ok(chamado, 'o alarme pediu o commit');
  t.mock.timers.tick(60e3 - 1);
  await darAVez(50);
  assert.equal(acabou, false, 'até aos 60 s espera pelo painel');
  t.mock.timers.tick(1);
  await darAVez(1000);
  assert.equal(acabou, true, 'aos 60 s desiste');
  await volta;
  const livro = await lerLivro(env);
  assert.equal(livro.vendidas[x.encomenda].tentativas, 1, 'conta como uma tentativa falhada');
  assert.deepEqual(livro.gravadas, {}, 'a venda continua por gravar');
  assert.equal(await alarmeDoLivro(env), Date.now() + 10 * MIN, 'tenta outra vez daqui a 10 min');
  assert.ok(mensagens(erros).some((m) => /^COMMIT POR FAZER/.test(m)));
  // a volta seguinte repete o pedido: o painel já o tinha gravado e responde «repetida»
  const respostas = [];
  env.PAINEL.marcarVendidas = async (...args) => { const r = await marcar(...args); respostas.push(r); return r; };
  await aHoraDoAlarme(t, env);
  assert.deepEqual(respostas.map((r) => r.repetida), [true]);
  assert.deepEqual(Object.keys((await lerLivro(env)).gravadas), [x.encomenda]);
  assert.equal(await alarmeDoLivro(env), null);
  assert.equal(chamadas(env, 'marcarVendidas').length, 2);
  assert.equal(env.EMAIL.enviados.length, 2, 'só os dois «Encomenda paga»: nem «Atenção» nem «Não consegui marcar»');
});

test('o painel que responde a tempo: o temporizador dos 60 s apaga-se logo', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  const [armar, apagar] = [globalThis.setTimeout, globalThis.clearTimeout];
  const dos60 = [];
  const apagados = new Set();
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...resto) => { const h = armar(fn, ms, ...resto); if (ms === 60e3) dos60.push(h); return h; });
  t.mock.method(globalThis, 'clearTimeout', (h) => { apagados.add(h); return apagar(h); });
  await correrAlarme(env);
  assert.deepEqual(Object.keys((await lerLivro(env)).gravadas), [x.encomenda]);
  assert.equal(dos60.length, 1, 'o commit armou o limite');
  assert.ok(apagados.has(dos60[0]), 'e apagou-o quando o painel respondeu');
});
