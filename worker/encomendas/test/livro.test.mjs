import { test } from 'node:test';
import assert from 'node:assert/strict';
import { envFalso, livroDeEnsaio } from './ajuda.mjs';
import { livroDe } from '../objecto.js';

const A = 'LC-20261210-AAAAAA';
const B = 'LC-20261210-BBBBBB';
const C = 'LC-20261210-CCCCCC';
const r = (encomenda, linhas, noMain, extra = {}) =>
  ({ encomenda, linhas, noMain, ate: Date.now() + 35 * 60e3, metodo: 'cartao', email: 'e1', ...extra });

test('livroDe(env) é um só para a loja, na jurisdição da UE', async () => {
  const env = envFalso();
  assert.equal((await livroDe(env).reservar(r(A, [{ peca: 'prato', qtd: 1 }], { prato: 1 }))).ok, true);
  assert.equal((await livroDe(env).reservar(r(B, [{ peca: 'prato', qtd: 1 }], { prato: 1 }))).motivo, 'reservada');
  assert.deepEqual([...env.STOCK.instancias.keys()], ['loja']);
});

test('duas reservas da mesma peça única ao mesmo tempo: só uma passa', async () => {
  const livro = livroDeEnsaio();
  const [a, b] = await Promise.all([
    livro.reservar(r(A, [{ peca: 'prato', qtd: 1 }], { prato: 1 })),
    livro.reservar(r(B, [{ peca: 'prato', qtd: 1 }], { prato: 1 })),
  ]);
  assert.deepEqual([a.ok, b.ok].sort(), [false, true]);
  assert.equal((a.ok ? b : a).motivo, 'reservada');
});

test('uma quantidade de 3 com 2 reservadas: só 1 passa', async () => {
  const livro = livroDeEnsaio();
  assert.equal((await livro.reservar(r(A, [{ peca: 'tacas', qtd: 2 }], { tacas: 3 }))).ok, true);
  assert.equal((await livro.reservar(r(B, [{ peca: 'tacas', qtd: 2 }], { tacas: 3 }))).motivo, 'reservada');
  assert.equal((await livro.reservar(r(C, [{ peca: 'tacas', qtd: 1 }], { tacas: 3 }))).ok, true);
});

test('reservar é tudo ou nada', async () => {
  const livro = livroDeEnsaio();
  const noMain = { livre: 1, ocupada: 1 };
  assert.equal((await livro.reservar(r(A, [{ peca: 'ocupada', qtd: 1 }], noMain))).ok, true);
  const falha = await livro.reservar(r(B, [{ peca: 'livre', qtd: 1 }, { peca: 'ocupada', qtd: 1 }], noMain));
  assert.equal(falha.ok, false);
  assert.equal(falha.peca, 'ocupada');
  assert.equal((await livro.reservar(r(C, [{ peca: 'livre', qtd: 1 }], noMain))).ok, true);
});

test('as linhas da mesma peça somam-se', async () => {
  const livro = livroDeEnsaio();
  const falha = await livro.reservar(r(A, [{ peca: 'tacas', qtd: 2 }, { peca: 'tacas', qtd: 1 }], { tacas: 2 }));
  assert.deepEqual(falha, { ok: false, motivo: 'esgotada', peca: 'tacas' });
});

test('uma reserva fora de prazo continua a bloquear até alguém a libertar', async () => {
  const livro = livroDeEnsaio();
  const passado = Date.now() - 60e3;
  assert.equal((await livro.reservar(r(A, [{ peca: 'prato', qtd: 1 }], { prato: 1 }, { ate: passado }))).ok, true);
  const seguinte = await livro.reservar(r(B, [{ peca: 'prato', qtd: 1 }], { prato: 1 }));
  assert.deepEqual(seguinte, { ok: false, motivo: 'reservada', peca: 'prato', ate: passado });
  await livro.libertar(A);
  assert.equal((await livro.reservar(r(B, [{ peca: 'prato', qtd: 1 }], { prato: 1 }))).ok, true);
});

test('uma vendida por gravar bloqueia como uma reserva, e sai com gravada()', async () => {
  const livro = livroDeEnsaio();
  const linhas = [{ peca: 'prato', qtd: 1 }];
  await livro.reservar(r(A, linhas, { prato: 1 }));
  await livro.vender(A, linhas);
  assert.deepEqual(await livro.reservar(r(B, linhas, { prato: 1 })), { ok: false, motivo: 'vendida', peca: 'prato' });
  await livro.gravada(A);
  /* o painel já a tem como vendida: o noMain deixa de a contar */
  assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }))).ok, true);
});

test('noMain 0 (ou a peça em falta): esgotada, mesmo sem reservas', async () => {
  const livro = livroDeEnsaio();
  assert.deepEqual(await livro.reservar(r(A, [{ peca: 'prato', qtd: 1 }], { prato: 0 })), { ok: false, motivo: 'esgotada', peca: 'prato' });
  assert.deepEqual(await livro.reservar(r(A, [{ peca: 'prato', qtd: 1 }], {})), { ok: false, motivo: 'esgotada', peca: 'prato' });
});

test('o motivo: esgotada se o main não chega, vendida se as vendidas o gastam, reservada nos outros casos', async () => {
  const livro = livroDeEnsaio();
  const tacas = (n) => [{ peca: 'tacas', qtd: n }];
  await livro.reservar(r(A, tacas(1), { tacas: 3 }));
  await livro.vender(A, tacas(1));
  await livro.reservar(r(B, tacas(1), { tacas: 3 }));
  assert.equal((await livro.reservar(r(C, tacas(2), { tacas: 3 }))).motivo, 'reservada');   // 3 − 1 vendida = 2 chegava, mas há uma reservada
  assert.equal((await livro.reservar(r(C, tacas(3), { tacas: 3 }))).motivo, 'vendida');     // 3 − 1 vendida = 2 < 3
  assert.equal((await livro.reservar(r(C, tacas(4), { tacas: 3 }))).motivo, 'esgotada');    // 3 < 4
});

test('Multibanco: uma referência por pagar por email', async () => {
  const livro = livroDeEnsaio();
  const mb = (enc, peca) => r(enc, [{ peca, qtd: 1 }], { [peca]: 1 }, { metodo: 'multibanco' });
  assert.equal((await livro.reservar(mb(A, 'prato'))).ok, true);
  const validade = Date.now() + 3 * 86400e3;
  assert.deepEqual(await livro.estender(A, validade), { ok: true });
  assert.deepEqual(await livro.reservar(mb(B, 'taca')), { ok: false, motivo: 'multibanco-aberto', referencia: true, encomenda: A });
  assert.equal((await livro.reservar(r(B, [{ peca: 'taca', qtd: 1 }], { taca: 1 }))).ok, true, 'com cartão, passa');
  assert.equal((await livro.reservar({ ...mb(C, 'vaso'), email: 'e2' })).ok, true, 'outro email, passa');
});

test('Multibanco sem referência ainda: devolve a encomenda aberta, com referencia: false', async () => {
  const livro = livroDeEnsaio();
  const mb = (enc, peca) => r(enc, [{ peca, qtd: 1 }], { [peca]: 1 }, { metodo: 'multibanco' });
  await livro.reservar(mb(A, 'prato'));
  assert.deepEqual(await livro.reservar(mb(B, 'taca')), { ok: false, motivo: 'multibanco-aberto', referencia: false, encomenda: A });
});

test('o Multibanco abre-se antes da disponibilidade', async () => {
  const livro = livroDeEnsaio();
  const mb = (enc, peca) => r(enc, [{ peca, qtd: 1 }], { [peca]: 1 }, { metodo: 'multibanco' });
  await livro.reservar(mb(A, 'prato'));
  assert.equal((await livro.reservar(mb(B, 'prato'))).motivo, 'multibanco-aberto');
});

test('reservar a mesma encomenda outra vez (RPC repetido): ok, sem contar duas vezes nem chocar consigo', async () => {
  const livro = livroDeEnsaio();
  const mb = r(A, [{ peca: 'prato', qtd: 1 }], { prato: 1 }, { metodo: 'multibanco' });
  assert.equal((await livro.reservar(mb)).ok, true);
  assert.deepEqual(await livro.reservar(mb), { ok: true });
  assert.equal((await livro.estado(['prato'])).prato.reservadas, 1);
  await livro.vender(A, mb.linhas);
  assert.deepEqual(await livro.reservar(mb), { ok: true });
  const e = (await livro.estado(['prato'])).prato;
  assert.deepEqual([e.reservadas, e.vendidas], [0, 1]);
});

test('estender: referencia, validade e ate + 1 h; sem reserva, ok: false', async () => {
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  assert.deepEqual(await livro.estender(A, 1), { ok: false });
  await livro.reservar(r(A, [{ peca: 'prato', qtd: 1 }], { prato: 1 }, { metodo: 'multibanco' }));
  await livro.estender(A, 5000000);
  const reserva = env.STOCK.instancias.get('loja').ctx.dados.get('livro').reservas[A];
  assert.equal(reserva.referencia, true);
  assert.equal(reserva.validade, 5000000);
  assert.equal(reserva.ate, 5000000 + 3600000);
});

test('libertar, gravada e vender podem repetir-se sem efeito', async () => {
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  const linhas = [{ peca: 'prato', qtd: 1 }];
  const dados = () => JSON.stringify(env.STOCK.instancias.get('loja').ctx.dados.get('livro'));
  await livro.reservar(r(A, linhas, { prato: 1 }));
  assert.deepEqual(await livro.libertar(A), { ok: true });
  assert.deepEqual(await livro.libertar(A), { ok: true });
  assert.deepEqual(await livro.gravada(A), { ok: true });
  assert.deepEqual(await livro.vender(B, linhas), { ok: true }, 'vender sem reserva usa as linhas');
  const depois = dados();
  assert.deepEqual(await livro.vender(B, linhas), { ok: true });
  assert.equal(dados(), depois);
  const vendida = JSON.parse(depois).vendidas[B];
  assert.deepEqual([vendida.linhas, vendida.tentativas, vendida.avisada], [linhas, 0, false]);
  assert.deepEqual(await livro.gravada(B), { ok: true });
  assert.deepEqual(await livro.gravada(B), { ok: true });
  assert.deepEqual(await livro.estado(['prato']), {});
});

test('estado(): as quantidades reservadas e vendidas, o ate para mostrar (a validade no Multibanco), só das peças pedidas', async () => {
  const livro = livroDeEnsaio();
  const ate = Date.now() + 35 * 60e3;
  await livro.reservar(r(A, [{ peca: 'tacas', qtd: 2 }], { tacas: 5, vaso: 1 }, { ate }));
  await livro.reservar(r(B, [{ peca: 'vaso', qtd: 1 }], { tacas: 5, vaso: 1 }, { metodo: 'multibanco', email: 'e2' }));
  await livro.estender(B, 9000000);
  await livro.reservar(r(C, [{ peca: 'prato', qtd: 1 }], { prato: 1 }));
  await livro.vender(C, [{ peca: 'prato', qtd: 1 }]);
  assert.deepEqual(await livro.estado(['tacas', 'vaso', 'prato', 'nada']), {
    tacas: { reservadas: 2, vendidas: 0, ate, multibanco: false },
    vaso: { reservadas: 1, vendidas: 0, ate: 9000000, multibanco: true },
    prato: { reservadas: 0, vendidas: 1, ate: null, multibanco: false },
  });
  assert.deepEqual(Object.keys(await livro.estado(['vaso'])), ['vaso']);
});

test('pendentesDe: as mais recentes primeiro, sem as vendidas', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const livro = livroDeEnsaio();
  const tacas = (n) => [{ peca: 'tacas', qtd: n }];
  const noMain = { tacas: 9 };
  await livro.reservar(r(A, tacas(1), noMain, { ate: 111 }));
  t.mock.timers.tick(10);
  await livro.reservar(r(B, tacas(2), noMain, { ate: 222, metodo: 'multibanco', email: 'e2' }));
  await livro.estender(B, 400);
  t.mock.timers.tick(10);
  await livro.reservar(r(C, tacas(1), noMain, { ate: 333 }));
  await livro.vender(C, tacas(1));
  assert.deepEqual(await livro.pendentesDe('tacas'), [
    { encomenda: B, qtd: 2, ate: 400, criada: 1010 },
    { encomenda: A, qtd: 1, ate: 111, criada: 1000 },
  ]);
  assert.deepEqual(await livro.pendentesDe('prato'), []);
});
