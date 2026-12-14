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

test('com a ligação SITE (o Worker do site, na mesma zona) lê-se por ela, e não pela rede; o CATALOGO_URL continua a mandar', async () => {
  const loja = lojaDeEnsaio();
  const pelaLigacao = [];
  const SITE = { fetch: async (pedido) => { pelaLigacao.push(pedido instanceof Request ? pedido.url : String(pedido)); return Response.json(loja); } };
  rede = redeFalsa({ loja });
  const lida = await lerLoja(envFalso({ SITE }));
  assert.equal(lida.empresa.nome, loja.empresa.nome);
  assert.deepEqual(pelaLigacao, [LOJA_URL]);
  assert.equal(rede.chamadas.length, 0, 'nada pela rede: na mesma zona, um fetch() não chega ao Worker da rota');
  // com um CATALOGO_URL (o ensaio, noutra zona), lê-se pela rede, como antes
  await lerLoja(envFalso({ SITE, CATALOGO_URL: LOJA_URL }));
  assert.equal(pelaLigacao.length, 1);
  assert.equal(rede.chamadas.length, 1);
  // a ligação responde mal: a razão vem na mesma
  const SITE404 = { fetch: async () => new Response('não há', { status: 404 }) };
  await assert.rejects(() => lerLoja(envFalso({ SITE: SITE404 })), /HTTP 404/);
});

test('sem resposta 200: atira com o motivo', async () => {
  rede = redeFalsa({ loja: null });
  await assert.rejects(() => lerLoja(envFalso()), /HTTP 404/);
  rede.repor();
  rede = redeFalsa({ loja: 'isto não é JSON' });
  await assert.rejects(() => lerLoja(envFalso()), /não é JSON/);
});
