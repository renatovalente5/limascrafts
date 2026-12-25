import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RE_ID, ESTADOS, novoId, novaChave, iguais, idLivre, criarEncomenda, mudarEstado, anotarHistorico, foiPaga, razaoParaNao,
  lerEncomenda, gravarEncomenda, alterarEncomenda, Conflito, vistaPublica, chaveKV, metadadosDe,
} from '../encomenda.js';
import { envFalso, clienteValido, peca, PORTES, HEAD_FALSO } from './ajuda.mjs';

const EM = '2026-12-10T10:00:00.000Z';
const pecas = (sobre = {}) => ({ head: HEAD_FALSO, pecas: { prato: peca({ preco: 12.5 }), ...sobre }, portes: PORTES });
const contas = { pagavel: true, subtotal: 2500, portes: 500, total: 3000, portesInfo: {} };
const pedidoDe = (sobre = {}) => ({
  lingua: 'pt', linhas: [{ id: 'prato', qtd: 2, opcao: null }], entrega: 'envio', zona: 'pt', pagamento: 'mbway',
  cliente: clienteValido({ pais: 'PT' }), notas: 'Deixar à porta', totalCents: 3000, ...sobre,
});
const nova = (env, sobre = {}) => criarEncomenda({ id: 'LC-20261210-AAAAAA', chave: novaChave(), pedido: pedidoDe(sobre.pedido), pecas: pecas(), contas, em: EM });

test('os ids: LC-AAAAMMDD-XXXXXX e uma chave de 20 caracteres', async () => {
  const id = novoId('2026-12-10');
  assert.match(id, RE_ID);
  assert.ok(id.startsWith('LC-20261210-'));
  assert.equal(novaChave().length, 20);
  assert.notEqual(novaChave(), novaChave());
  assert.ok(iguais('abc', 'abc'));
  assert.ok(!iguais('abc', 'abd') && !iguais('abc', 'ab') && !iguais(undefined, 'a'));
  assert.doesNotMatch('CC-20261210-AAAAAA', RE_ID);
  assert.match(await idLivre(envFalso(), '2026-12-10'), RE_ID);
});

test('a encomenda guarda a língua, a zona e o país, e os valores em cêntimos', () => {
  const enc = nova();
  assert.deepEqual(enc, {
    v: 1, id: 'LC-20261210-AAAAAA', chave: enc.chave, estado: 'pendente', lingua: 'pt', entrega: 'envio', zona: 'pt', pais: 'PT',
    pagamento: 'mbway', cliente: clienteValido({ pais: 'PT' }), notas: 'Deixar à porta',
    linhas: [{ id: 'prato', nome: 'Prato', qtd: 2, preco: 1250, peso: 300, opcao: null }],
    subtotal: 2500, portes: 500, total: 3000, criada: EM,
    historico: [{ em: EM, estado: 'pendente', por: 'site' }], avisos: {}, stripe: {}, verificacao: null,
  });
  const atelier = criarEncomenda({ id: 'LC-20261210-BBBBBB', chave: 'x', pedido: pedidoDe({ entrega: 'atelier', zona: null, cliente: clienteValido({ pais: null }) }), pecas: pecas(), contas, em: EM });
  assert.equal(atelier.pais, null);
  assert.equal(atelier.entrega, 'atelier');
});

test('em inglês, o nome de cada linha é o nome_en', () => {
  const p = pecas({ copo: peca({ nome: 'Copo', nome_en: undefined }) });
  const pedido = pedidoDe({ lingua: 'en', linhas: [{ id: 'prato', qtd: 1, opcao: null }, { id: 'copo', qtd: 1, opcao: null }] });
  const enc = criarEncomenda({ id: 'LC-20261210-AAAAAA', chave: 'x', pedido, pecas: p, contas, em: EM });
  assert.deepEqual(enc.linhas.map((l) => l.nome), ['Plate', 'Copo']);
  assert.equal(nova().linhas[0].nome, 'Prato');
});

test('as transições: pronta e entregue só no atelier, enviada só no envio', () => {
  const de = (entrega, estado) => ({ entrega, estado });
  assert.equal(razaoParaNao(de('atelier', 'paga'), 'pronta'), null);
  assert.equal(razaoParaNao(de('atelier', 'pronta'), 'entregue'), null);
  assert.equal(razaoParaNao(de('atelier', 'paga'), 'entregue'), null);
  assert.match(razaoParaNao(de('envio', 'paga'), 'pronta'), /ateliê/);
  assert.match(razaoParaNao(de('envio', 'paga'), 'entregue'), /ateliê/);
  assert.equal(razaoParaNao(de('envio', 'paga'), 'enviada'), null);
  assert.match(razaoParaNao(de('atelier', 'paga'), 'enviada'), /envio/);
  assert.equal(razaoParaNao(de('envio', 'pendente'), 'paga'), null);
  assert.equal(razaoParaNao(de('envio', 'paga'), 'paga'), 'A encomenda já está «paga».');
  assert.equal(razaoParaNao(de('envio', 'pendente'), 'enviada'), 'De «pendente» só se passa a «paga», «anulada».');
  assert.equal(razaoParaNao(de('envio', 'entregue'), 'anulada'), 'Uma encomenda «entregue» não muda mais de estado.');
  assert.equal(razaoParaNao(de('envio', 'paga'), 'levantada'), 'Esse estado não existe.');
  assert.equal(ESTADOS.length, 9);
});

test('um pagamento atrasado nunca rebaixa um estado', () => {
  const enc = nova();
  assert.equal(foiPaga(enc), false);
  mudarEstado(enc, 'paga', { por: 'stripe', em: EM });
  mudarEstado(enc, 'enviada', { por: 'painel', nota: 'CTT', em: EM });
  // o webhook atrasado já não passa: de «enviada» só se anula
  assert.equal(razaoParaNao(enc, 'paga'), 'De «enviada» só se passa a «anulada».');
  assert.equal(enc.estado, 'enviada');
  assert.ok(foiPaga(enc));
  assert.deepEqual(enc.historico.at(-1), { em: EM, estado: 'enviada', por: 'painel', nota: 'CTT' });
  const anulada = mudarEstado(nova(), 'anulada', { por: 'painel', em: EM });
  assert.equal(foiPaga(anulada), false);
  assert.equal(razaoParaNao(anulada, 'paga'), 'Uma encomenda «anulada» não muda mais de estado.');
});

// a peça (id e opção) vai na vista: o «Pagar de outra forma» da página da encomenda põe-na outra vez no pedido
test('a vista pública não leva nome, email, telefone, morada nem notas', () => {
  const enc = nova();
  enc.stripe = { multibanco: { entidade: '12345', referencia: '123 456 789', valor: 3000, validade: 1800600000, url: 'https://payments.stripe.com/multibanco/voucher/x' } };
  const v = vistaPublica(enc);
  assert.deepEqual(v, {
    id: enc.id, estado: 'pendente', lingua: 'pt', entrega: 'envio',
    linhas: [{ id: 'prato', opcao: null, nome: 'Prato', qtd: 2, preco: 1250 }], subtotal: 2500, portes: 500, total: 3000,
    multibanco: { entidade: '12345', referencia: '123 456 789', valor: 3000, validade: 1800600000, url: 'https://payments.stripe.com/multibanco/voucher/x' },
  });
  const texto = JSON.stringify(v);
  for (const segredo of ['Ana', 'ana.sousa', '912', 'Rua das Flores', '2735', 'Agualva', 'Deixar à porta', '123456789', enc.chave]) {
    assert.ok(!texto.includes(segredo), segredo);
  }
  // sem o url, vai null; só com o bloco, e só enquanto pendente
  enc.stripe.multibanco.url = null;
  assert.equal(vistaPublica(enc).multibanco.url, null);
  assert.equal('multibanco' in vistaPublica(nova()), false);
  mudarEstado(enc, 'paga', { por: 'stripe', em: EM });
  assert.equal('multibanco' in vistaPublica(enc), false);
  mudarEstado(enc, 'expirou', { por: 'stripe', em: EM });
  assert.equal('multibanco' in vistaPublica(enc), false);
});

test('gravar com a versão errada dá Conflito; alterarEncomenda tenta outra vez', async () => {
  const env = envFalso();
  const enc = nova();
  await gravarEncomenda(env, enc, { em: EM });
  assert.equal(enc.versao, 1);
  const lida = await lerEncomenda(env, enc.id);
  assert.equal(lida.versao, 1);
  // o KV recebe a cópia, com os metadados
  const kv = env.ORDERS.dados.get(chaveKV(enc.id));
  assert.equal(JSON.parse(kv.valor).versao, 1);
  assert.equal(kv.metadata.estado, 'pendente');
  // uma versão velha: Conflito, e nada muda
  const velha = { ...lida, versao: 0, estado: 'anulada' };
  await assert.rejects(() => gravarEncomenda(env, velha), (e) => e instanceof Conflito);
  assert.equal((await lerEncomenda(env, enc.id)).estado, 'pendente');
  // uma escrita entra a meio: a 1.ª gravação conflita, o fn repete-se e vê a nova
  let uma = true;
  let corridas = 0;
  env.ENCOMENDA.antes = async (id, corpo) => {
    if (!uma || corpo.op !== 'gravar' || corpo.enc.estado !== 'anulada') return;
    uma = false;
    await alterarEncomenda(env, enc.id, (e) => { mudarEstado(e, 'paga', { por: 'stripe' }); });
  };
  const r = await alterarEncomenda(env, enc.id, (e) => { corridas++; mudarEstado(e, 'anulada', { por: 'painel' }); });
  assert.equal(corridas, 2);
  assert.equal(r.enc.estado, 'anulada');
  assert.deepEqual((await lerEncomenda(env, enc.id)).historico.map((h) => h.estado), ['pendente', 'paga', 'anulada']);
  // parar não grava; uma encomenda que não existe devolve null
  assert.deepEqual(await alterarEncomenda(env, 'LC-20261210-ZZZZZZ', () => {}), { enc: null });
  const antes = (await lerEncomenda(env, enc.id)).versao;
  await alterarEncomenda(env, enc.id, () => ({ parar: true }));
  assert.equal((await lerEncomenda(env, enc.id)).versao, antes);
});

test('os metadados do KV cabem em 1 024 bytes, mesmo com muitas linhas', () => {
  const enc = nova();
  enc.linhas = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, nome: 'Peça de cerâmica com nome comprido ã', qtd: 1, preco: 100, peso: 10, opcao: null }));
  const m = metadadosDe(enc);
  assert.ok(new TextEncoder().encode(JSON.stringify(m)).length <= 1024);
  assert.ok(m.mais > 0);
  assert.equal(m.linhas.length + m.mais, 40);
});

test('os metadados levam a peça de cada linha (é por ela que a lista do painel mostra a fotografia)', () => {
  const enc = nova();
  enc.linhas = [{ id: 'castical-casinha-2', nome: 'Castiçal casinha', qtd: 2, preco: 1800, peso: 300, opcao: null }];
  assert.deepEqual(metadadosDe(enc).linhas, [['Castiçal casinha', 2, 'castical-casinha-2']]);
});

test('anotarHistorico: uma linha com o estado de agora, sem o mudar', () => {
  const enc = nova();
  const antes = enc.estado;
  anotarHistorico(enc, { por: 'stripe', nota: 'Reembolso parcial: 5,00 €', em: EM });
  assert.equal(enc.estado, antes);
  assert.deepEqual(enc.historico.at(-1), { em: EM, estado: antes, por: 'stripe', nota: 'Reembolso parcial: 5,00 €' });
  assert.equal(enc.historico.length, 2);
});
