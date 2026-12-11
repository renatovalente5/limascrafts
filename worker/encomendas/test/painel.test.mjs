/* A lista e a ficha que o painel pede ao Worker (listarEncomendas, verEncomenda), e a entrada Loja que as expõe. A lista
   faz-se só dos metadados do KV; a ficha lê a encomenda de agora, sem a chave. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Loja } from '../loja.js';
import { listarEncomendas, verEncomenda, mudarNoPainel, POR_PAGINA } from '../painel.js';
import { criarEncomenda, gravarEncomenda, mudarEstado, novaChave, chaveKV, lerEncomenda } from '../encomenda.js';
import worker from '../index.js';
import { envFalso, clienteValido, pedidoValido, peca, redeFalsa, lojaDeEnsaio, painelFalso, PORTES, encomendar, livroDeEnsaio, lerLivro } from './ajuda.mjs';

const loja = (env) => new Loja({}, env);
const hora = (n) => new Date(Date.UTC(2026, 11, 10, 10, 0, n)).toISOString();

/* Uma encomenda gravada de verdade (o objeto copia os metadados para o KV), criada na hora `em`. */
async function nova(env, id, { em = hora(0), estado = 'pendente', entrega, cliente = {}, linhas = [{ id: 'prato', qtd: 1, opcao: null }], pecas } = {}) {
  const pedido = pedidoValido({ cliente: clienteValido(cliente), linhas, ...(entrega ? { entrega } : {}) });
  const todas = pecas || { pecas: Object.fromEntries(linhas.map((l) => [l.id, peca({ nome: l.id })])) };
  const enc = criarEncomenda({ id, chave: novaChave(), pedido, pecas: todas, contas: { subtotal: 1500, portes: 200, total: 1700 }, em });
  if (estado !== 'pendente') mudarEstado(enc, estado, { por: 'stripe', em });
  await gravarEncomenda(env, enc, { em });
  return enc;
}
const ids = (r) => r.encomendas.map((e) => e.id);

test('listar: as mais recentes primeiro, com o resumo dos metadados', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { em: hora(1), cliente: { nome: 'Ana Sousa', email: 'ana@exemplo.pt', telefone: '912 345 678' } });
  await nova(env, 'LC-20261210-BBBBBB', { em: hora(3), estado: 'paga' });
  await nova(env, 'LC-20261210-CCCCCC', { em: hora(2) });
  const r = await listarEncomendas(env);
  assert.deepEqual(ids(r), ['LC-20261210-BBBBBB', 'LC-20261210-CCCCCC', 'LC-20261210-AAAAAA']);
  assert.equal(r.total, 3);
  assert.equal(r.pagina, 1);
  assert.equal(r.paginas, 1);
  const a = r.encomendas[2];
  assert.deepEqual(a, {
    id: 'LC-20261210-AAAAAA', estado: 'pendente', entrega: 'envio', pagamento: 'mbway', total: 1700, criada: hora(1), actualizada_em: hora(1),
    nome: 'Ana Sousa', telefone: '912 345 678', email: 'ana@exemplo.pt', linhas: [{ nome: 'prato', qtd: 1 }], mais: 0,
  });
  assert.equal(r.encomendas[0].estado, 'paga');
});

test('listar: os estados [paga, pronta] deixam de fora as pendentes e as expiradas', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { em: hora(1), estado: 'paga' });
  await nova(env, 'LC-20261210-BBBBBB', { em: hora(2), estado: 'pronta' });
  await nova(env, 'LC-20261210-CCCCCC', { em: hora(3) });
  await nova(env, 'LC-20261210-DDDDDD', { em: hora(4), estado: 'expirou' });
  const r = await listarEncomendas(env, { estados: ['paga', 'pronta'] });
  assert.deepEqual(ids(r), ['LC-20261210-BBBBBB', 'LC-20261210-AAAAAA']);
  assert.equal(r.total, 2);
  assert.equal((await listarEncomendas(env, { estados: [] })).total, 4, 'uma lista vazia é «todas»');
  assert.equal((await listarEncomendas(env, { estados: ['nao-existe'] })).total, 4, 'só contam os estados conhecidos');
});

test('listar: procura pelo número, pelo nome sem acentos («joao» acha «João»), pelo email e por 3 algarismos do telefone', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { em: hora(1), cliente: { nome: 'João Pereira', email: 'jp@exemplo.pt', telefone: '911 222 333' } });
  await nova(env, 'LC-20261210-BBBBBB', { em: hora(2), cliente: { nome: 'Rita Alves', email: 'rita.alves@exemplo.pt', telefone: '966 777 888' } });
  assert.deepEqual(ids(await listarEncomendas(env, { q: 'bbbbbb' })), ['LC-20261210-BBBBBB']);
  assert.deepEqual(ids(await listarEncomendas(env, { q: 'JOAO' })), ['LC-20261210-AAAAAA']);
  assert.deepEqual(ids(await listarEncomendas(env, { q: 'rita.alves@' })), ['LC-20261210-BBBBBB']);
  assert.deepEqual(ids(await listarEncomendas(env, { q: '911 222' })), ['LC-20261210-AAAAAA']);
  assert.deepEqual(ids(await listarEncomendas(env, { q: '777' })), ['LC-20261210-BBBBBB']);
  assert.equal((await listarEncomendas(env, { q: 'zzzz' })).total, 0);
});

test('listar: 2 algarismos não procuram no telefone', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { cliente: { telefone: '911 222 333' } });
  assert.equal((await listarEncomendas(env, { q: '22' })).total, 0);
  assert.equal((await listarEncomendas(env, { q: '222' })).total, 1);
});

test('listar: 101 encomendas dão 2 páginas; a página 9 dá a última', async () => {
  const env = envFalso();
  // Gravadas direto no KV, só com metadados (é o que a lista lê): mais depressa que 101 objetos.
  for (let i = 0; i < 101; i++) {
    const id = `LC-20261210-${String(100000 + i)}`;
    await env.ORDERS.put(chaveKV(id), '{}', { metadata: { estado: 'paga', entrega: 'envio', pagamento: 'mbway', total: 1700, criada: hora(i), actualizada_em: hora(i), nome: 'N', telefone: '', email: '', linhas: [] } });
  }
  const p1 = await listarEncomendas(env, { pagina: 1 });
  assert.equal(POR_PAGINA, 100);
  assert.equal(p1.encomendas.length, 100);
  assert.equal(p1.paginas, 2);
  assert.equal(p1.total, 101);
  assert.equal(p1.encomendas[0].id, 'LC-20261210-100100', 'a mais recente primeiro');
  const p9 = await listarEncomendas(env, { pagina: 9 });
  assert.equal(p9.pagina, 2);
  assert.equal(p9.encomendas.length, 1);
  assert.equal(p9.encomendas[0].id, 'LC-20261210-100000');
  assert.equal((await listarEncomendas(env, { pagina: 0 })).pagina, 1);
});

test('listar: uma chave sem metadados dá { id, estado: null }', async () => {
  const env = envFalso();
  await env.ORDERS.put(chaveKV('LC-20261210-AAAAAA'), '{}');
  const r = await listarEncomendas(env);
  assert.deepEqual(r.encomendas, [{ id: 'LC-20261210-AAAAAA', estado: null }]);
  assert.equal((await listarEncomendas(env, { estados: ['paga'] })).total, 0);
});

test('listar: uma encomenda com 12 peças de nomes compridos traz as que cabem e «mais»', async () => {
  const env = envFalso();
  const linhas = Array.from({ length: 12 }, (_, i) => ({ id: `peca${i}`, qtd: 1, opcao: null }));
  const pecas = { pecas: Object.fromEntries(linhas.map((l, i) => [l.id, peca({ nome: `Peça artesanal com um nome muito comprido número ${i} para encher` })])) };
  await nova(env, 'LC-20261210-AAAAAA', { linhas, pecas, cliente: { nome: 'Maria da Conceição Figueiredo de Albuquerque e Sá Pereira', email: `${'a'.repeat(60)}@exemplo.pt` } });
  const [e] = (await listarEncomendas(env)).encomendas;
  assert.ok(e.linhas.length > 0 && e.linhas.length < 12);
  assert.equal(e.mais, 12 - e.linhas.length);
  assert.deepEqual(Object.keys(e.linhas[0]), ['nome', 'qtd']);
});

test('ver: a encomenda inteira, sem a chave; um id inválido ou que não existe dá null', async () => {
  const env = envFalso();
  const feita = await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  const r = await verEncomenda(env, 'LC-20261210-AAAAAA');
  assert.equal(r.id, 'LC-20261210-AAAAAA');
  assert.equal(r.estado, 'paga');
  assert.equal(r.cliente.email, 'ana.sousa@exemplo.pt');
  assert.ok(Array.isArray(r.historico));
  assert.ok(!('chave' in r), 'a chave nunca sai');
  assert.ok(!JSON.stringify(r).includes(feita.chave));
  assert.equal(await verEncomenda(env, 'LC-20261210-ZZZZZZ'), null);
  assert.equal(await verEncomenda(env, 'order:LC-20261210-AAAAAA'), null);
  assert.equal(await verEncomenda(env, '../x'), null);
  assert.equal(await verEncomenda(env, undefined), null);
});

test('a Loja responde aos dois métodos', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  const l = loja(env);
  const lista = await l.listarEncomendas({ estados: ['paga'] });
  assert.deepEqual(ids(lista), ['LC-20261210-AAAAAA']);
  assert.equal((await l.listarEncomendas()).total, 1);
  const f = await l.verEncomenda('LC-20261210-AAAAAA');
  assert.equal(f.id, 'LC-20261210-AAAAAA');
  assert.ok(!('chave' in f));
  assert.equal(await l.verEncomenda('x'), null);
});

/* ---------------------------------------------------------------- mudar o estado */

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });
const POR = 'clarisa@exemplo.pt';
const CLIENTE = 'ana.sousa@exemplo.pt';
const assuntos = (env) => env.EMAIL.enviados.map((m) => `${m.to} | ${m.subject}`);
const texto = (m) => `${m.html || ''} ${m.text || ''}`;
const MUDOU_O_MENOS = 'a encomenda fica como estava';

test('paga (envio) → enviada, com a nota do registo no email ao cliente e o por no histórico', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  const r = await loja(env).mudarEstado('LC-20261210-AAAAAA', { estado: 'enviada', de: 'paga', nota: 'CTT RR123456789PT', por: POR });
  assert.equal(r.ok, true);
  assert.equal(r.email, 'enviado');
  assert.equal(r.encomenda.estado, 'enviada');
  assert.ok(!('chave' in r.encomenda), 'a chave nunca sai');
  const enc = await lerEncomenda(env, 'LC-20261210-AAAAAA');
  const ultimo = enc.historico.at(-1);
  assert.deepEqual([ultimo.estado, ultimo.por, ultimo.nota], ['enviada', POR, 'CTT RR123456789PT']);
  assert.deepEqual(assuntos(env), [`${CLIENTE} | Enviada — LC-20261210-AAAAAA`]);
  assert.match(texto(env.EMAIL.enviados[0]), /RR123456789PT/);
});

test('paga (atelier) → pronta → entregue: o «Pronta» sai, o «Entregue» não manda nada', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga', entrega: 'atelier' });
  const a = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'pronta', de: 'paga', por: POR });
  assert.deepEqual([a.ok, a.email, a.encomenda.estado], [true, 'enviado', 'pronta']);
  assert.equal(env.EMAIL.enviados.length, 1);
  assert.match(texto(env.EMAIL.enviados[0]), /Combino consigo o dia por mensagem/);
  const b = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'entregue', de: 'pronta', por: POR });
  assert.deepEqual([b.ok, b.email, b.encomenda.estado], [true, null, 'entregue']);
  assert.equal(env.EMAIL.enviados.length, 1, 'o «Entregue» não manda email');
});

test('enviada numa encomenda do atelier: transicao, com a frase do razaoParaNao', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga', entrega: 'atelier' });
  const r = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'enviada', de: 'paga', por: POR });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'transicao');
  assert.match(r.erro, /Só uma encomenda que segue por envio se marca «enviada»/);
  assert.equal((await lerEncomenda(env, 'LC-20261210-AAAAAA')).estado, 'paga');
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('de diferente do estado de agora: mudou, com o estado, sem gravar nem mandar email', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'pronta', entrega: 'atelier' });
  const antes = await lerEncomenda(env, 'LC-20261210-AAAAAA');
  const r = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'entregue', de: 'paga', por: POR });
  assert.deepEqual(r, { ok: false, motivo: 'mudou', estado: 'pronta' });
  assert.deepEqual(await lerEncomenda(env, 'LC-20261210-AAAAAA'), antes, MUDOU_O_MENOS);
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('valores fora da lista e encomendas que não existem', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  const id = 'LC-20261210-AAAAAA';
  assert.deepEqual(await mudarNoPainel(env, id, { estado: 'paga', de: 'pendente', por: POR }), { ok: false, motivo: 'valor' });
  assert.deepEqual(await mudarNoPainel(env, id, { estado: 'reembolsada', de: 'paga', por: POR }), { ok: false, motivo: 'valor' });
  assert.deepEqual(await mudarNoPainel(env, id, { estado: 'enviada', de: 'xpto', por: POR }), { ok: false, motivo: 'valor' });
  assert.deepEqual(await mudarNoPainel(env, 'LC-20261210-ZZZZZZ', { estado: 'enviada', de: 'paga', por: POR }), { ok: false, motivo: 'nao-existe' });
  assert.deepEqual(await mudarNoPainel(env, '../x', { estado: 'enviada', de: 'paga', por: POR }), { ok: false, motivo: 'nao-existe' });
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('a nota e o por limpam-se: sem controlo, 300 caracteres, quebras de linha ficam; por vazio dá «painel»', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'enviada', de: 'paga', nota: `a\u0000b\u0007\nc${'x'.repeat(400)}`, por: '   ' });
  const u = (await lerEncomenda(env, 'LC-20261210-AAAAAA')).historico.at(-1);
  assert.equal(u.por, 'painel');
  assert.equal(u.nota.length, 300);
  assert.ok(u.nota.startsWith('ab\ncxxx'));
});

/* O cenário da Stripe e do livro, para as pendentes. */
function cenarioStripe() {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  return envFalso({ PAINEL: painelFalso({ pecas: { prato: peca({ maximo: 3 }) }, portes: PORTES }) });
}

test('pendente → anulada: fecha a página da Stripe, liberta a reserva e manda «não precisa de pagar»', async () => {
  const env = cenarioStripe();
  const x = await encomendar(worker, env);
  assert.ok((await lerLivro(env)).reservas[x.encomenda]);
  const r = await mudarNoPainel(env, x.encomenda, { estado: 'anulada', de: 'pendente', nota: 'Pediu-me para cancelar', por: POR });
  assert.equal(r.ok, true);
  assert.equal(r.email, 'enviado');
  assert.equal(r.encomenda.estado, 'anulada');
  assert.ok(!('chave' in r.encomenda));
  assert.equal(rede.stripe.sessoes.get(x.sessao).status, 'expired');
  assert.equal((await lerLivro(env)).reservas[x.encomenda], undefined);
  const ultimo = (await lerEncomenda(env, x.encomenda)).historico.at(-1);
  assert.deepEqual([ultimo.estado, ultimo.por, ultimo.nota], ['anulada', POR, 'Pediu-me para cancelar']);
  assert.equal(env.EMAIL.enviados.length, 1);
  assert.match(texto(env.EMAIL.enviados[0]), /não precisa de pagar/);
  assert.match(texto(env.EMAIL.enviados[0]), /Pediu-me para cancelar/);
});

test('pendente que a Stripe diz paga ao fechar: mudou, estado paga, sem «Anulada»', async () => {
  const env = cenarioStripe();
  const x = await encomendar(worker, env, { pagamento: 'cartao' });
  rede.stripe.completar(x.sessao, { paga: true, pi: 'pi_cartao' });
  const r = await mudarNoPainel(env, x.encomenda, { estado: 'anulada', de: 'pendente', por: POR });
  assert.deepEqual(r, { ok: false, motivo: 'mudou', estado: 'paga' });
  assert.equal((await lerEncomenda(env, x.encomenda)).estado, 'pendente', 'o webhook é que a põe paga');
  assert.equal(env.EMAIL.enviados.length, 0);
  assert.ok((await lerLivro(env)).reservas[x.encomenda], 'a reserva fica');
});

test('pendente sem página da Stripe: transicao, com a frase de esperar um minuto', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA');
  const r = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'anulada', de: 'pendente', por: POR });
  assert.deepEqual(r, { ok: false, motivo: 'transicao', erro: 'Esta encomenda ainda está a abrir a página de pagamento. Tenta daqui a um minuto.' });
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('paga → anulada: o email diz que vai devolver o valor, e o livro não se mexe', async () => {
  const env = cenarioStripe();
  const x = await encomendar(worker, env);
  await livroDeEnsaio(env).vender(x.encomenda, [{ peca: 'prato', qtd: 1 }]);
  const livro = await lerLivro(env);
  const enc = await lerEncomenda(env, x.encomenda);
  mudarEstado(enc, 'paga', { por: 'stripe' });
  await gravarEncomenda(env, enc);
  const r = await mudarNoPainel(env, x.encomenda, { estado: 'anulada', de: 'paga', por: POR });
  assert.deepEqual([r.ok, r.email, r.encomenda.estado], [true, 'enviado', 'anulada']);
  assert.match(texto(env.EMAIL.enviados[0]), /vou devolver-lhe o valor/);
  assert.deepEqual(await lerLivro(env), livro, 'o livro não se mexe');
  assert.equal(rede.stripe.reembolsos.length, 0, 'o dinheiro volta com «Reembolsar», não aqui');
});

test('o mesmo «anulada» pedido duas vezes: um email só', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  const a = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'anulada', de: 'paga', por: POR });
  assert.equal(a.email, 'enviado');
  const b = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'anulada', de: 'paga', por: POR });
  assert.deepEqual(b, { ok: false, motivo: 'mudou', estado: 'anulada' });
  assert.equal(env.EMAIL.enviados.length, 1);
});

test('o email que falha: a mudança fica, e vem email: «falhou»', async (t) => {
  t.mock.method(console, 'error', () => {});
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  env.EMAIL.falhar = () => true;
  const r = await mudarNoPainel(env, 'LC-20261210-AAAAAA', { estado: 'enviada', de: 'paga', por: POR });
  assert.deepEqual([r.ok, r.email, r.encomenda.estado], [true, 'falhou', 'enviada']);
  assert.equal((await lerEncomenda(env, 'LC-20261210-AAAAAA')).estado, 'enviada');
});

test('a Loja.mudarEstado só chama o mudarNoPainel', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', { estado: 'paga' });
  const r = await loja(env).mudarEstado('LC-20261210-AAAAAA', { estado: 'enviada', de: 'paga', por: POR });
  assert.equal(r.ok, true);
  assert.deepEqual(await loja(env).mudarEstado('LC-20261210-AAAAAA', null), { ok: false, motivo: 'valor' });
});
