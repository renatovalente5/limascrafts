/* As rotas da página: o /disponivel (o que o livro diz de cada peça), o GET /encomenda (a vista pública) e o
   POST /encomenda/desistir (a pessoa voltou da Stripe sem pagar). */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { lerEncomenda, alterarEncomenda, mudarEstado } from '../encomenda.js';
import { lojaDeEnsaio, envFalso, redeFalsa, painelFalso, peca, PORTES, pedir, pedidoValido, livroDeEnsaio, MB } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const cenario = (pecas = { prato: peca(), copo: peca({ nome: 'Copo' }), vaso: peca({ nome: 'Vaso' }) }) => {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  return envFalso({ PAINEL: painelFalso({ pecas, portes: PORTES }) });
};
/* Uma encomenda feita pelo /checkout: { encomenda, chave, sessao }. */
async function registar(env, sobre = {}) {
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(sobre) });
  assert.equal(r.status, 200, r.texto);
  return { encomenda: r.json.encomenda, chave: r.json.chave, sessao: (await lerEncomenda(env, r.json.encomenda)).stripe.session_id };
}
const desistir = (env, x) => pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } });
const trocar = (env, x) => pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave, trocar: true } });
const silenciar = (t) => t.mock.method(console, 'error', () => {});
const falhaDaStripe = () => Response.json({ error: { message: 'em baixo' } }, { status: 500 });

/* ---------------------------------------------------------------- GET /disponivel */

test('disponivel: as quantidades reservadas e vendidas, o ate e se é Multibanco; as livres não aparecem', async () => {
  const env = cenario();
  const x = await registar(env);
  const doCopo = await registar(env, { linhas: [{ id: 'copo', qtd: 1, opcao: null }], pagamento: 'multibanco' });
  await livroDeEnsaio(env).vender('LC-20261201-ZZZZZZ', [{ peca: 'vaso', qtd: 1 }]);
  const r = await pedir(worker, env, 'GET', '/disponivel?ids=prato,copo,vaso,livre');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json), ['pecas']);
  assert.deepEqual(Object.keys(r.json.pecas).sort(), ['copo', 'prato', 'vaso']);
  const reservaMs = (await livroDeEnsaio(env).estado(['prato'])).prato.ate;
  assert.deepEqual(r.json.pecas.prato, { reservadas: 1, vendidas: 0, ate: new Date(reservaMs).toISOString(), multibanco: false });
  assert.equal(r.json.pecas.copo.reservadas, 1);
  assert.equal(r.json.pecas.copo.multibanco, false, 'sem referência ainda');
  assert.deepEqual(r.json.pecas.vaso, { reservadas: 0, vendidas: 1, ate: null, multibanco: false });
  // com a referência saída, a peça diz que é Multibanco
  await livroDeEnsaio(env).estender(doCopo.encomenda, Date.now() + 3600_000);
  const depois = (await pedir(worker, env, 'GET', '/disponivel?ids=prato,copo')).json.pecas;
  assert.equal(depois.copo.multibanco, true);
  assert.equal(depois.prato.multibanco, false, 'a do cartão não é Multibanco');
});

test('disponivel: sem ids, ids a mais ou mal escritos, 400; outro método, 405', async () => {
  const env = cenario();
  assert.equal((await pedir(worker, env, 'GET', '/disponivel')).status, 400);
  assert.equal((await pedir(worker, env, 'GET', '/disponivel?ids=')).status, 400);
  assert.equal((await pedir(worker, env, 'GET', '/disponivel?ids=A%20B')).status, 400);
  const muitos = Array.from({ length: 31 }, (_, i) => `p${i}`).join(',');
  assert.equal((await pedir(worker, env, 'GET', `/disponivel?ids=${muitos}`)).status, 400);
  assert.equal((await pedir(worker, env, 'GET', `/disponivel?ids=${muitos.split(',').slice(0, 30).join(',')}`)).status, 200);
  assert.equal((await pedir(worker, env, 'POST', '/disponivel?ids=a', { corpo: {} })).status, 405);
});

/* ---------------------------------------------------------------- GET /encomenda */

test('GET /encomenda: a vista pública, com a referência Multibanco enquanto está pendente', async () => {
  const env = cenario();
  const x = await registar(env, { pagamento: 'multibanco' });
  const url = `/encomenda?e=${x.encomenda}&c=${x.chave}`;
  const r = await pedir(worker, env, 'GET', url);
  assert.equal(r.status, 200);
  assert.equal(r.json.id, x.encomenda);
  assert.equal(r.json.estado, 'pendente');
  assert.equal(r.json.multibanco, undefined);
  for (const segredo of ['ana.sousa@exemplo.pt', '912 345 678', '123456789', 'Rua das Flores', x.chave, x.sessao]) assert.ok(!r.texto.includes(segredo), segredo);
  // de volta da Stripe, antes do webhook: a referência lê-se do PaymentIntent da sessão
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb1' });
  rede.stripe.pis.set('pi_mb1', { id: 'pi_mb1', amount: 1700, next_action: { type: 'multibanco_display_details', multibanco_display_details: MB } });
  const s = await pedir(worker, env, 'GET', `${url}&s=${x.sessao}`);
  assert.deepEqual(s.json.multibanco, { entidade: '12345', referencia: '123 456 789', valor: 1700, validade: 1800600000, url: MB.hosted_voucher_url });
  assert.equal(s.json.estado, 'pendente');
  assert.equal((await lerEncomenda(env, x.encomenda)).stripe.multibanco, undefined, 'só a vista; gravar é do webhook');
  // a referência já gravada vê-se sem sessão
  await alterarEncomenda(env, x.encomenda, (e) => { e.stripe.multibanco = { entidade: '12345', referencia: '123 456 789', valor: 1700, validade: 1800600000, url: null }; return {}; });
  assert.equal((await pedir(worker, env, 'GET', url)).json.multibanco.referencia, '123 456 789');
  // paga: a vista passa a «paga» e já não há referência
  rede.stripe.completar(x.sessao, { paga: true, pi: 'pi_mb1' });
  const p = await pedir(worker, env, 'GET', `${url}&s=${x.sessao}`);
  assert.equal(p.json.estado, 'paga');
  assert.equal(p.json.multibanco, undefined);
});

test('GET /encomenda: só pela sessão (a nossa), e um 404 para o que não é; sem a chave certa 404; sem número nem sessão 400', async () => {
  const env = cenario();
  const x = await registar(env);
  const porSessao = await pedir(worker, env, 'GET', `/encomenda?s=${x.sessao}`);
  assert.equal(porSessao.status, 200);
  assert.equal(porSessao.json.id, x.encomenda);
  assert.equal((await pedir(worker, env, 'GET', '/encomenda?s=cs_test_naoenossa123')).status, 404);
  assert.equal((await pedir(worker, env, 'GET', '/encomenda?s=lixo')).status, 404);
  assert.equal((await pedir(worker, env, 'GET', `/encomenda?e=${x.encomenda}&c=${'A'.repeat(20)}`)).status, 404);
  assert.equal((await pedir(worker, env, 'GET', `/encomenda?e=${x.encomenda}`)).status, 404);
  assert.equal((await pedir(worker, env, 'GET', '/encomenda?e=LC-20260101-AAAAAA&c=' + 'A'.repeat(20))).status, 404);
  assert.equal((await pedir(worker, env, 'GET', '/encomenda')).status, 400);
  assert.equal((await pedir(worker, env, 'POST', '/encomenda', { corpo: {} })).status, 405);
});

/* ---------------------------------------------------------------- POST /encomenda/desistir */

test('desistir: fecha a sessão da Stripe, a encomenda fica expirou, a reserva sai, sem emails', async () => {
  const env = cenario();
  const x = await registar(env);
  assert.equal((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: 'A'.repeat(20) } })).status, 404);
  assert.equal((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda } })).status, 404);
  assert.equal((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: [x.encomenda], c: x.chave } })).status, 404);
  assert.deepEqual((await livroDeEnsaio(env).estado(['prato'])).prato.reservadas, 1, 'os pedidos recusados não libertam');
  const r = await desistir(env, x);
  assert.deepEqual(r.json, { estado: 'expirou' });
  assert.equal(rede.stripe.sessoes.get(x.sessao).status, 'expired');
  const enc = await lerEncomenda(env, x.encomenda);
  assert.deepEqual(enc.historico.at(-1), { em: enc.historico.at(-1).em, estado: 'expirou', por: 'cliente', nota: 'Voltou da página de pagamento sem pagar.' });
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(env.EMAIL.enviados.length, 0);
  assert.deepEqual((await desistir(env, x)).json, { estado: 'expirou' });
  // e a peça volta a poder comprar-se
  assert.equal((await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido() })).status, 200);
});

test('desistir depois de pagar: não mexe', async () => {
  const env = cenario();
  // paga nesse instante: a Stripe recusa fechar e a sessão diz «paid»; o webhook é que marca
  let x = await registar(env);
  rede.stripe.completar(x.sessao, { paga: true });
  assert.deepEqual((await desistir(env, x)).json, { estado: 'paga', feita: true, s: x.sessao });
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente');
  assert.equal((await livroDeEnsaio(env).estado(['prato'])).prato.reservadas, 1, 'a reserva fica');
  // o Multibanco com a referência já emitida (sessão completa, por pagar)
  x = await registar(env, { linhas: [{ id: 'copo', qtd: 1, opcao: null }], pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: false });
  assert.deepEqual((await desistir(env, x)).json, { estado: 'pendente', feita: true, s: x.sessao });
  assert.equal((await livroDeEnsaio(env).estado(['copo'])).copo.reservadas, 1);
  // já marcada «paga» (o webhook, ou o painel)
  x = await registar(env, { linhas: [{ id: 'vaso', qtd: 1, opcao: null }] });
  await alterarEncomenda(env, x.encomenda, (e) => { mudarEstado(e, 'paga', { por: 'stripe' }); return {}; });
  assert.deepEqual((await desistir(env, x)).json, { estado: 'paga', feita: true, s: x.sessao });
  assert.equal(rede.stripe.sessoes.get(x.sessao).status, 'open', 'nem tenta fechar a sessão');
  assert.equal((await livroDeEnsaio(env).estado(['vaso'])).vaso.reservadas, 1);
});

test('desistir com a Stripe a falhar: sem resposta, fica como estava; a sessão já expirada segue para expirou', async (t) => {
  const erros = silenciar(t);
  const env = cenario();
  const x = await registar(env);
  rede.stripe.falhas.expirar = falhaDaStripe;
  rede.stripe.falhas.ler = falhaDaStripe;
  assert.deepEqual((await desistir(env, x)).json, { estado: 'pendente' });
  assert.match(String(erros.mock.calls[0].arguments[0]), /^desistir: a página da Stripe não fechou/);
  assert.equal((await livroDeEnsaio(env).estado(['prato'])).prato.reservadas, 1);
  rede.stripe.falhas.ler = null;
  rede.stripe.sessoes.get(x.sessao).status = 'expired';
  assert.deepEqual((await desistir(env, x)).json, { estado: 'expirou' });
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
});

test('desistir quando a encomenda muda entre a leitura e a escrita: nada se muda e a reserva fica', async () => {
  const env = cenario();
  const x = await registar(env);
  let lidas = 0;
  let feito = false;
  // a 2.ª leitura é a do alterarEncomenda: antes dela, o webhook (aqui, o painel) marca a encomenda «paga»
  env.ENCOMENDA.antes = async (nome, corpo) => {
    if (corpo.op !== 'ler' || ++lidas !== 2 || feito) return;
    feito = true;
    await alterarEncomenda(env, x.encomenda, (e) => { mudarEstado(e, 'paga', { por: 'stripe' }); return {}; });
  };
  const r = await desistir(env, x);
  assert.deepEqual(r.json, { estado: 'paga' });
  assert.equal(feito, true);
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'paga');
  assert.equal((await livroDeEnsaio(env).estado(['prato'])).prato.reservadas, 1, 'não se liberta uma peça paga');
});

/* ---------------------------------------------------------------- POST /encomenda/desistir com «trocar»
   O «Pagar de outra forma» da página da encomenda: quem já tem a referência Multibanco muda de ideias. A referência
   cancela-se na Stripe e a reserva sai; sem isto, a peça ficava presa até a referência caducar (até 7 dias), até para
   a própria pessoa. */

test('trocar: o Multibanco com a referência cancela-se na Stripe, a encomenda fica expirou e a peça volta a poder comprar-se', async () => {
  const env = cenario();
  const x = await registar(env, { linhas: [{ id: 'copo', qtd: 1, opcao: null }], pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb_trocar' });
  await livroDeEnsaio(env).estender(x.encomenda, Date.now() + 7 * 86400_000);
  // sem a chave certa não mexe
  assert.equal((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: 'A'.repeat(20), trocar: true } })).status, 404);
  // a pessoa já não consegue pagar a mesma peça com o cartão (a reserva é dela)
  assert.equal((await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido({ linhas: [{ id: 'copo', qtd: 1, opcao: null }] }) })).status, 409);
  const r = await trocar(env, x);
  assert.deepEqual(r.json, { estado: 'expirou' });
  assert.deepEqual(rede.stripe.canceladas, ['pi_mb_trocar']);
  const enc = await lerEncomenda(env, x.encomenda);
  assert.deepEqual(enc.historico.at(-1), { em: enc.historico.at(-1).em, estado: 'expirou', por: 'cliente', nota: 'Cancelou o pagamento para pagar de outra forma.' });
  assert.deepEqual(await livroDeEnsaio(env).estado(['copo']), {});
  assert.equal(env.EMAIL.enviados.length, 0, 'sem emails');
  assert.deepEqual((await trocar(env, x)).json, { estado: 'expirou' }, 'repetir não muda nada');
  // e agora paga-se com o cartão
  assert.equal((await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido({ linhas: [{ id: 'copo', qtd: 1, opcao: null }] }) })).status, 200);
});

test('trocar: pago entretanto, não mexe; a Stripe sem certeza, fica como estava', async (t) => {
  silenciar(t);
  const env = cenario();
  // pagou a referência nesse instante: a sessão diz «paid»
  let x = await registar(env, { linhas: [{ id: 'copo', qtd: 1, opcao: null }], pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: true });
  assert.deepEqual((await trocar(env, x)).json, { estado: 'paga', feita: true, s: x.sessao });
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente', 'o webhook é que marca');
  assert.equal((await livroDeEnsaio(env).estado(['copo'])).copo.reservadas, 1);
  assert.deepEqual(rede.stripe.canceladas, []);
  // a Stripe não cancela e o PaymentIntent continua por pagar: sem certeza, nada muda
  // (outro email: a 1.ª, paga mas ainda por gravar, conta como o Multibanco aberto deste)
  x = await registar(env, { linhas: [{ id: 'vaso', qtd: 1, opcao: null }], pagamento: 'multibanco', cliente: { ...pedidoValido().cliente, email: 'outra.pessoa@exemplo.pt' } });
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb_preso' });
  rede.stripe.pis.set('pi_mb_preso', { id: 'pi_mb_preso', status: 'requires_action' });
  rede.stripe.falhas.cancelar = falhaDaStripe;
  assert.deepEqual((await trocar(env, x)).json, { estado: 'pendente' });
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente');
  assert.equal((await livroDeEnsaio(env).estado(['vaso'])).vaso.reservadas, 1);
});

test('trocar numa página da Stripe ainda aberta: fecha-a, como o desistir', async () => {
  const env = cenario();
  const x = await registar(env);
  assert.deepEqual((await trocar(env, x)).json, { estado: 'expirou' });
  assert.equal(rede.stripe.sessoes.get(x.sessao).status, 'expired');
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
});
