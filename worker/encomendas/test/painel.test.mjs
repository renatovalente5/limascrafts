/* A lista e a ficha que o painel pede ao Worker (listarEncomendas, verEncomenda), todas de uma vez (exportarEncomendas),
   e a entrada Loja que as expõe. A lista faz-se só dos metadados do KV; a ficha lê a encomenda de agora, sem a chave. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Loja } from '../loja.js';
import { listarEncomendas, verEncomenda, mudarNoPainel, reembolsarNoPainel, porDevolver, POR_PAGINA } from '../painel.js';
import { criarEncomenda, gravarEncomenda, alterarEncomenda, mudarEstado, novaChave, chaveKV, lerEncomenda } from '../encomenda.js';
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
    nome: 'Ana Sousa', telefone: '912 345 678', email: 'ana@exemplo.pt', linhas: [{ nome: 'prato', qtd: 1, id: 'prato' }], mais: 0,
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
  assert.deepEqual(Object.keys(e.linhas[0]), ['nome', 'qtd', 'id']);
  assert.equal(e.linhas[0].id, 'peca0');
});

test('listar: uma encomenda antiga, com as linhas só com o nome e a quantidade, continua a ler-se', async () => {
  const env = envFalso();
  await env.ORDERS.put(chaveKV('LC-20261210-AAAAAA'), '{}', { metadata: { estado: 'paga', entrega: 'envio', pagamento: 'mbway', total: 1700, criada: hora(0), actualizada_em: hora(0), nome: 'N', telefone: '', email: '', linhas: [['Prato', 2]] } });
  assert.deepEqual((await listarEncomendas(env)).encomendas[0].linhas, [{ nome: 'Prato', qtd: 2 }]);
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

/* ---------------------------------------------------------------- todas, para o ficheiro («Descarregar todas») */

test('exportar: todas, inteiras e como estão agora, 40 de cada vez, e nunca a chave', async () => {
  const env = envFalso();
  for (let i = 0; i < 85; i++) await nova(env, `LC-20261210-${100000 + i}`, { em: hora(i), cliente: { nome: `Conceição ${i}` } });
  // A cópia desta no KV ficou para trás (leva até um minuto): vale a do objeto.
  const id = 'LC-20261210-100003';
  const deAntes = await env.ORDERS.get(chaveKV(id));
  await alterarEncomenda(env, id, (x) => { mudarEstado(x, 'paga', { por: 'stripe' }); });
  await env.ORDERS.put(chaveKV(id), deAntes);
  const partes = [];
  let cursor;
  do {
    const r = await loja(env).exportarEncomendas(cursor);
    partes.push(r.encomendas);
    cursor = r.cursor;
  } while (cursor);
  assert.equal(cursor, null, 'acabaram');
  assert.deepEqual(partes.map((p) => p.length), [40, 40, 5]);
  const todas = partes.flat();
  assert.equal(new Set(todas.map((e) => e.id)).size, 85);
  assert.equal(todas.find((e) => e.id === id).estado, 'paga');
  for (const e of todas) assert.deepEqual(e, await verEncomenda(env, e.id), 'cada uma é a da ficha: inteira, e sem a chave');
});

test('exportar: uma que se apagou entre a lista e a leitura salta-se', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', {});
  await env.ORDERS.put(chaveKV('LC-20261210-BBBBBB'), '');
  assert.deepEqual(ids(await loja(env).exportarEncomendas()), ['LC-20261210-AAAAAA']);
  assert.deepEqual(await loja(envFalso()).exportarEncomendas(), { encomendas: [], cursor: null }, 'sem nenhuma');
});

test('exportar: uma que não se lê deita a parte toda abaixo (nunca um ficheiro com encomendas a menos), e o erro só diz o número', async () => {
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA', {});
  await env.ORDERS.put(chaveKV('LC-20261210-BBBBBB'), '{"cliente":{"nome":Rita Alves}}');
  await assert.rejects(loja(env).exportarEncomendas(), (e) => {
    assert.match(e.message, /LC-20261210-BBBBBB/);
    assert.doesNotMatch(e.message, /Rita|Alves|cliente/);
    return true;
  });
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

/* ---------------------------------------------------------------- reembolsar */

const ID_R = 'LC-20261210-RRRRRR';
/* Uma encomenda que a Stripe confirmou como paga (1 700 cêntimos), com o que já foi devolvido. */
async function paga(env, { devolvido = 0, estado = 'paga', pi = 'pi_teste_1', pagoEm = hora(5) } = {}) {
  const enc = await nova(env, ID_R, { estado });
  enc.stripe = { ...(enc.stripe || {}), ...(pagoEm ? { pago_em: pagoEm } : {}), ...(pi ? { payment_intent: pi } : {}), ...(devolvido ? { reembolsado_cents: devolvido } : {}) };
  await gravarEncomenda(env, enc);
  return enc;
}
const RECUSA_SEM_STRIPE = 'Esta encomenda não foi paga pela Stripe: não há nada a devolver.';

test('reembolsar uma paga: POST /v1/refunds com o payment_intent e a Idempotency-Key reembolso-LC-…-0-0', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  const r = await reembolsarNoPainel(env, ID_R, { por: POR });
  assert.equal(r.ok, true);
  assert.ok(!('chave' in r.encomenda));
  assert.equal(r.encomenda.estado, 'paga', 'o estado só muda no webhook');
  const p = rede.stripe.pedidos.filter((x) => x.caminho === '/refunds');
  assert.equal(p.length, 1);
  assert.equal(p[0].metodo, 'POST');
  assert.equal(p[0].idem, `reembolso-${ID_R}-0-0`);
  assert.equal(p[0].params.get('payment_intent'), 'pi_teste_1');
  assert.equal(p[0].params.get('reason'), 'requested_by_customer');
  assert.equal(p[0].params.get('metadata[encomenda]'), ID_R);
  const enc = await lerEncomenda(env, ID_R);
  const re = enc.stripe.reembolso;
  assert.deepEqual([re.id, re.estado, re.valor_cents, re.devolvido_antes, re.por], [rede.stripe.reembolsos[0].id, 'succeeded', 1700, 0, POR]);
  assert.ok(re.pedido_em);
  const h = enc.historico.at(-1);
  assert.equal(h.nota, 'Reembolso de 17,00 € pedido à Stripe.');
  assert.equal(h.por, POR);
  assert.equal(h.estado, 'paga');
});

test('dois pedidos seguidos levam a mesma Idempotency-Key', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  await reembolsarNoPainel(env, ID_R, { por: POR });
  await reembolsarNoPainel(env, ID_R, { por: POR });
  const chaves = rede.stripe.pedidos.filter((x) => x.caminho === '/refunds').map((x) => x.idem);
  assert.deepEqual(chaves, [`reembolso-${ID_R}-0-0`, `reembolso-${ID_R}-0-0`]);
  assert.equal(rede.stripe.reembolsos.length, 1);
});

test('depois de um reembolso parcial de 5 €, devolve o resto, com a chave reembolso-LC-…-500-0', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await paga(env, { devolvido: 500 });
  const r = await reembolsarNoPainel(env, ID_R, { por: POR });
  assert.equal(r.ok, true);
  assert.equal(rede.stripe.pedidos.find((x) => x.caminho === '/refunds').idem, `reembolso-${ID_R}-500-0`);
  const enc = await lerEncomenda(env, ID_R);
  assert.deepEqual([enc.stripe.reembolso.valor_cents, enc.stripe.reembolso.devolvido_antes], [1200, 500]);
  assert.equal(enc.historico.at(-1).nota, 'Reembolso de 12,00 € pedido à Stripe.');
  assert.equal(porDevolver(enc), 1200, 'o que a Stripe devolveu só se soma no webhook');
});

test('uma pendente, ou uma sem pago_em: recusado, sem chamar a Stripe', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await nova(env, 'LC-20261210-AAAAAA');
  assert.deepEqual(await reembolsarNoPainel(env, 'LC-20261210-AAAAAA', { por: POR }), { ok: false, motivo: 'recusado', erro: RECUSA_SEM_STRIPE });
  await paga(env, { pagoEm: null });
  assert.deepEqual(await reembolsarNoPainel(env, ID_R, { por: POR }), { ok: false, motivo: 'recusado', erro: RECUSA_SEM_STRIPE });
  const env2 = envFalso();
  await paga(env2, { pi: null });
  assert.deepEqual(await reembolsarNoPainel(env2, ID_R, { por: POR }), { ok: false, motivo: 'recusado', erro: RECUSA_SEM_STRIPE });
  assert.deepEqual(await reembolsarNoPainel(env, 'LC-20261210-ZZZZZZ', { por: POR }), { ok: false, motivo: 'nao-existe' });
  assert.equal(rede.stripe.pedidos.length, 0);
});

test('já reembolsada: recusado', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await paga(env, { estado: 'reembolsada', devolvido: 1700 });
  assert.deepEqual(await reembolsarNoPainel(env, ID_R, { por: POR }), { ok: false, motivo: 'recusado', erro: 'Esta encomenda já foi reembolsada.' });
  const env2 = envFalso();
  await paga(env2, { devolvido: 1700 });
  assert.deepEqual(await reembolsarNoPainel(env2, ID_R, { por: POR }), { ok: false, motivo: 'recusado', erro: 'Esta encomenda já foi reembolsada.' });
  assert.equal(rede.stripe.pedidos.length, 0);
});

test('a Stripe a dizer 403: a frase da permissão', async (t) => {
  t.mock.method(console, 'error', () => {});
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  rede.stripe.falhas.reembolso = () => Response.json({ error: { message: 'The provided key does not have the required permissions.' } }, { status: 403 });
  const r = await reembolsarNoPainel(env, ID_R, { por: POR });
  assert.deepEqual(r, { ok: false, motivo: 'recusado', erro: 'A Stripe não deixou: a chave da loja não tem a permissão dos reembolsos. Fala com o Renato.' });
  rede.stripe.falhas.reembolso = () => Response.json({ error: { message: 'This key lacks permission to create refunds.' } }, { status: 400 });
  assert.equal((await reembolsarNoPainel(env, ID_R, { por: POR })).erro, 'A Stripe não deixou: a chave da loja não tem a permissão dos reembolsos. Fala com o Renato.');
  assert.equal((await lerEncomenda(env, ID_R)).stripe.reembolso, undefined, 'nada fica gravado');
});

test('outra recusa da Stripe: a mensagem dela, até 200 caracteres', async (t) => {
  t.mock.method(console, 'error', () => {});
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  rede.stripe.falhas.reembolso = () => Response.json({ error: { message: 'x'.repeat(300) } }, { status: 400 });
  const r = await reembolsarNoPainel(env, ID_R, { por: POR });
  assert.deepEqual(r, { ok: false, motivo: 'recusado', erro: `A Stripe recusou o reembolso: ${'x'.repeat(200)}` });
});

test('um reembolso que a Stripe devolve como failed é recusa e não fica registado', async (t) => {
  const erros = t.mock.method(console, 'error', () => {});
  const RECUSA_FALHOU = 'A Stripe não conseguiu fazer o reembolso. Fala com o Renato.';
  for (const estado of ['failed', 'canceled']) {
    rede = redeFalsa();
    const env = envFalso();
    await paga(env);
    const antes = (await lerEncomenda(env, ID_R)).historico.length;
    rede.stripe.estadoReembolso = estado;
    const r = await reembolsarNoPainel(env, ID_R, { por: POR });
    assert.deepEqual(r, { ok: false, motivo: 'recusado', erro: RECUSA_FALHOU }, estado);
    const enc = await lerEncomenda(env, ID_R);
    assert.equal(enc.stripe.reembolso, undefined, `${estado}: nada fica gravado`);
    assert.equal(enc.historico.length, antes, `${estado}: sem nota no histórico`);
    const ultimo = erros.mock.calls.at(-1).arguments;
    assert.ok(ultimo.includes(ID_R) && ultimo.includes(estado), `${estado}: o registo diz o número e o estado`);
    assert.ok(!JSON.stringify(ultimo).includes('pi_teste_1') && !JSON.stringify(ultimo).includes(POR), `${estado}: e mais nada`);
    rede.repor();
  }
  rede = null;
  // Os outros estados ficam como estavam: gravados, com o estado que a Stripe deu.
  for (const estado of ['pending', 'requires_action']) {
    rede = redeFalsa();
    const env = envFalso();
    await paga(env);
    rede.stripe.estadoReembolso = estado;
    assert.equal((await reembolsarNoPainel(env, ID_R, { por: POR })).ok, true, estado);
    assert.equal((await lerEncomenda(env, ID_R)).stripe.reembolso.estado, estado);
    rede.repor();
  }
  rede = null;
});

/* A Stripe repete durante um dia a primeira resposta de cada Idempotency-Key, também um erro: a chave conta as falhas. */
const SEM_SALDO = 'O saldo da tua conta da Stripe não chega para devolver 17,00 €. Tenta outra vez depois da próxima venda, ou devolve o dinheiro de outra forma.';
const SEM_RESPOSTA = 'A Stripe não respondeu, e não se sabe se o reembolso ficou feito. Se daqui a um minuto a encomenda não disser «Dinheiro devolvido», tenta outra vez.';
const recusaDaStripe = (message, status = 400, code) => () => Response.json({ error: { message, code } }, { status });

test('o reembolso que falhou à primeira tenta-se outra vez, e faz-se', async (t) => {
  t.mock.method(console, 'error', () => {});
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  // com levantamentos todos os dias, o saldo da Stripe pode não chegar; depois da venda seguinte, já chega
  rede.stripe.falhas.reembolso = recusaDaStripe('Insufficient funds in your Stripe balance.');
  assert.deepEqual(await reembolsarNoPainel(env, ID_R, { por: POR }), { ok: false, motivo: 'recusado', erro: SEM_SALDO });
  rede.stripe.falhas.reembolso = null;
  const r = await reembolsarNoPainel(env, ID_R, { por: POR });
  assert.equal(r.ok, true, r.erro);
  assert.equal(r.encomenda.stripe.reembolso.valor_cents, 1700);
  assert.equal(rede.stripe.reembolsos.length, 1);
});

test('um reembolso aceite já falhado, por falta de saldo: diz-se porquê, e pode pedir-se outra vez', async (t) => {
  t.mock.method(console, 'error', () => {});
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  Object.assign(rede.stripe, { estadoReembolso: 'failed', razaoReembolso: 'insufficient_funds' });
  assert.deepEqual(await reembolsarNoPainel(env, ID_R, { por: POR }), { ok: false, motivo: 'recusado', erro: SEM_SALDO });
  Object.assign(rede.stripe, { estadoReembolso: 'pending', razaoReembolso: null });
  const r = await reembolsarNoPainel(env, ID_R, { por: POR });
  assert.equal(r.ok, true, r.erro);
  assert.equal(r.encomenda.stripe.reembolso.estado, 'pending');
});

test('um erro da Stripe que afinal devolveu o dinheiro: não se devolve duas vezes, e o painel di-lo', async (t) => {
  t.mock.method(console, 'error', () => {});
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  rede.stripe.falhas.reembolso = () => { rede.stripe.devolver('pi_teste_1'); return recusaDaStripe('An unknown error occurred', 500)(); };
  assert.equal((await reembolsarNoPainel(env, ID_R, { por: POR })).erro, SEM_RESPOSTA);
  rede.stripe.falhas.reembolso = null;
  assert.equal((await reembolsarNoPainel(env, ID_R, { por: POR })).erro, 'A Stripe diz que já devolveu este dinheiro. Confirma no pagamento, na Stripe, antes de o devolveres de outra forma.');
  assert.equal(rede.stripe.reembolsos.length, 1);
});

test('o mesmo pedido ainda a meio na Stripe (409): também não se sabe se ficou feito', async (t) => {
  t.mock.method(console, 'error', () => {});
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  rede.stripe.falhas.reembolso = recusaDaStripe('There is currently another in-progress request using this Idempotent Key.', 409);
  assert.equal((await reembolsarNoPainel(env, ID_R, { por: POR })).erro, SEM_RESPOSTA);
});

test('a ligação cai depois de a Stripe devolver: atira, e o pedido seguinte é o mesmo (devolve-se uma vez)', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  const responder = rede.stripe.responder;
  rede.stripe.responder = async (...pedido) => { await responder(...pedido); throw new TypeError('a ligação caiu'); };
  await assert.rejects(reembolsarNoPainel(env, ID_R, { por: POR }), /a ligação caiu/);
  rede.stripe.responder = responder;
  const r = await reembolsarNoPainel(env, ID_R, { por: POR });
  assert.equal(r.ok, true, r.erro);
  assert.equal(rede.stripe.reembolsos.length, 1);
});

test('a Loja.reembolsar só chama o reembolsarNoPainel', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await paga(env);
  assert.equal((await loja(env).reembolsar(ID_R, { por: POR })).ok, true);
  assert.deepEqual(await loja(env).reembolsar('LC-20261210-ZZZZZZ', null), { ok: false, motivo: 'nao-existe' });
});
