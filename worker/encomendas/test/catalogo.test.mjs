import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { lerLoja } from '../catalogo.js';
import { envFalso, redeFalsa, lojaDeEnsaio, LOJA_URL } from './ajuda.mjs';

let rede = null;
afterEach(() => { if (rede) rede.repor(); rede = null; });

test('lerLoja: lê o loja.json publicado e recusa outra versão', async () => {
  const loja = lojaDeEnsaio({ fotos: { prato: ['a.webp'] } });
  rede = redeFalsa({ loja });
  const lida = await lerLoja(envFalso());
  assert.deepEqual(lida, { versao: 1, empresa: loja.empresa, prazo: loja.prazo, fotos: loja.fotos });
  assert.equal(rede.chamadas[0].url, LOJA_URL);
  assert.deepEqual(rede.chamadas[0].init.cf, { cacheTtl: 60, cacheEverything: true });
  // o CATALOGO_URL manda sobre o SITE_URL
  rede.repor();
  const pedidos = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => { pedidos.push(String(url)); return Response.json(loja); };
  try { await lerLoja(envFalso({ CATALOGO_URL: 'https://outro.exemplo/loja.json' })); } finally { globalThis.fetch = original; }
  assert.deepEqual(pedidos, ['https://outro.exemplo/loja.json']);
  rede = redeFalsa({ loja: lojaDeEnsaio({ versao: 2 }) });
  await assert.rejects(() => lerLoja(envFalso()), /versão 2/);
  rede.repor();
  rede = redeFalsa({ loja: lojaDeEnsaio({ empresa: { nif: '1' } }) });
  await assert.rejects(() => lerLoja(envFalso()), /empresa\.nome/);
});

test('sem resposta 200: atira com o motivo', async () => {
  rede = redeFalsa({ loja: null });
  await assert.rejects(() => lerLoja(envFalso()), /HTTP 404/);
  rede.repor();
  rede = redeFalsa({ loja: 'isto não é JSON' });
  await assert.rejects(() => lerLoja(envFalso()), /não é JSON/);
});
