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

test('uma vendida por gravar bloqueia como uma reserva', async () => {
  const livro = livroDeEnsaio();
  const linhas = [{ peca: 'prato', qtd: 1 }];
  await livro.reservar(r(A, linhas, { prato: 1 }));
  await livro.vender(A, linhas);
  assert.deepEqual(await livro.reservar(r(B, linhas, { prato: 1 })), { ok: false, motivo: 'vendida', peca: 'prato' });
});

test('uma venda gravada ainda bloqueia quem leu o main antes de ela entrar (lidoEm), e deixa de bloquear 60 s depois', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 });
  const livro = livroDeEnsaio();
  const linhas = [{ peca: 'prato', qtd: 1 }];
  await livro.reservar(r(A, linhas, { prato: 1 }));
  await livro.vender(A, linhas);
  t.mock.timers.tick(5000);
  const em = Date.now();
  await livro.gravada(A);
  /* leu o main (ainda sem a venda) antes de a gravada entrar: a peça já foi vendida */
  assert.deepEqual(await livro.reservar(r(B, linhas, { prato: 1 }, { lidoEm: em - 1000 })), { ok: false, motivo: 'vendida', peca: 'prato' });
  assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }))).motivo, 'vendida', 'sem lidoEm vale 0');
  assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }, { lidoEm: em + 59999 }))).motivo, 'vendida');
  /* leu o main bem depois: o noMain já a conta */
  assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }, { lidoEm: em + 61000 }))).ok, true);
});

test('vender ou reservar de uma encomenda já gravada não faz nada', async () => {
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  const linhas = [{ peca: 'prato', qtd: 1 }];
  const dados = () => JSON.stringify(env.STOCK.instancias.get('loja').ctx.dados.get('livro'));
  await livro.vender(A, linhas);
  await livro.gravada(A);
  const antes = dados();
  assert.deepEqual(await livro.vender(A, linhas), { ok: true });
  assert.deepEqual(await livro.reservar(r(A, linhas, { prato: 1 })), { ok: true });
  assert.equal(dados(), antes);
  assert.deepEqual(await livro.gravada(A), { ok: true });
  assert.equal(dados(), antes);
});

test('as gravadas com mais de 24 h saem na escrita seguinte', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 });
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  const linhas = [{ peca: 'prato', qtd: 1 }];
  const gravadas = () => Object.keys(env.STOCK.instancias.get('loja').ctx.dados.get('livro').gravadas);
  await livro.vender(A, linhas);
  await livro.gravada(A);
  t.mock.timers.tick(23 * 3600e3);
  await livro.vender(B, linhas);
  assert.deepEqual(gravadas(), [A], 'com 23 h ainda fica');
  t.mock.timers.tick(2 * 3600e3);
  await livro.gravada(B);
  assert.deepEqual(gravadas(), [B], 'a A, com 25 h, saiu');
});

test('linhas inválidas atiram antes de mexer no livro', async () => {
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  const dados = () => JSON.stringify(env.STOCK.instancias.get('loja').ctx.dados.get('livro') ?? null);
  await livro.reservar(r(A, [{ peca: 'prato', qtd: 1 }], { prato: 1 }));
  const antes = dados();
  const ma = [undefined, null, [], 'prato', [{ peca: 'prato', qtd: 0 }], [{ peca: 'prato', qtd: 1.5 }], [{ peca: '', qtd: 1 }], [{ qtd: 1 }], [{ peca: 'prato', qtd: '1' }], [null],
    [, { peca: 'prato', qtd: 1 }], [{ peca: 'prato', qtd: 1 }, , { peca: 'prato', qtd: 1 }]];  // as duas últimas são esparsas
  for (const linhas of ma) {
    await assert.rejects(livro.reservar(r(B, linhas, { prato: 5 })), { message: 'linhas' }, JSON.stringify(linhas));
    await assert.rejects(livro.vender(C, linhas), { message: 'linhas' }, JSON.stringify(linhas));
  }
  assert.equal(dados(), antes);
  /* e o livro continua a funcionar */
  assert.equal((await livro.estado(['prato'])).prato.reservadas, 1);
  assert.equal((await livro.reservar(r(B, [{ peca: 'taca', qtd: 1 }], { taca: 1 }))).ok, true);
  /* com reserva, o vender não precisa das linhas */
  assert.deepEqual(await livro.vender(A), { ok: true });
  assert.equal((await livro.estado(['prato'])).prato.vendidas, 1);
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
  /* o alarme da Tarefa 10 mexe em tentativas e avisada: um vender repetido não as pode repor, nem mudar o desde */
  for (const [enc, vindaDeReserva] of [[B, false], [C, true]]) {
    if (vindaDeReserva) {
      await livro.reservar(r(C, linhas, { prato: 5 }));
      await livro.vender(C);
    }
    const guardada = env.STOCK.instancias.get('loja').ctx.dados.get('livro').vendidas[enc];
    Object.assign(guardada, { tentativas: 2, avisada: true, desde: 12345 });
    await livro.vender(enc, [{ peca: 'prato', qtd: 3 }]);
    await livro.vender(enc);
    assert.deepEqual(env.STOCK.instancias.get('loja').ctx.dados.get('livro').vendidas[enc], { linhas, tentativas: 2, avisada: true, desde: 12345 }, vindaDeReserva ? 'de uma reserva' : 'sem reserva');
  }
  assert.deepEqual(await livro.gravada(B), { ok: true });
  assert.deepEqual(await livro.gravada(B), { ok: true });
  await livro.gravada(C);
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

test('reservada: o ate é o mais tardio «para mostrar» entre as reservas da peça', async () => {
  const livro = livroDeEnsaio();
  const tacas = [{ peca: 'tacas', qtd: 1 }];
  const noMain = { tacas: 3 };
  const ateCartao = Date.now() + 35 * 60e3;
  const validade = ateCartao + 5 * 86400e3;
  /* a que decide (a referência, com a validade mais tardia) é a PRIMEIRA */
  await livro.reservar(r(A, tacas, noMain, { metodo: 'multibanco', email: 'e2', ate: ateCartao - 1000 }));
  await livro.estender(A, validade);
  await livro.reservar(r(B, tacas, noMain, { ate: ateCartao }));
  await livro.reservar(r(C, tacas, noMain, { ate: ateCartao - 5000 }));
  const recusa = await livro.reservar(r('LC-20261210-DDDDDD', tacas, noMain));
  assert.deepEqual(recusa, { ok: false, motivo: 'reservada', peca: 'tacas', ate: validade });
  assert.equal((await livro.estado(['tacas'])).tacas.ate, validade, 'o mesmo que o estado() dá');
});

test('estado().multibanco só é true quando TODAS as reservas da peça são referências Multibanco', async () => {
  const livro = livroDeEnsaio();
  const tacas = [{ peca: 'tacas', qtd: 1 }];
  const noMain = { tacas: 3 };
  /* a de cartão (a que decide) é a PRIMEIRA */
  await livro.reservar(r(B, tacas, noMain, { email: 'e2' }));
  await livro.reservar(r(A, tacas, noMain, { metodo: 'multibanco' }));
  assert.equal((await livro.estado(['tacas'])).tacas.multibanco, false, 'Multibanco ainda sem referência');
  await livro.estender(A, Date.now() + 86400e3);
  assert.equal((await livro.estado(['tacas'])).tacas.multibanco, false, 'uma reserva de cartão desfaz-o');
  await livro.libertar(B);
  assert.equal((await livro.estado(['tacas'])).tacas.multibanco, true);
});

test('noMain tem de ser um objeto: atira antes de mexer no livro', async () => {
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  const dados = () => JSON.stringify(env.STOCK.instancias.get('loja').ctx.dados.get('livro') ?? null);
  await livro.reservar(r(A, [{ peca: 'prato', qtd: 1 }], { prato: 2 }));
  const antes = dados();
  for (const noMain of [null, undefined, [], 'prato', 3]) {
    await assert.rejects(livro.reservar(r(B, [{ peca: 'prato', qtd: 1 }], noMain)), { message: 'noMain' }, String(noMain));
  }
  assert.equal(dados(), antes);
  assert.equal((await livro.reservar(r(B, [{ peca: 'prato', qtd: 1 }], { prato: 2 }))).ok, true, 'o livro continua a funcionar');
});

test('um lidoEm que não é número finito vale 0 (a venda gravada ainda bloqueia)', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 });
  const livro = livroDeEnsaio();
  const linhas = [{ peca: 'prato', qtd: 1 }];
  await livro.vender(A, linhas);
  await livro.gravada(A);
  for (const lidoEm of [NaN, Infinity, '9999999999', null, undefined]) {
    assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }, { lidoEm }))).motivo, 'vendida', String(lidoEm));
  }
});

test('o lidoEm da fronteira: em + 59999 ainda bloqueia, em + 60000 já não', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 });
  const livro = livroDeEnsaio();
  const linhas = [{ peca: 'prato', qtd: 1 }];
  await livro.vender(A, linhas);
  await livro.gravada(A);
  const em = Date.now();
  assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }, { lidoEm: em + 59999 }))).motivo, 'vendida');
  assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }, { lidoEm: em + 60000 }))).ok, true);
});

test('sem lidoEm vale 0, mesmo depois de o relógio andar mais de 60 s', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 });
  const livro = livroDeEnsaio();
  const linhas = [{ peca: 'prato', qtd: 1 }];
  await livro.vender(A, linhas);
  await livro.gravada(A);
  t.mock.timers.tick(10 * 60e3);
  assert.equal((await livro.reservar(r(B, linhas, { prato: 1 }))).motivo, 'vendida');
});

test('a limpeza só toca nas gravadas: uma vendida com mais de 24 h sobrevive a uma escrita', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 });
  const env = envFalso();
  const livro = livroDeEnsaio(env);
  const linhas = [{ peca: 'prato', qtd: 1 }];
  await livro.vender(A, linhas);
  t.mock.timers.tick(30 * 3600e3);
  await livro.reservar(r(B, [{ peca: 'taca', qtd: 1 }], { taca: 1 }));   // uma escrita
  const l = env.STOCK.instancias.get('loja').ctx.dados.get('livro');
  assert.deepEqual(Object.keys(l.vendidas), [A]);
  assert.deepEqual(Object.keys(l.reservas), [B]);
});

/* O travão de quem guarda tudo (#74): um programa podia reservar todas as peças únicas, e com o Multibanco por 7 dias.
   Por rede (o resumo do IP, `quem`): até 3 encomendas por pagar, 2 delas de Multibanco, e 20 peças diferentes. */
const LIMITE = (por) => ({ ok: false, motivo: 'limite', por });
const daRede = (enc, pecas, extra = {}) =>
  r(enc, pecas.map((peca) => ({ peca, qtd: 1 })), Object.fromEntries(pecas.map((p) => [p, 5])), { quem: 'rede1', ...extra });

test('a mesma rede: até 3 encomendas por pagar; outra rede e as reservas sem rede não contam; ao sair ou vender, abre-se lugar', async () => {
  const livro = livroDeEnsaio();
  for (const [i, enc] of [A, B, C].entries()) assert.equal((await livro.reservar(daRede(enc, [`p${i}`]))).ok, true, enc);
  assert.deepEqual(await livro.reservar(daRede('LC-20261210-DDDDDD', ['p3'])), LIMITE('encomendas'));
  assert.equal((await livro.estado(['p3'])).p3, undefined, 'a recusada não reserva nada');
  assert.equal((await livro.reservar(daRede('LC-20261210-EEEEEE', ['p4'], { quem: 'rede2' }))).ok, true, 'outra rede');
  assert.equal((await livro.reservar(daRede('LC-20261210-FFFFFF', ['p5'], { quem: undefined }))).ok, true, 'sem rede (um pedido sem IP)');
  await livro.libertar(A);
  assert.equal((await livro.reservar(daRede('LC-20261210-DDDDDD', ['p3']))).ok, true, 'a que saiu abre lugar');
  await livro.vender(B, null);
  assert.equal((await livro.reservar(daRede('LC-20261210-GGGGGG', ['p6']))).ok, true, 'a vendida já não conta');
});

test('a mesma rede: só 2 Multibanco por pagar (emails diferentes não contornam); com cartão ainda passa', async () => {
  const livro = livroDeEnsaio();
  const mb = (enc, peca, email) => daRede(enc, [peca], { metodo: 'multibanco', email });
  assert.equal((await livro.reservar(mb(A, 'p1', 'e1'))).ok, true);
  assert.equal((await livro.reservar(mb(B, 'p2', 'e2'))).ok, true);
  assert.deepEqual(await livro.reservar(mb(C, 'p3', 'e3')), LIMITE('encomendas'));
  assert.equal((await livro.reservar(daRede(C, ['p3']))).ok, true, 'a 3.ª, com cartão');
});

test('a mesma rede: até 20 peças diferentes entre as encomendas por pagar; mais unidades da mesma peça não contam', async () => {
  const livro = livroDeEnsaio();
  const vinte = Array.from({ length: 20 }, (_, i) => `p${i}`);
  assert.deepEqual(await livro.reservar(daRede(A, [...vinte, 'p20'])), LIMITE('pecas'), '21 numa só encomenda');
  assert.equal((await livro.reservar(daRede(A, vinte))).ok, true);
  assert.deepEqual(await livro.reservar(daRede(B, ['p20'])), LIMITE('pecas'));
  assert.equal((await livro.reservar(daRede(B, ['p0']))).ok, true, 'uma peça que já tem reservada não soma');
  assert.equal((await livro.reservar(r(C, [{ peca: 'muitas', qtd: 1 }], { muitas: 9 }, { quem: 'rede2' }))).ok, true);
});
