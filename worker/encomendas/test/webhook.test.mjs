/* O POST /stripe/webhook de ponta a ponta: o cartão pago, o Multibanco (a referência e o pagamento), falhou e expirou,
   os repetidos e fora de ordem, as peças que já não estavam à venda (no pagamento ou só no commit), o painel em baixo
   na verificação e o dinheiro que chega a uma encomenda anulada. O livro e o alarme vêem-se por dentro (ajuda.mjs). */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { lerEncomenda, alterarEncomenda, mudarEstado } from '../encomenda.js';
import { listarEncomendas, reembolsarNoPainel } from '../painel.js';
import {
  lojaDeEnsaio, envFalso, redeFalsa, painelFalso, peca, PORTES, webhook, encomendar, eventoDaSessao, eventoMultibanco,
  eventoReembolso, eventoReembolsoFalhado, MB, piMultibanco, LOJA_EMAIL, livroDeEnsaio, lerLivro, alarmeDoLivro, correrAlarme,
} from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const AGORA = Date.UTC(2026, 11, 10, 10, 0);
const CLIENTE = 'ana.sousa@exemplo.pt';
const PRATO = { id: 'prato', qtd: 1, opcao: null };
const COPO = { id: 'copo', qtd: 1, opcao: null };

/* O painel com estas peças (o objeto fica com o teste: mudá-lo é a Clarisa a gravar no painel) e as `saltadas` que o
   commit devolve. */
const cenario = (pecas = { prato: peca(), copo: peca({ nome: 'Copo' }) }, saltadas = []) => {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  return envFalso({ PAINEL: painelFalso({ pecas, portes: PORTES, saltadas }) });
};
const relogio = (t) => t.mock.timers.enable({ apis: ['Date'], now: AGORA });
/* As falhas esperadas escrevem no console: apanham-se (e vêem-se onde interessa). */
const silenciar = (t, metodo = 'error') => t.mock.method(console, metodo, () => {});
const assuntos = (env) => env.EMAIL.enviados.map((m) => `${m.to} | ${m.subject}`);
const chamadas = (env, metodo) => env.PAINEL.chamadas.filter((c) => c.metodo === metodo);

test('pago com cartão: paga, a reserva passa a vendida por gravar, e o alarme grava pelo painel', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'cartao' });
  const r = await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true, metodo: 'card', pi: 'pi_cartao' }));
  assert.equal(r.status, 200, r.texto);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'paga');
  assert.deepEqual(enc.historico.map((h) => [h.estado, h.por]), [['pendente', 'site'], ['paga', 'stripe']]);
  // a verificação lê o main uma vez, com o ramo, e guarda-se com a mudança de estado
  assert.deepEqual(chamadas(env, 'lerStock').map((c) => c.args), [[['prato'], { ramo: 'main' }], [['prato'], { ramo: 'main' }]]);
  assert.deepEqual(enc.verificacao, { em: new Date(AGORA).toISOString(), saltadas: [] });
  assert.equal(await env.ORDERS.get('pi:pi_cartao'), x.encomenda, 'o índice do pagamento (os reembolsos chegam por ele)');
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Encomenda paga — ${x.encomenda}`, `${LOJA_EMAIL} | Encomenda paga ${x.encomenda} — 17,00 €`]);
  // a reserva passou a vendida por gravar, e o alarme ficou para já
  const livro = await lerLivro(env);
  assert.deepEqual(livro.reservas, {});
  assert.deepEqual(livro.vendidas[x.encomenda].linhas, [{ peca: 'prato', qtd: 1 }]);
  assert.equal(await alarmeDoLivro(env), AGORA);
  // o alarme grava a venda pelo painel
  await correrAlarme(env);
  assert.deepEqual(chamadas(env, 'marcarVendidas').map((c) => c.args), [[x.encomenda, [{ peca: 'prato', qtd: 1 }], { ramo: 'main' }]]);
  const depois = await lerLivro(env);
  assert.deepEqual(depois.vendidas, {});
  assert.deepEqual(Object.keys(depois.gravadas), [x.encomenda]);
  assert.equal(await alarmeDoLivro(env), null, 'nada mais por fazer: sem alarme');
});

test('Multibanco: a referência estica a reserva até à validade + 1 h, e o «Falta pagar» leva a referência', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'multibanco' });
  const alarme = await alarmeDoLivro(env);
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco());
  // a sessão completa-se sem pagamento: o Worker lê o PaymentIntent para ter a referência
  const r = await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { pi: 'pi_mb', metodo: 'multibanco' }));
  assert.equal(r.status, 200, r.texto);
  assert.ok(rede.stripe.pedidos.some((p) => p.metodo === 'GET' && p.caminho === '/payment_intents/pi_mb'));
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'pendente');
  assert.deepEqual(enc.stripe.multibanco, { entidade: '12345', referencia: '123 456 789', valor: 1700, validade: MB.expires_at, url: MB.hosted_voucher_url });
  const reserva = (await lerLivro(env)).reservas[x.encomenda];
  assert.deepEqual([reserva.referencia, reserva.validade, reserva.ate], [true, MB.expires_at * 1000, MB.expires_at * 1000 + 3600_000]);
  assert.equal(await alarmeDoLivro(env), alarme, 'a referência dura dias: o alarme das outras reservas não se atrasa');
  // o «Falta pagar» leva a referência
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Falta pagar — ${x.encomenda}`]);
  for (const f of ['Entidade: 12345', 'Referência: 123 456 789', 'Valor: 17,00 €']) assert.ok(env.EMAIL.enviados[0].text.includes(f), f);
  // a mesma referência no requires_action: nada se repete
  assert.equal((await webhook(worker, env, eventoMultibanco(x.encomenda, { pi: 'pi_mb' }))).status, 200);
  assert.equal(env.EMAIL.enviados.length, 1);
  assert.deepEqual((await lerLivro(env)).reservas[x.encomenda], reserva);
});

test('Multibanco pago (async_payment_succeeded): paga, sem uma segunda reserva', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env, { pagamento: 'multibanco' });
  rede.stripe.pis.set('pi_mb', piMultibanco());
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { pi: 'pi_mb', metodo: 'multibanco' }));
  const r = await webhook(worker, env, eventoDaSessao('async_payment_succeeded', x.encomenda, x.sessao, { paga: true, pi: 'pi_mb', metodo: 'multibanco' }));
  assert.equal(r.status, 200, r.texto);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'paga');
  const livro = await lerLivro(env);
  assert.deepEqual(livro.reservas, {}, 'a reserva da referência passou a vendida');
  assert.deepEqual(Object.keys(livro.vendidas), [x.encomenda]);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), { prato: { reservadas: 0, vendidas: 1, ate: null, multibanco: false } });
  assert.deepEqual(assuntos(env), [
    `${CLIENTE} | Falta pagar — ${x.encomenda}`,
    `${CLIENTE} | Encomenda paga — ${x.encomenda}`,
    `${LOJA_EMAIL} | Encomenda paga ${x.encomenda} — 17,00 €`,
  ]);
});

test('async_payment_failed e expired: a reserva sai, sem emails', async (t) => {
  relogio(t);
  const env = cenario();
  const cartao = await encomendar(worker, env, { pagamento: 'cartao' });
  const mb = await encomendar(worker, env, { linhas: [COPO], pagamento: 'multibanco' });
  assert.equal((await webhook(worker, env, eventoDaSessao('expired', cartao.encomenda, cartao.sessao))).status, 200);
  assert.equal((await webhook(worker, env, eventoDaSessao('async_payment_failed', mb.encomenda, mb.sessao, { pi: 'pi_mb', metodo: 'multibanco' }))).status, 200);
  assert.equal((await lerEncomenda(env, cartao.encomenda)).estado, 'expirou');
  assert.equal((await lerEncomenda(env, mb.encomenda)).estado, 'falhou');
  assert.deepEqual((await lerLivro(env)).reservas, {});
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato', 'copo']), {});
  assert.equal(env.EMAIL.enviados.length, 0);
  assert.equal(await alarmeDoLivro(env), null, 'sem reservas nem vendidas, não há alarme');
});

test('webhooks repetidos ou fora de ordem: o estado nunca desce e o stock mexe-se uma vez', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  const pago = eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true });
  assert.equal((await webhook(worker, env, pago)).status, 200);
  assert.equal((await webhook(worker, env, pago)).texto, 'repetido');
  // atrasados (o expired e o failed não desfazem o pagamento) e o mesmo facto noutro evento; antes e depois do commit
  const atrasados = () => [
    eventoDaSessao('expired', x.encomenda, x.sessao),
    eventoDaSessao('async_payment_failed', x.encomenda, x.sessao),
    eventoDaSessao('async_payment_succeeded', x.encomenda, x.sessao, { paga: true }),
  ];
  for (const ev of atrasados()) assert.equal((await webhook(worker, env, ev)).status, 200);
  await correrAlarme(env);
  for (const ev of atrasados()) assert.equal((await webhook(worker, env, ev)).status, 200);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'paga');
  assert.deepEqual(enc.historico.map((h) => h.estado), ['pendente', 'paga']);
  assert.equal(env.EMAIL.enviados.length, 2, 'o «Encomenda paga» ao cliente e à loja, uma vez');
  assert.equal(chamadas(env, 'lerStock').length, 2, 'o do /checkout e o da verificação do pagamento');
  assert.equal(chamadas(env, 'marcarVendidas').length, 1);
  const livro = await lerLivro(env);
  assert.deepEqual([livro.reservas, livro.vendidas], [{}, {}]);
  assert.deepEqual(Object.keys(livro.gravadas), [x.encomenda]);
  assert.equal(await alarmeDoLivro(env), null, 'nada mais a gravar');

  // ao contrário: o Multibanco pago chega antes da sessão completa e da referência
  const mb = await encomendar(worker, env, { linhas: [COPO], pagamento: 'multibanco' });
  rede.stripe.pis.set('pi_mb', piMultibanco());
  await webhook(worker, env, eventoDaSessao('async_payment_succeeded', mb.encomenda, mb.sessao, { paga: true, pi: 'pi_mb', metodo: 'multibanco' }));
  await webhook(worker, env, eventoDaSessao('completed', mb.encomenda, mb.sessao, { pi: 'pi_mb', metodo: 'multibanco' }));
  await webhook(worker, env, eventoMultibanco(mb.encomenda, { pi: 'pi_mb' }));
  assert.equal((await lerEncomenda(env, mb.encomenda)).estado, 'paga');
  assert.ok(!assuntos(env).some((a) => a.includes('Falta pagar')), 'já paga: nunca «Falta pagar»');
  assert.deepEqual((await lerLivro(env)).reservas, {}, 'a referência atrasada não volta a reservar');
  await correrAlarme(env);
  assert.deepEqual(chamadas(env, 'marcarVendidas').map((c) => c.args[0]), [x.encomenda, mb.encomenda]);
});

test('uma peça que já não estava à venda quando o pagamento entrou: paga, e o email da loja abre com «Atenção: …»', async (t) => {
  relogio(t);
  const pecas = { prato: peca(), copo: peca({ nome: 'Copo' }) };
  // o commit devolve o copo como saltado: já vinha na verificação, por isso não há outro «Atenção»
  const env = cenario(pecas, [{ peca: 'copo', nome: 'Copo', qtd: 1, motivo: 'fora-de-venda' }]);
  const x = await encomendar(worker, env, { linhas: [PRATO, COPO], total_cents: 3100 });
  pecas.copo.estado = 'esgotada';   // a Clarisa vendeu o copo numa feira e marcou-o no painel
  assert.equal((await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }))).status, 200);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'paga');
  assert.deepEqual(enc.verificacao.saltadas, [{ peca: 'copo', nome: 'Copo', qtd: 1, motivo: 'fora-de-venda' }]);
  const loja = env.EMAIL.enviados.find((m) => m.to === LOJA_EMAIL);
  assert.equal(loja.subject, `Atenção: Encomenda paga ${x.encomenda} — 31,00 €`);
  assert.match(loja.text, /^Atenção: Copo já não estava à venda quando o pagamento entrou\. Reembolsa ou combina com o cliente\.\n/);
  assert.doesNotMatch(env.EMAIL.enviados.find((m) => m.to === CLIENTE).text, /Atenção/);
  await correrAlarme(env);
  assert.equal(chamadas(env, 'marcarVendidas').length, 1);
  assert.equal(env.EMAIL.enviados.length, 2, 'o mesmo «Atenção» não se repete quando o commit entra');
});

test('o painel não respondeu na verificação: o email sai sem o aviso, e o aviso chega depois, sozinho, quando o alarme grava', async (t) => {
  relogio(t);
  const erros = silenciar(t);
  const env = cenario({ prato: peca() }, [{ peca: 'prato', nome: 'Prato', qtd: 1, motivo: 'fora-de-venda' }]);
  const x = await encomendar(worker, env);
  env.PAINEL.falhas.lerStock = true;
  assert.equal((await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }))).status, 200);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'paga');
  assert.equal(enc.verificacao, null);
  assert.ok(erros.mock.calls.some((c) => /^VERIFICAÇÃO POR FAZER/.test(String(c.arguments[0]))));
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Encomenda paga — ${x.encomenda}`, `${LOJA_EMAIL} | Encomenda paga ${x.encomenda} — 17,00 €`]);
  // o commit diz que o prato já não estava à venda: o «Atenção» chega sozinho, só à loja
  await correrAlarme(env);
  assert.deepEqual(assuntos(env).slice(2), [`${LOJA_EMAIL} | Atenção: encomenda ${x.encomenda}`]);
  assert.match(env.EMAIL.enviados[2].text, /^Atenção: Prato já não estava à venda quando o pagamento entrou\. Reembolsa ou combina com o cliente\.\n/);
  assert.equal((await lerEncomenda(env, x.encomenda)).avisos.atencao.loja, 'enviado');
});

test('pago depois de anulada: um email à loja, e nada se marca', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  // o painel anulou-a (a peça foi vendida fora do site) e libertou a reserva
  await alterarEncomenda(env, x.encomenda, (e) => { mudarEstado(e, 'anulada', { por: 'painel' }); return {}; });
  await livroDeEnsaio(env).libertar(x.encomenda);
  assert.equal((await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }))).status, 200);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'anulada');
  assert.deepEqual(assuntos(env), [`${LOJA_EMAIL} | Pagamento numa encomenda anulada: ${x.encomenda} — 17,00 €`]);
  // o mesmo facto noutro evento não repete o email
  await webhook(worker, env, eventoDaSessao('async_payment_succeeded', x.encomenda, x.sessao, { paga: true }));
  assert.equal(env.EMAIL.enviados.length, 1);
  // nada se marca: nem vendida no livro, nem verificação, nem commit
  const livro = await lerLivro(env);
  assert.deepEqual([livro.reservas, livro.vendidas], [{}, {}]);
  assert.equal(await alarmeDoLivro(env), null);
  assert.deepEqual(env.PAINEL.chamadas.map((c) => c.metodo), ['lerStock'], 'só o do /checkout');
});

test('a Clarisa marca a peça entre o pagamento e o commit: o «Atenção» chega sozinho, só com essa peça', async (t) => {
  relogio(t);
  const pecas = { prato: peca(), copo: peca({ nome: 'Copo' }) };
  // o commit devolve as duas: o copo (que a verificação já tinha visto) e o prato (marcado depois do pagamento)
  const env = cenario(pecas, [
    { peca: 'copo', nome: 'Copo', qtd: 1, motivo: 'fora-de-venda' },
    { peca: 'prato', nome: 'Prato', qtd: 1, motivo: 'fora-de-venda' },
  ]);
  const x = await encomendar(worker, env, { linhas: [PRATO, COPO], total_cents: 3100 });
  pecas.copo.estado = 'esgotada';
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  const paga = env.EMAIL.enviados.find((m) => m.to === LOJA_EMAIL);
  assert.match(paga.text, /^Atenção: Copo já não estava à venda/);
  assert.doesNotMatch(paga.text, /Atenção: Prato/);
  pecas.prato.estado = 'esgotada';
  await correrAlarme(env);
  const depois = env.EMAIL.enviados.slice(2);
  assert.deepEqual(depois.map((m) => `${m.to} | ${m.subject}`), [`${LOJA_EMAIL} | Atenção: encomenda ${x.encomenda}`]);
  assert.match(depois[0].text, /^Atenção: Prato já não estava à venda quando o pagamento entrou\. Reembolsa ou combina com o cliente\.\n/);
  assert.doesNotMatch(depois[0].text, /Copo/, 'o copo já tinha ido no «Encomenda paga»');
});

/* ---------------------------------------------------------------- além do brief */

test('a mesma peça em duas linhas (duas opções): a verificação soma-as, e o painel recebe uma linha por peça', async (t) => {
  relogio(t);
  const pecas = { tarot: peca({ nome: 'Queimador', maximo: 3, opcoes: { rotulo: 'Carta', valores: [{ id: 'sol' }, { id: 'lua' }] } }) };
  const env = cenario(pecas);
  const linhas = [{ id: 'tarot', qtd: 1, opcao: 'sol' }, { id: 'tarot', qtd: 1, opcao: 'lua' }];
  const x = await encomendar(worker, env, { linhas, total_cents: 3100 });
  pecas.tarot.maximo = 1;   // vendeu duas numa feira
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  assert.deepEqual((await lerEncomenda(env, x.encomenda)).verificacao.saltadas, [{ peca: 'tarot', nome: 'Queimador', qtd: 2, motivo: 'faltam', havia: 1 }]);
  assert.match(env.EMAIL.enviados.find((m) => m.to === LOJA_EMAIL).text, /^Atenção: Queimador: havia 1 e foram pagas 2\./);
  await correrAlarme(env);
  assert.deepEqual(chamadas(env, 'marcarVendidas')[0].args[1], [{ peca: 'tarot', qtd: 2 }]);
});

test('um email que falha: 500 para a Stripe reentregar, e a reentrega só o manda a quem falhou', async (t) => {
  relogio(t);
  const erros = silenciar(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  env.EMAIL.falhar = (m) => m.to === LOJA_EMAIL;
  const pago = eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true });
  const r1 = await webhook(worker, env, pago);
  assert.deepEqual([r1.status, r1.texto], [500, 'emails por enviar']);
  assert.ok(erros.mock.calls.some((c) => c.arguments[0] === 'EMAIL NÃO ENVIADO'));
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'paga', 'o estado grava-se antes dos emails');
  assert.deepEqual(Object.keys((await lerLivro(env)).vendidas), [x.encomenda]);
  env.EMAIL.falhar = null;
  const r2 = await webhook(worker, env, pago);
  assert.equal(r2.status, 200, r2.texto);
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Encomenda paga — ${x.encomenda}`, `${LOJA_EMAIL} | Encomenda paga ${x.encomenda} — 17,00 €`]);
  const { cliente, loja } = (await lerEncomenda(env, x.encomenda)).avisos.paga;
  assert.deepEqual([cliente, loja], ['enviado', 'enviado']);
  assert.equal((await webhook(worker, env, pago)).texto, 'repetido');
  assert.equal(chamadas(env, 'lerStock').length, 2, 'a reentrega não lê o main outra vez');
});

/* ---------------------------------------------------------------- um aviso de cada vez (a marca a_enviar) */

const MINUTO = 60e3;
const aviso = async (env, encomenda, nome) => (await lerEncomenda(env, encomenda)).avisos[nome];
/* Uma encomenda Multibanco por pagar, pronta para receber a referência (o PaymentIntent já a tem). */
async function multibancoPorAvisar(env) {
  const x = await encomendar(worker, env, { pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco());
  return x;
}
const marcar = (env, encomenda, nome, valor) => alterarEncomenda(env, encomenda, (x) => { x.avisos = { ...(x.avisos || {}), [nome]: valor }; return {}; });

test('os dois eventos do Multibanco ao mesmo tempo (requires_action e completed): um só «Falta pagar»', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await multibancoPorAvisar(env);
  // o email demora um pouco, como o verdadeiro: as duas entregas estão a meio ao mesmo tempo
  const enviar = env.EMAIL.send.bind(env.EMAIL);
  env.EMAIL.send = async (m) => { await new Promise((ok) => setTimeout(ok, 20)); return enviar(m); };
  const [r1, r2] = await Promise.all([
    webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { pi: 'pi_mb', metodo: 'multibanco' })),
    webhook(worker, env, eventoMultibanco(x.encomenda, { pi: 'pi_mb' })),
  ]);
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Falta pagar — ${x.encomenda}`]);
  assert.ok([r1.status, r2.status].includes(200));
  const marca = await aviso(env, x.encomenda, 'multibanco');
  assert.equal(marca.cliente, 'enviado');
  assert.equal(marca.a_enviar, undefined, 'o registo substitui a marca');
  // a que ficou a meio, se a Stripe a reentregar, já encontra o aviso feito
  assert.equal((await webhook(worker, env, eventoMultibanco(x.encomenda, { pi: 'pi_mb' }))).status, 200);
  assert.equal(env.EMAIL.enviados.length, 1);
});

test('uma marca a_enviar com menos de 10 min: o webhook responde 503 para a Stripe reentregar, e nada se envia', async (t) => {
  relogio(t);
  const erros = silenciar(t);
  const env = cenario();
  const x = await multibancoPorAvisar(env);
  await marcar(env, x.encomenda, 'multibanco', { a_enviar: new Date(Date.now() - 9 * MINUTO).toISOString() });
  const r = await webhook(worker, env, eventoMultibanco(x.encomenda, { pi: 'pi_mb' }));
  assert.deepEqual([r.status, r.texto], [503, 'aviso em curso']);
  assert.equal(env.EMAIL.tentativas, 0);
  assert.ok(!erros.mock.calls.some((c) => c.arguments[0] === 'EMAIL NÃO ENVIADO'), 'não é um email falhado');
  // a marca de uma entrega a meio (com um destinatário já falhado) também conta como uma entrega em curso
  await marcar(env, x.encomenda, 'multibanco', { cliente: 'falhou', a_enviar: new Date(Date.now() - 1 * MINUTO).toISOString() });
  assert.equal((await webhook(worker, env, eventoMultibanco(x.encomenda, { pi: 'pi_mb' }))).status, 503);
  assert.equal(env.EMAIL.tentativas, 0);
  // quando a outra entrega acabar (o registo substitui a marca), a reentrega responde 200 sem mandar nada
  await marcar(env, x.encomenda, 'multibanco', { em: new Date().toISOString(), cliente: 'enviado', loja: 'não se aplica' });
  assert.equal((await webhook(worker, env, eventoMultibanco(x.encomenda, { pi: 'pi_mb' }))).status, 200);
  assert.equal(env.EMAIL.tentativas, 0);
});

test('uma marca a_enviar com mais de 10 min (a entrega morreu a meio): envia', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await multibancoPorAvisar(env);
  await marcar(env, x.encomenda, 'multibanco', { a_enviar: new Date(Date.now() - 11 * MINUTO).toISOString() });
  const r = await webhook(worker, env, eventoMultibanco(x.encomenda, { pi: 'pi_mb' }));
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Falta pagar — ${x.encomenda}`]);
  const marca = await aviso(env, x.encomenda, 'multibanco');
  assert.equal(marca.cliente, 'enviado');
  assert.equal(marca.a_enviar, undefined);
});

test('uma marca velha que guarda um «falhou»: só se reenvia a quem falhou; com a marca fresca, espera', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  const antes = { em: new Date(AGORA - 30 * MINUTO).toISOString(), cliente: 'enviado', loja: 'falhou' };
  await marcar(env, x.encomenda, 'paga', { ...antes, a_enviar: new Date(Date.now() - 1 * MINUTO).toISOString() });
  const pago = eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true });
  const r1 = await webhook(worker, env, pago);
  assert.deepEqual([r1.status, r1.texto], [503, 'aviso em curso'], 'a marca fresca ganha ao «falhou»');
  assert.equal(env.EMAIL.tentativas, 0);
  await marcar(env, x.encomenda, 'paga', { ...antes, a_enviar: new Date(Date.now() - 11 * MINUTO).toISOString() });
  const r2 = await webhook(worker, env, pago);
  assert.equal(r2.status, 200, r2.texto);
  assert.deepEqual(assuntos(env), [`${LOJA_EMAIL} | Encomenda paga ${x.encomenda} — 17,00 €`], 'o cliente já tinha recebido');
  const marca = await aviso(env, x.encomenda, 'paga');
  assert.deepEqual([marca.cliente, marca.loja, marca.a_enviar], ['enviado', 'enviado', undefined]);
});

test('o reembolso (charge.refunded): a encomenda fica «reembolsada», e o livro não mexe', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  await correrAlarme(env);
  const livro = await lerLivro(env);
  const r = await webhook(worker, env, eventoReembolso(x.encomenda, { devolvido: 1700, total: 1700 }));
  assert.equal(r.status, 200, r.texto);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'reembolsada');
  assert.equal(env.EMAIL.enviados.length, 4, 'os do pagamento e os do reembolso');
  assert.deepEqual(await lerLivro(env), livro);
  assert.equal(await alarmeDoLivro(env), null);
});

test('charge.refunded total: passa a reembolsada e manda o «Reembolso feito» ao cliente e à loja, uma vez', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  const antes = env.EMAIL.enviados.length;
  const reembolso = eventoReembolso(x.encomenda, { devolvido: 1700, total: 1700 });
  const r = await webhook(worker, env, reembolso);
  assert.equal(r.status, 200, r.texto);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'reembolsada');
  const novos = assuntos(env).slice(antes);
  assert.deepEqual(novos.sort(), [`${CLIENTE} | Reembolso feito — ${x.encomenda}`, `${LOJA_EMAIL} | Reembolso feito: ${x.encomenda} — 17,00 €`].sort());
  const marca = (await lerEncomenda(env, x.encomenda)).avisos.reembolsada;
  assert.deepEqual([marca.cliente, marca.loja], ['enviado', 'enviado']);
  // o mesmo evento outra vez (e outro evento do mesmo reembolso, já «reembolsada»): nenhum email novo
  await webhook(worker, env, reembolso);
  await webhook(worker, env, eventoReembolso(x.encomenda, { devolvido: 1700, total: 1700 }));
  assert.equal(env.EMAIL.enviados.length, antes + 2, 'dois emails, e não quatro nem seis');
});

test('charge.refunded parcial: só o histórico, sem email', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  const antes = env.EMAIL.enviados.length;
  const r = await webhook(worker, env, eventoReembolso(x.encomenda, { devolvido: 500, total: 1700 }));
  assert.equal(r.status, 200, r.texto);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'paga');
  assert.match(enc.historico.at(-1).nota, /Reembolso parcial: 5,00 €/);
  assert.equal(enc.avisos.reembolsada, undefined);
  assert.equal(env.EMAIL.enviados.length, antes);
});

test('o «Reembolso feito» que falhou vai na reentrega do evento', async (t) => {
  relogio(t);
  silenciar(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  const antes = env.EMAIL.enviados.length;
  const reembolso = eventoReembolso(x.encomenda, { devolvido: 1700, total: 1700 });
  env.EMAIL.falhar = () => true;
  const r1 = await webhook(worker, env, reembolso);
  assert.equal(r1.status, 500, r1.texto);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'reembolsada', 'o estado já mudou');
  env.EMAIL.falhar = null;
  const r2 = await webhook(worker, env, reembolso);
  assert.equal(r2.status, 200, r2.texto);
  assert.equal(env.EMAIL.enviados.length - antes, 2, 'agora foram os dois');
});

test('refund.failed, dias depois de a Stripe dar o reembolso como feito: a loja é avisada, uma vez, e o histórico di-lo', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  await webhook(worker, env, eventoReembolso(x.encomenda, { devolvido: 1700, total: 1700 }));
  const antes = env.EMAIL.enviados.length;
  const livro = await lerLivro(env);
  t.mock.timers.tick(6 * 24 * 3600e3);
  // feito no Dashboard: sem a nossa metadata, chega cá pelo índice do pagamento
  const falhou = eventoReembolsoFalhado(x.encomenda, { metadata: {} });
  const r = await webhook(worker, env, falhou);
  assert.deepEqual(r, { status: 200, texto: 'ok' });
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'reembolsada');
  assert.match(enc.historico.at(-1).nota, /^O reembolso de 17,00 € falhou, e o cliente não recebeu o dinheiro/);
  assert.deepEqual(assuntos(env).slice(antes), [`${LOJA_EMAIL} | O reembolso falhou: ${x.encomenda} — 17,00 €`], 'só à loja');
  assert.deepEqual(await lerLivro(env), livro);
  // o mesmo evento outra vez, e outro do mesmo reembolso: nem histórico, nem email
  await webhook(worker, env, falhou);
  await webhook(worker, env, eventoReembolsoFalhado(x.encomenda));
  assert.deepEqual([(await lerEncomenda(env, x.encomenda)).historico.length, env.EMAIL.enviados.length], [enc.historico.length, antes + 1]);
});

test('o reembolso pedido no painel que falha antes de a encomenda ficar «reembolsada»: pode pedir-se outra vez, e cada falha avisa', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  rede.stripe.estadoReembolso = 'pending';
  for (const vez of [1, 2]) {
    const pedido = await reembolsarNoPainel(env, x.encomenda, {});
    assert.equal(pedido.ok, true, `vez ${vez}: ${pedido.erro}`);
    assert.equal(rede.stripe.reembolsos.length, vez, 'outra chave: a Stripe faz um reembolso novo');
    const re = rede.stripe.reembolsos.at(-1);
    re.status = 'failed';
    const r = await webhook(worker, env, eventoReembolsoFalhado(x.encomenda, { re: re.id, razao: 'insufficient_funds' }));
    assert.equal(r.status, 200, r.texto);
    const enc = await lerEncomenda(env, x.encomenda);
    assert.deepEqual([enc.estado, enc.stripe.reembolso.estado, enc.stripe.reembolsos_falhados.length], ['paga', 'failed', vez]);
    assert.equal(assuntos(env).filter((a) => a.includes('O reembolso falhou')).length, vez);
  }
});

test('a lista do painel sabe que o reembolso falhou, e deixa de o dizer quando outro se fez', async (t) => {
  relogio(t);
  const env = cenario();
  const naLista = async (id) => (await listarEncomendas(env)).encomendas.find((e) => e.id === id);
  // uma já «reembolsada» cujo reembolso falhou dias depois
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  await webhook(worker, env, eventoReembolso(x.encomenda, { devolvido: 1700, total: 1700 }));
  assert.equal('reembolso_falhou' in await naLista(x.encomenda), false, 'antes de falhar, nada');
  await webhook(worker, env, eventoReembolsoFalhado(x.encomenda));
  const falhada = await naLista(x.encomenda);
  assert.deepEqual([falhada.estado, falhada.reembolso_falhou], ['reembolsada', true]);
  // outra: o primeiro falhou, e o segundo, pedido depois, fez-se
  const y = await encomendar(worker, env, { linhas: [COPO] });
  await webhook(worker, env, eventoDaSessao('completed', y.encomenda, y.sessao, { paga: true }));
  rede.stripe.estadoReembolso = 'pending';
  assert.equal((await reembolsarNoPainel(env, y.encomenda, {})).ok, true);
  const re = rede.stripe.reembolsos.at(-1);
  re.status = 'failed';
  await webhook(worker, env, eventoReembolsoFalhado(y.encomenda, { re: re.id }));
  assert.equal((await naLista(y.encomenda)).reembolso_falhou, true);
  t.mock.timers.tick(60e3);
  assert.equal((await reembolsarNoPainel(env, y.encomenda, {})).ok, true);
  await webhook(worker, env, eventoReembolso(y.encomenda, { devolvido: 1700, total: 1700 }));
  const refeita = await naLista(y.encomenda);
  assert.deepEqual([refeita.estado, 'reembolso_falhou' in refeita], ['reembolsada', false]);
});

test('o refund.failed que chega antes de o painel gravar o pedido: o reembolso não fica «pedido»', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  rede.stripe.estadoReembolso = 'pending';
  const responder = rede.stripe.responder;
  rede.stripe.responder = async (...pedido) => {
    const r = await responder(...pedido);
    await webhook(worker, env, eventoReembolsoFalhado(x.encomenda, { re: rede.stripe.reembolsos.at(-1).id }));
    return r;
  };
  const r = await reembolsarNoPainel(env, x.encomenda, {});
  assert.deepEqual([r.ok, r.encomenda.stripe.reembolso.estado], [true, 'failed']);
});

test('o «O reembolso falhou» que não seguiu vai na reentrega, e o histórico não se repete', async (t) => {
  relogio(t);
  silenciar(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  await webhook(worker, env, eventoReembolso(x.encomenda, { devolvido: 1700, total: 1700 }));
  const antes = env.EMAIL.enviados.length;
  const falhou = eventoReembolsoFalhado(x.encomenda);
  env.EMAIL.falhar = () => true;
  assert.equal((await webhook(worker, env, falhou)).status, 500);
  const linhas = (await lerEncomenda(env, x.encomenda)).historico.length;
  env.EMAIL.falhar = null;
  assert.equal((await webhook(worker, env, falhou)).status, 200);
  assert.deepEqual([(await lerEncomenda(env, x.encomenda)).historico.length, env.EMAIL.enviados.length], [linhas, antes + 1]);
});

test('um pagamento repetido depois de o livro esquecer a venda gravada (24 h) não a volta a pôr por gravar', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await encomendar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  await correrAlarme(env);
  t.mock.timers.tick(25 * 3600e3);
  await encomendar(worker, env, { linhas: [COPO] });   // uma escrita no livro: a venda gravada há 25 h sai
  assert.deepEqual(Object.keys((await lerLivro(env)).gravadas), []);
  // o mesmo pagamento noutro evento (uma reentrega da Stripe, um «Resend» no painel dela)
  const r = await webhook(worker, env, eventoDaSessao('async_payment_succeeded', x.encomenda, x.sessao, { paga: true }));
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual((await lerLivro(env)).vendidas, {}, 'o main já a tem: não volta a ficar por gravar');
  assert.equal(chamadas(env, 'marcarVendidas').length, 1);
  assert.equal(env.EMAIL.enviados.length, 2);
});

test('o webhook à porta: só POST, 503 sem o segredo, 400 com a assinatura errada; o que não é desta encomenda não mexe em nada', async (t) => {
  silenciar(t, 'log');
  const erros = silenciar(t);
  const env = cenario();
  assert.equal((await worker.fetch(new Request('https://limascrafts-encomendas.test/stripe/webhook'), env)).status, 405);
  assert.equal((await webhook(worker, envFalso({ STRIPE_WEBHOOK_SECRET: '' }), { id: 'evt_x', type: 'checkout.session.expired' })).status, 503);
  assert.equal((await webhook(worker, env, { id: 'evt_x', type: 'checkout.session.expired' }, { segredo: 'whsec_outro' })).status, 400);
  assert.match(String(erros.mock.calls[0].arguments[0]), /^webhook rejeitado/);
  const x = await encomendar(worker, env);
  const antes = await lerEncomenda(env, x.encomenda);
  const livroAntes = await lerLivro(env);
  // outra sessão com o mesmo número na metadata (outra integração na mesma conta da Stripe)
  const alheia = await webhook(worker, env, eventoDaSessao('completed', x.encomenda, 'cs_test_outra_integracao', { paga: true }));
  assert.deepEqual([alheia.status, alheia.texto], [200, 'ignorado']);
  // sem encomenda nossa
  const semNossa = await webhook(worker, env, { id: 'evt_alheio', type: 'checkout.session.completed', data: { object: { id: 'cs_x', object: 'checkout.session', metadata: {} } } });
  assert.deepEqual([semNossa.status, semNossa.texto], [200, 'sem encomenda']);
  assert.deepEqual(await lerEncomenda(env, x.encomenda), antes, 'a encomenda não mudou');
  assert.deepEqual(await lerLivro(env), livroAntes, 'o livro não mudou');
  assert.equal(env.EMAIL.enviados.length, 0);
  // a encomenda que ainda não se vê: 409 na primeira hora, para a Stripe reentregar; depois desiste-se
  const cedo = { id: 'evt_cedo', type: 'checkout.session.completed', data: { object: { id: 'cs_y', object: 'checkout.session', metadata: { encomenda: 'LC-20261210-ZZZZZZ' } } } };
  assert.equal((await webhook(worker, env, cedo)).status, 409);
  const velho = await webhook(worker, env, { ...cedo, id: 'evt_velho', created: Math.floor(Date.now() / 1000) - 7200 });
  assert.deepEqual([velho.status, velho.texto], [200, 'sem encomenda']);
});
