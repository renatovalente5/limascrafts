import { test } from 'node:test';
import assert from 'node:assert/strict';
import { painelFalso, peca } from './ajuda.mjs';

test('painelFalso: o lerStock só devolve as peças pedidas, a null as que não existem, com o head', async () => {
  const p = painelFalso({ pecas: { prato: peca(), taca: peca({ nome: 'Taça' }) } });
  const r = await p.lerStock(['prato', 'inexistente'], { ramo: 'ensaio-loja' });
  assert.match(r.head, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(r.pecas), ['prato', 'inexistente']);
  assert.equal(r.pecas.prato.nome, 'Prato');
  assert.equal(r.pecas.inexistente, null);
  assert.ok(Array.isArray(r.portes.zonas));
  assert.deepEqual(p.chamadas[0], { metodo: 'lerStock', args: [['prato', 'inexistente'], { ramo: 'ensaio-loja' }] });
  p.falhas.lerStock = true;
  await assert.rejects(() => p.lerStock(['prato']));
});

test('painelFalso: o marcarVendidas devolve o commit e as saltadas; à segunda vez para a mesma encomenda, repetida e sem saltadas', async () => {
  const saltadas = [{ peca: 'taca', nome: 'Taça', qtd: 1, motivo: 'fora-de-venda' }];
  const p = painelFalso({ pecas: {}, saltadas });
  const linhas = [{ id: 'prato', qtd: 1 }];
  const a = await p.marcarVendidas('enc_1', linhas, { ramo: 'main' });
  assert.equal(a.ok, true);
  assert.match(a.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(a.saltadas, saltadas);
  assert.equal(a.repetida, undefined);
  const b = await p.marcarVendidas('enc_1', linhas, { ramo: 'main' });
  assert.deepEqual(b, { ok: true, commit: a.commit, saltadas: [], repetida: true });
  const c = await p.marcarVendidas('enc_2', linhas);
  assert.deepEqual(c.saltadas, saltadas, 'outra encomenda: de novo a lista configurada');
  assert.equal(p.chamadas.length, 3);
  assert.deepEqual(p.chamadas[0], { metodo: 'marcarVendidas', args: ['enc_1', linhas, { ramo: 'main' }] });
  p.falhas.marcarVendidas = true;
  await assert.rejects(() => p.marcarVendidas('enc_3', linhas));
});
