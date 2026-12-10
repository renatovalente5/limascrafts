/* A entrada Loja (a que o painel chama): reservasDe e anularPendentesDe. O relógio é o de faz-de-conta (as encomendas
   ordenam-se pela hora da reserva), a Stripe e o livro são os de faz-de-conta, e as falhas esperadas escrevem no
   console: apanham-se. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { Loja } from '../loja.js';
import { lerEncomenda, alterarEncomenda, mudarEstado } from '../encomenda.js';
import {
  lojaDeEnsaio, envFalso, redeFalsa, painelFalso, peca, PORTES, encomendar, clienteValido, piMultibanco,
  livroDeEnsaio, livroPorDentro, lerLivro,
} from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const AGORA = Date.UTC(2026, 11, 10, 10, 0);
const SEG = 1000;
const POR = 'clarisa@exemplo.pt';
const CLIENTE = 'ana.sousa@exemplo.pt';
const OUTRO = 'rui.santos@exemplo.pt';

const cenario = (pecas = { prato: peca({ maximo: 3 }), copo: peca({ nome: 'Copo', maximo: 3 }) }) => {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  return envFalso({ PAINEL: painelFalso({ pecas, portes: PORTES }) });
};
const relogio = (t) => t.mock.timers.enable({ apis: ['Date'], now: AGORA });
const silenciar = (t, metodo = 'error') => t.mock.method(console, metodo, () => {});
const loja = (env) => new Loja({}, env);
/* Uma encomenda de uma peça, um segundo depois da anterior (a ordem das reservas é pela hora). */
async function reservar(t, env, sobre = {}) {
  t.mock.timers.tick(SEG);
  return encomendar(worker, env, sobre);
}
const cliente = (email) => clienteValido({ email });
const estadoDe = async (env, x) => (await lerEncomenda(env, x.encomenda)).estado;
const reservada = async (env, x) => Boolean((await lerLivro(env)).reservas[x.encomenda]);
/* A encomenda paga, mas a reserva ainda no livro (o webhook gravou «paga» e caiu antes de chegar ao livro). */
const marcarPaga = (env, x) => alterarEncomenda(env, x.encomenda, (e) => { mudarEstado(e, 'paga', { por: 'stripe' }); return {}; });
const assuntos = (env) => env.EMAIL.enviados.map((m) => `${m.to} | ${m.subject}`);

test('reservasDe: só as pendentes, com a quantidade somada e o ate mais tardio', async (t) => {
  relogio(t);
  const env = cenario();
  const a = await reservar(t, env, { linhas: [{ id: 'prato', qtd: 1, opcao: null }, { id: 'copo', qtd: 1, opcao: null }], total_cents: 3100 });
  const b = await reservar(t, env, { linhas: [{ id: 'prato', qtd: 1, opcao: null }], cliente: cliente(OUTRO) });
  const vendida = await reservar(t, env, { linhas: [{ id: 'copo', qtd: 1, opcao: null }], cliente: cliente(OUTRO) });
  await marcarPaga(env, vendida);
  await livroDeEnsaio(env).vender(vendida.encomenda, [{ peca: 'copo', qtd: 1 }]);
  const estado = await livroDeEnsaio(env).estado(['prato', 'copo', 'vaso']);
  assert.equal(estado.copo.vendidas, 1);
  const r = await loja(env).reservasDe(['prato', 'copo', 'vaso']);
  assert.deepEqual(r, {
    prato: { qtd: 2, ate: new Date(estado.prato.ate).toISOString() },
    copo: { qtd: 1, ate: new Date(estado.copo.ate).toISOString() },
  });
  assert.ok(estado.prato.ate > (await lerLivro(env)).reservas[a.encomenda].criada, 'o ate é uma hora futura');
  assert.equal(Date.parse(r.prato.ate), (await lerLivro(env)).reservas[b.encomenda].ate, 'o mais tardio é o da encomenda mais recente');
});

test('reservasDe: ignora os ids inválidos e os repetidos, e fica pelos 50 primeiros', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await reservar(t, env);
  const espiao = t.mock.method(livroPorDentro(env), 'estado');
  const r = await loja(env).reservasDe(['PRATO', 'a b', '', 7, null, '../x', 'prato', 'prato']);
  assert.deepEqual(Object.keys(r), ['prato']);
  assert.deepEqual(espiao.mock.calls[0].arguments[0], ['prato']);
  const muitos = Array.from({ length: 60 }, (_, i) => `peca-${i}`);
  await loja(env).reservasDe(['X!', ...muitos]);
  assert.deepEqual(espiao.mock.calls[1].arguments[0], muitos.slice(0, 50));
  assert.deepEqual(await loja(env).reservasDe('prato'), {}, 'o que não é uma lista não conta');
  assert.equal(await estadoDe(env, x), 'pendente');
});

test('anularPendentesDe: anula, fecha a Stripe, liberta e manda «Anulada» na língua do cliente', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await reservar(t, env, { lingua: 'en', cliente: cliente(CLIENTE) });
  const r = await loja(env).anularPendentesDe('prato', 0, POR);
  assert.deepEqual(r, { anuladas: [x.encomenda], pagas: [] });
  assert.equal(rede.stripe.sessoes.get(x.sessao).status, 'expired');
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'anulada');
  const ultimo = enc.historico.at(-1);
  assert.deepEqual([ultimo.estado, ultimo.por, ultimo.nota], ['anulada', POR, 'Anulada no painel: a peça foi vendida fora do site.']);
  assert.equal(await reservada(env, x), false);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Cancelled — ${x.encomenda}`]);
  assert.match(env.EMAIL.enviados[0].html || env.EMAIL.enviados[0].text || '', /Your order has been cancelled: the item is no longer available/);
  assert.equal(enc.avisos.anulada.cliente, 'enviado');
  // repetir não faz nada: a encomenda já saiu do pendentesDe do livro (a reserva foi libertada), nem chega a ser lida
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [], pagas: [] });
  assert.equal(env.EMAIL.enviados.length, 1);
});

test('Multibanco com referência: cancela o PaymentIntent', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await reservar(t, env, { pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco());
  const r = await loja(env).anularPendentesDe('prato', 0, POR);
  assert.deepEqual(r, { anuladas: [x.encomenda], pagas: [] });
  assert.deepEqual(rede.stripe.canceladas, ['pi_mb']);
  assert.equal(await estadoDe(env, x), 'anulada');
  assert.equal(await reservada(env, x), false);
});

test('uma que foi paga entretanto não se anula e vem em pagas', async (t) => {
  relogio(t);
  const env = cenario();
  // a Stripe diz que a sessão está paga (o webhook ainda não chegou): fica pendente, com a reserva
  const x = await reservar(t, env, { pagamento: 'cartao' });
  rede.stripe.completar(x.sessao, { paga: true, pi: 'pi_cartao' });
  silenciar(t);
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [], pagas: [x.encomenda] });
  assert.equal(await estadoDe(env, x), 'pendente');
  assert.equal(await reservada(env, x), true);
  assert.equal(env.EMAIL.enviados.length, 0);
  // a encomenda já gravada como paga: nem se pergunta à Stripe
  const y = await reservar(t, env, { cliente: cliente(OUTRO) });
  await marcarPaga(env, y);
  const antes = rede.stripe.pedidos.length;
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [], pagas: [y.encomenda, x.encomenda] });
  assert.equal(rede.stripe.pedidos.length, antes + 2, 'só a x voltou a perguntar (expirar e ler)');
  assert.equal(await reservada(env, y), true, 'uma paga nunca larga a peça');
  assert.equal(await reservada(env, x), true);
});

test('uma que é paga entre fechar a Stripe e gravar a anulação: não se anula, vem em pagas', async (t) => {
  relogio(t);
  const env = cenario();
  const x = await reservar(t, env);
  env.ENCOMENDA.antes = async (id, corpo) => {
    if (corpo.op === 'gravar' && corpo.enc.estado === 'anulada') {
      env.ENCOMENDA.antes = null;
      await marcarPaga(env, x);
    }
  };
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [], pagas: [x.encomenda] });
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'paga');
  assert.deepEqual(enc.historico.map((h) => h.estado), ['pendente', 'paga']);
  assert.equal(await reservada(env, x), true, 'uma paga nunca larga a peça');
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('cabem 1, com 2 reservas de 1: anula só a mais recente', async (t) => {
  relogio(t);
  const env = cenario();
  const velha = await reservar(t, env);
  const nova = await reservar(t, env, { cliente: cliente(OUTRO) });
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 1, POR), { anuladas: [nova.encomenda], pagas: [] });
  assert.equal(await estadoDe(env, velha), 'pendente');
  assert.equal(await reservada(env, velha), true);
  assert.equal(await estadoDe(env, nova), 'anulada');
  assert.equal(rede.stripe.sessoes.get(velha.sessao).status, 'open');
  // cabem tudo: nada a fazer
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 1, POR), { anuladas: [], pagas: [] });
});

test('uma mais recente que já foi paga continua a contar: anula-se a mais antiga', async (t) => {
  relogio(t);
  const env = cenario();
  const velha = await reservar(t, env);
  const nova = await reservar(t, env, { cliente: cliente(OUTRO) });
  await marcarPaga(env, nova);
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 1, POR), { anuladas: [velha.encomenda], pagas: [nova.encomenda] });
  assert.equal(await estadoDe(env, nova), 'paga');
  assert.equal(await estadoDe(env, velha), 'anulada');
});

test('uma mais recente que expirou liberta a reserva e não conta: a mais antiga fica', async (t) => {
  relogio(t);
  const env = cenario();
  const velha = await reservar(t, env);
  const nova = await reservar(t, env, { cliente: cliente(OUTRO) });
  await alterarEncomenda(env, nova.encomenda, (e) => { mudarEstado(e, 'expirou', { por: 'stripe' }); return {}; });
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 1, POR), { anuladas: [], pagas: [] });
  assert.equal(await reservada(env, nova), false, 'a reserva velha saiu');
  assert.equal(await reservada(env, velha), true);
  assert.equal(await estadoDe(env, velha), 'pendente');
  assert.equal(await estadoDe(env, nova), 'expirou');
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('uma reserva sem encomenda (um /checkout a meio) fica a contar e salta-se', async (t) => {
  relogio(t);
  const env = cenario();
  const velha = await reservar(t, env);
  t.mock.timers.tick(SEG);
  await livroDeEnsaio(env).reservar({ encomenda: 'E-A-MEIO', linhas: [{ peca: 'prato', qtd: 1 }], noMain: { prato: 3 }, ate: AGORA + 3600e3, metodo: 'cartao', email: OUTRO });
  assert.equal((await livroDeEnsaio(env).pendentesDe('prato'))[0].encomenda, 'E-A-MEIO', 'é a mais recente');
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 1, POR), { anuladas: [velha.encomenda], pagas: [] });
  assert.equal((await lerLivro(env)).reservas['E-A-MEIO'] !== undefined, true);
});

test('a Stripe falha: atira, a encomenda fica pendente com a reserva, e o que já se anulou fica anulado', async (t) => {
  relogio(t);
  const env = cenario();
  const velha = await reservar(t, env);
  const nova = await reservar(t, env, { cliente: cliente(OUTRO) });
  const espiao = silenciar(t);
  let n = 0;
  const recusa = () => Response.json({ error: { message: 'rede em baixo' } }, { status: 500 });
  rede.stripe.falhas.expirar = () => (++n === 1 ? null : recusa());   // a 1.ª passa, a 2.ª não
  rede.stripe.falhas.ler = recusa;
  await assert.rejects(loja(env).anularPendentesDe('prato', 0, POR), /500|rede em baixo/);
  assert.equal(await estadoDe(env, nova), 'anulada');
  assert.equal(await reservada(env, nova), false);
  assert.equal(await estadoDe(env, velha), 'pendente');
  assert.equal(await reservada(env, velha), true);
  assert.deepEqual(assuntos(env), [`${OUTRO} | Anulada — ${nova.encomenda}`], 'só a anulada recebe o email');
  assert.ok(espiao.mock.calls.length > 0);
  // a repetição salta a anulada e acaba a outra
  delete rede.stripe.falhas.expirar;
  delete rede.stripe.falhas.ler;
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [velha.encomenda], pagas: [] });
  assert.equal(await estadoDe(env, velha), 'anulada');
});

test('Multibanco: o cancelamento falha e o PaymentIntent não está pago nem cancelado: atira e não anula', async (t) => {
  relogio(t);
  const env = cenario();
  silenciar(t);
  const x = await reservar(t, env, { pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco());
  rede.stripe.falhas.cancelar = () => Response.json({ error: { message: 'rede em baixo' } }, { status: 500 });
  await assert.rejects(loja(env).anularPendentesDe('prato', 0, POR), /não se cancelou/);
  assert.equal(await estadoDe(env, x), 'pendente');
  assert.equal(await reservada(env, x), true);
});

test('Multibanco: o cancelamento falha porque o PaymentIntent já foi pago: vem em pagas', async (t) => {
  relogio(t);
  const env = cenario();
  silenciar(t);
  const x = await reservar(t, env, { pagamento: 'multibanco' });
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  rede.stripe.pis.set('pi_mb', piMultibanco('pi_mb', { status: 'succeeded', next_action: null }));
  rede.stripe.falhas.cancelar = () => Response.json({ error: { message: 'já pago' } }, { status: 400 });
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [], pagas: [x.encomenda] });
  assert.equal(await estadoDe(env, x), 'pendente');
  assert.equal(await reservada(env, x), true);
});

test('um email que falha não desfaz a anulação nem atira, e fica registado', async (t) => {
  relogio(t);
  const env = cenario();
  const erros = silenciar(t);
  env.EMAIL.falhar = () => true;
  const x = await reservar(t, env);
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [x.encomenda], pagas: [] });
  const enc = await lerEncomenda(env, x.encomenda);
  assert.equal(enc.estado, 'anulada');
  assert.equal(enc.avisos.anulada.cliente, 'falhou');
  assert.ok(erros.mock.calls.some((c) => String(c.arguments[0]).includes('EMAIL NÃO ENVIADO')));
  assert.ok(!erros.mock.calls.some((c) => c.arguments.some((a) => String(a).includes(POR))), 'o endereço de quem está no painel nunca se regista');
});

test('a Stripe não fecha a sessão e esta continua aberta: atira, fica pendente com a reserva', async (t) => {
  relogio(t);
  const env = cenario();
  silenciar(t);
  const x = await reservar(t, env);
  rede.stripe.falhas.expirar = () => Response.json({ error: { message: 'rede em baixo' } }, { status: 500 });
  rede.stripe.sessoes.get(x.sessao).payment_intent = 'pi_qualquer';   // para só falhar pela sessão aberta
  await assert.rejects(loja(env).anularPendentesDe('prato', 0, POR), /continua aberta/);
  assert.equal(await estadoDe(env, x), 'pendente');
  assert.equal(await reservada(env, x), true);
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('a Stripe não fecha a sessão porque já expirou: a encomenda anula-se', async (t) => {
  relogio(t);
  const env = cenario();
  silenciar(t);
  const x = await reservar(t, env);
  rede.stripe.sessoes.get(x.sessao).status = 'expired';   // o expire recusa: só se fecham as abertas
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 0, POR), { anuladas: [x.encomenda], pagas: [] });
  assert.equal(await estadoDe(env, x), 'anulada');
  assert.equal(await reservada(env, x), false);
});

test('uma reserva cuja encomenda não tem sessão da Stripe fica a contar e salta-se', async (t) => {
  relogio(t);
  const env = cenario();
  const velha = await reservar(t, env);
  const nova = await reservar(t, env, { cliente: cliente(OUTRO) });
  await alterarEncomenda(env, nova.encomenda, (e) => { delete e.stripe.session_id; return {}; });
  const pedidos = rede.stripe.pedidos.length;
  assert.deepEqual(await loja(env).anularPendentesDe('prato', 1, POR), { anuladas: [velha.encomenda], pagas: [] });
  assert.equal(await estadoDe(env, nova), 'pendente');
  assert.equal(await reservada(env, nova), true);
  assert.equal(rede.stripe.pedidos.length, pedidos + 1, 'só a velha foi à Stripe (expirar)');
});

test('por: só texto, aparado e cortado aos 160 caracteres; senão «painel»', async (t) => {
  relogio(t);
  const env = cenario();
  const poresDe = async (por) => {
    const x = await reservar(t, env, { cliente: cliente(`p${Math.random().toString(36).slice(2, 8)}@exemplo.pt`) });
    await loja(env).anularPendentesDe('prato', 0, por);
    return (await lerEncomenda(env, x.encomenda)).historico.at(-1).por;
  };
  assert.equal(await poresDe(`  ${POR}  `), POR);
  assert.equal(await poresDe('a'.repeat(200)), 'a'.repeat(160));
  assert.equal(await poresDe({ email: POR }), 'painel');
  assert.equal(await poresDe(42), 'painel');
  assert.equal(await poresDe('   '), 'painel');
  assert.equal(await poresDe(undefined), 'painel');
});
