/* A lista e a ficha que o painel pede ao Worker (listarEncomendas, verEncomenda), e a entrada Loja que as expõe. A lista
   faz-se só dos metadados do KV; a ficha lê a encomenda de agora, sem a chave. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Loja } from '../loja.js';
import { listarEncomendas, verEncomenda, POR_PAGINA } from '../painel.js';
import { criarEncomenda, gravarEncomenda, mudarEstado, novaChave, chaveKV } from '../encomenda.js';
import { envFalso, clienteValido, pedidoValido, peca } from './ajuda.mjs';

const loja = (env) => new Loja({}, env);
const hora = (n) => new Date(Date.UTC(2026, 11, 10, 10, 0, n)).toISOString();

/* Uma encomenda gravada de verdade (o objeto copia os metadados para o KV), criada na hora `em`. */
async function nova(env, id, { em = hora(0), estado = 'pendente', cliente = {}, linhas = [{ id: 'prato', qtd: 1, opcao: null }], pecas } = {}) {
  const pedido = pedidoValido({ cliente: clienteValido(cliente), linhas });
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
