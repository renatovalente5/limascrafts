/* As visitas do site: o POST /visita (o beacon das páginas do site a sério) e o que a entrada Loja devolve ao painel
   (visitas(dias)). A D1 é a de faz-de-conta (o SQLite do Node, com a migração de verdade), o travão é um de faz-de-conta
   que guarda as chaves, e o relógio é o de faz-de-conta (os dias são os de Lisboa). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { Loja } from '../loja.js';
import { MAX_CORPO_VISITA, LIMITES } from '../visitas.js';
import { envFalso, ORIGEM } from './ajuda.mjs';
import { d1Falsa } from './d1-falsa.mjs';

/* 14 dez 2026, 10:00 em Lisboa (no inverno, Lisboa está em UTC). */
const AGORA = Date.UTC(2026, 11, 14, 10, 0);
const HOJE = '2026-12-14';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const relogio = (t, now = AGORA) => t.mock.timers.enable({ apis: ['Date'], now });
const loja = (env) => new Loja({}, env);

/* O travão de faz-de-conta: guarda as chaves; `deixar = false` trava; `falhar = true` atira. */
function travaoFalso() {
  const t = {
    chaves: [],
    deixar: true,
    falhar: false,
    async limit({ key }) {
      t.chaves.push(key);
      if (t.falhar) throw new Error(`o travão rebentou com a chave ${key}`);
      return { success: t.deixar };
    },
  };
  return t;
}

const cenario = (extra = {}) => envFalso({ VISITAS: d1Falsa(), TRAVAO_VISITAS: travaoFalso(), ...extra });

/* O ctx do Worker: guarda o que vai no waitUntil, para o teste esperar pela escrita. */
function ctxFalso() {
  const pendentes = [];
  return { pendentes, waitUntil(p) { pendentes.push(p); }, acabar: () => Promise.all(pendentes) };
}

/* Um beacon como o do site: text/plain, com o Origin do site e um browser a sério. `pais` é o request.cf.country (null:
   sem request.cf); `ua` null tira o User-Agent; `origem` null tira o Origin. */
let ipSeguinte = 1;
async function beacon(env, corpo, { pais = 'PT', ua = UA, origem = ORIGEM, ip, metodo = 'POST' } = {}) {
  const headers = { 'Content-Type': 'text/plain;charset=UTF-8', 'CF-Connecting-IP': ip || `10.1.${Math.floor(ipSeguinte / 256) % 256}.${ipSeguinte++ % 256}` };
  if (ua !== null) headers['User-Agent'] = ua;
  if (origem !== null) headers.Origin = origem;
  const init = { method: metodo, headers };
  if (metodo === 'POST') init.body = typeof corpo === 'string' ? corpo : JSON.stringify(corpo);
  const pedido = new Request('https://limascrafts-encomendas.test/visita', init);
  if (pais !== null) Object.defineProperty(pedido, 'cf', { value: { country: pais, colo: 'LIS' } });
  const ctx = ctxFalso();
  const r = await worker.fetch(pedido, env, ctx);
  await ctx.acabar();
  return { status: r.status, texto: await r.text(), headers: r.headers, ctx };
}

const linha = (sobre) => ({ dia: HOJE, caminho: '/', origem: 'direto', pais: 'PT', paginas: 1, visitas: 1, ...sobre });

/* ---------------------------------------------------------------- POST /visita */

test('um beacon do site: 204 com o CORS, e conta uma página e uma visita (dia de Lisboa, origem sem www., país)', async (t) => {
  relogio(t);
  const env = cenario();
  const r = await beacon(env, { c: '/pecas/prato-azul/', o: 'www.google.com' });
  assert.equal(r.status, 204);
  assert.equal(r.texto, '');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGEM);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.equal(r.ctx.pendentes.length, 1, 'a escrita vai no waitUntil, depois da resposta');
  assert.deepEqual(env.VISITAS.linhas(), [linha({ caminho: '/pecas/prato-azul/', origem: 'google.com' })]);
  // a mesma página, da mesma origem e do mesmo país, no mesmo dia: soma-se à mesma linha
  await beacon(env, { c: '/pecas/prato-azul/', o: 'google.com' });
  assert.deepEqual(env.VISITAS.linhas(), [linha({ caminho: '/pecas/prato-azul/', origem: 'google.com', paginas: 2, visitas: 2 })]);
  // o caminho e a origem em minúsculas
  await beacon(env, { c: '/EN/Shop/', o: 'L.Instagram.com' }, { pais: 'ES' });
  assert.deepEqual(env.VISITAS.linhas().at(0), linha({ caminho: '/en/shop/', origem: 'l.instagram.com', pais: 'ES' }));
  // a chave do travão é a do IP (no IPv6, a rede /64), e o IP não fica em mais lado nenhum
  await beacon(env, { c: '/', o: '' }, { ip: '2001:db8:1:2:3:4:5:6' });
  assert.equal(env.TRAVAO_VISITAS.chaves.at(-1), 'visita:2001:db8:1:2::/64');
  assert.match(env.TRAVAO_VISITAS.chaves[0], /^visita:10\.1\.\d+\.\d+$/);
  for (const l of env.VISITAS.linhas()) assert.deepEqual(Object.keys(l).sort(), ['caminho', 'dia', 'origem', 'paginas', 'pais', 'visitas']);
});

test('a navegação dentro do site conta a página e não a visita (limascrafts.pt e www.limascrafts.pt)', async (t) => {
  relogio(t);
  const env = cenario();
  for (const o of ['limascrafts.pt', 'www.limascrafts.pt', 'LimasCrafts.PT']) assert.equal((await beacon(env, { c: '/loja/', o })).status, 204);
  assert.deepEqual(env.VISITAS.linhas(), [linha({ caminho: '/loja/', origem: '', paginas: 3, visitas: 0 })]);
  // e a mesma página, vinda de fora, é outra linha (com visita)
  await beacon(env, { c: '/loja/', o: 'www.facebook.com' });
  assert.deepEqual(env.VISITAS.linhas(), [
    linha({ caminho: '/loja/', origem: '', paginas: 3, visitas: 0 }),
    linha({ caminho: '/loja/', origem: 'facebook.com' }),
  ]);
});

test('quem abre o site a partir do painel (backoffice.limascrafts.pt) conta a página e não a visita', async (t) => {
  relogio(t);
  const env = cenario();
  for (const o of ['backoffice.limascrafts.pt', 'Backoffice.LimasCrafts.PT']) await beacon(env, { c: '/pecas/taca/', o });
  // o de outro sítio é uma visita como as outras
  await beacon(env, { c: '/', o: 'backoffice.outraloja.exemplo' });
  assert.deepEqual(env.VISITAS.linhas(), [
    linha({ caminho: '/', origem: 'backoffice.outraloja.exemplo' }),
    linha({ caminho: '/pecas/taca/', origem: '', paginas: 2, visitas: 0 }),
  ]);
});

test('quem abre o site a partir do painel da R-Digital (painel.r-digital.pt) conta a página e não a visita', async (t) => {
  relogio(t);
  const env = cenario();
  for (const o of ['painel.r-digital.pt', 'Painel.R-Digital.PT']) await beacon(env, { c: '/', o });
  // um nome parecido é uma visita como as outras
  for (const o of ['r-digital.pt', 'naopainel.r-digital.pt']) await beacon(env, { c: '/loja/', o });
  assert.deepEqual(env.VISITAS.linhas(), [
    linha({ caminho: '/', origem: '', paginas: 2, visitas: 0 }),
    linha({ caminho: '/loja/', origem: 'naopainel.r-digital.pt' }),
    linha({ caminho: '/loja/', origem: 'r-digital.pt' }),
  ]);
});

test('quem volta da página de pagamento da Stripe conta a página e não uma visita nova', async (t) => {
  relogio(t);
  const env = cenario();
  for (const o of ['checkout.stripe.com', 'stripe.com', 'hooks.stripe.com']) await beacon(env, { c: '/encomenda/', o });
  await beacon(env, { c: '/', o: 'naostripe.com' });
  assert.deepEqual(env.VISITAS.linhas(), [
    linha({ caminho: '/', origem: 'naostripe.com' }),
    linha({ caminho: '/encomenda/', origem: '', paginas: 3, visitas: 0 }),
  ]);
});

test("sem referrer (o '') a origem é «direto»; um nome estranho é «outro»", async (t) => {
  relogio(t);
  const env = cenario();
  await beacon(env, { c: '/', o: '' });
  await beacon(env, { c: '/', o: 'sitio_mau!.exemplo' });
  await beacon(env, { c: '/', o: `${'a'.repeat(101)}.pt` });
  await beacon(env, { c: '/', o: 'www.' });
  assert.deepEqual(env.VISITAS.linhas(), [linha({ origem: 'direto' }), linha({ origem: 'outro', paginas: 3, visitas: 3 })]);
});

test('o que não conta: caminho mau, corpo grande, JSON mau, robôs e o travão — 204 e nada escrito', async (t) => {
  relogio(t);
  const env = cenario();
  const longe = '/' + 'a'.repeat(151);
  const maus = [
    // o caminho
    { c: '/pecas/x/?utm_source=x', o: '' }, { c: '/loja/#topo', o: '' }, { c: 'pecas/x/', o: '' }, { c: '/peças/', o: '' },
    { c: '/pecas/%c3%a7/', o: '' }, { c: longe, o: '' }, { c: '', o: '' }, { c: 42, o: '' }, { o: '' }, { c: ['/'], o: '' },
    // a origem que não é texto
    { c: '/' }, { c: '/', o: 42 }, { c: '/', o: null },
    // o corpo
    { c: '/', o: '', x: 'a'.repeat(MAX_CORPO_VISITA) }, '{não é json', '', '[]', 'null', '"/"', '42',
  ];
  for (const corpo of maus) {
    const r = await beacon(env, corpo);
    assert.equal(r.status, 204, JSON.stringify(corpo));
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGEM, JSON.stringify(corpo));
  }
  assert.equal(longe.length, 152);
  assert.equal(new TextEncoder().encode(JSON.stringify(maus[13])).length > MAX_CORPO_VISITA, true);
  // os robôs (e o pedido sem User-Agent)
  for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'facebookexternalhit/1.1',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11) Chrome-Lighthouse', 'Mozilla/5.0 (compatible; Yahoo! Slurp)', 'WhatsApp Preview', 'AhrefsCrawler', 'Spider', '', '   ', null]) {
    assert.equal((await beacon(env, { c: '/', o: '' }, { ua })).status, 204, String(ua));
  }
  assert.equal(env.VISITAS.pedidos, 0, 'nada chegou à D1');
  assert.equal(env.TRAVAO_VISITAS.chaves.length, 0, 'nem ao travão');
  // o travão
  env.TRAVAO_VISITAS.deixar = false;
  const travado = await beacon(env, { c: '/', o: '' });
  assert.equal(travado.status, 204);
  assert.equal(env.TRAVAO_VISITAS.chaves.length, 1);
  assert.equal(env.VISITAS.pedidos, 0, 'travado: nada chega à D1');
  assert.deepEqual(env.VISITAS.linhas(), []);
  // só o POST; outra origem não chega lá (403, como nas outras rotas); o OPTIONS responde
  env.TRAVAO_VISITAS.deixar = true;
  assert.equal((await beacon(env, null, { metodo: 'GET' })).status, 405);
  const fora = await beacon(env, { c: '/', o: '' }, { origem: 'https://outro.exemplo' });
  assert.equal(fora.status, 403);
  assert.equal(fora.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await beacon(env, null, { metodo: 'OPTIONS' })).status, 204);
  assert.deepEqual(env.VISITAS.linhas(), []);
});

test('o país: o da Cloudflare (duas letras maiúsculas), senão XX', async (t) => {
  relogio(t);
  const env = cenario();
  for (const pais of [null, 'T1', 'pt', 'PRT', '', 'FR']) await beacon(env, { c: '/', o: '' }, { pais });
  assert.deepEqual(env.VISITAS.linhas(), [linha({ pais: 'FR' }), linha({ pais: 'XX', paginas: 5, visitas: 5 })]);
});

test('o dia é o de Lisboa, também quando o dia muda em UTC (verão: UTC+1; inverno: UTC)', async (t) => {
  relogio(t, Date.UTC(2026, 6, 14, 22, 59));
  const env = cenario();
  await beacon(env, { c: '/a/', o: '' });                 // 23:59 em Lisboa, ainda 14 de julho
  t.mock.timers.setTime(Date.UTC(2026, 6, 14, 23, 30));
  await beacon(env, { c: '/b/', o: '' });                 // 00:30 de 15 de julho em Lisboa (ainda 14 em UTC)
  t.mock.timers.setTime(Date.UTC(2026, 11, 14, 23, 59));
  await beacon(env, { c: '/c/', o: '' });                 // inverno: 23:59 de 14 de dezembro
  t.mock.timers.setTime(Date.UTC(2026, 11, 15, 0, 0));
  await beacon(env, { c: '/d/', o: '' });                 // 00:00 de 15 de dezembro
  assert.deepEqual(env.VISITAS.linhas().map((l) => `${l.dia} ${l.caminho}`), ['2026-07-14 /a/', '2026-07-15 /b/', '2026-12-14 /c/', '2026-12-15 /d/']);
});

test('sem a D1, com a D1 em baixo ou com o travão a falhar: 204 sempre, e o registo sem IP, caminho nem origem', async (t) => {
  relogio(t);
  const registo = [];
  for (const m of ['error', 'warn', 'log', 'info']) t.mock.method(console, m, (...a) => registo.push(a.map(String).join(' ')));
  const IP = '203.0.113.77';
  const semD1 = cenario({ VISITAS: undefined });
  assert.equal((await beacon(semD1, { c: '/segredo-a/', o: 'pesquisa.exemplo' }, { ip: IP })).status, 204);
  const emBaixo = cenario();
  emBaixo.VISITAS.falhar = true;
  assert.equal((await beacon(emBaixo, { c: '/segredo-b/', o: 'pesquisa.exemplo' }, { ip: IP })).status, 204);
  assert.equal(emBaixo.VISITAS.pedidos, 1);
  const travaoMau = cenario();
  travaoMau.TRAVAO_VISITAS.falhar = true;
  assert.equal((await beacon(travaoMau, { c: '/segredo-c/', o: 'pesquisa.exemplo' }, { ip: IP })).status, 204);
  assert.deepEqual(travaoMau.VISITAS.linhas(), [linha({ caminho: '/segredo-c/', origem: 'pesquisa.exemplo' })], 'o travão falhou: conta na mesma');
  assert.ok(registo.length >= 2, 'as falhas ficam no registo');
  for (const r of registo) assert.doesNotMatch(r, /203\.0\.113|segredo|pesquisa/, r);
});

/* ---------------------------------------------------------------- visitas(dias) */

test('visitas(dias): só 7, 30 ou 90; outro valor dá null (sem perguntar à D1)', async (t) => {
  relogio(t);
  const env = cenario();
  for (const dias of [5, 0, 1, 31, 365, '30', 30.5, -7, null, undefined, NaN, [30], { dias: 30 }]) {
    assert.equal(await loja(env).visitas(dias), null, String(dias));
  }
  assert.equal(env.VISITAS.pedidos, 0);
});

test('visitas(30) com a tabela vazia: inicio null, os 30 dias a zero, listas vazias', async (t) => {
  relogio(t);
  const env = cenario();
  const r = await loja(env).visitas(30);
  assert.equal(env.VISITAS.pedidos, 1, 'um só pedido à D1 (batch)');
  assert.deepEqual(Object.keys(r), ['dias', 'desde', 'ate', 'inicio', 'total', 'porDia', 'paginas', 'origens', 'paises']);
  assert.equal(r.dias, 30);
  assert.equal(r.desde, '2026-11-15');
  assert.equal(r.ate, HOJE);
  assert.equal(r.inicio, null);
  assert.deepEqual(r.total, { visitas: 0, paginas: 0 });
  assert.equal(r.porDia.length, 30);
  assert.deepEqual(r.porDia[0], { dia: '2026-11-15', visitas: 0, paginas: 0 });
  assert.deepEqual(r.porDia.at(-1), { dia: HOJE, visitas: 0, paginas: 0 });
  assert.ok(r.porDia.every((d) => d.visitas === 0 && d.paginas === 0));
  assert.deepEqual([r.paginas, r.origens, r.paises], [[], [], []]);
});

/* Os dias seguidos, um a um, de `desde` a `ate`. */
function diasSeguidos(desde, ate) {
  const dias = [];
  for (let d = Date.parse(`${desde}T00:00:00Z`); d <= Date.parse(`${ate}T00:00:00Z`); d += 86_400_000) dias.push(new Date(d).toISOString().slice(0, 10));
  return dias;
}

test('visitas(7|30|90): os totais, todos os dias com zeros e por ordem, as listas por ordem, e o inicio', async (t) => {
  relogio(t);
  const env = cenario();
  env.VISITAS.semear([
    { dia: '2026-09-15', caminho: '/', origem: 'direto', pais: 'PT', paginas: 5, visitas: 5 },             // antes dos 90 dias
    { dia: '2026-09-16', caminho: '/loja/', origem: 'google.com', pais: 'PT', paginas: 2, visitas: 2 },    // o 1.º dos 90
    { dia: '2026-11-14', caminho: '/sobre/', origem: 'bing.com', pais: 'DE', paginas: 9, visitas: 9 },    // antes dos 30
    { dia: '2026-11-15', caminho: '/sobre/', origem: 'instagram.com', pais: 'ES', paginas: 3, visitas: 3 }, // o 1.º dos 30
    { dia: '2026-12-07', caminho: '/contactos/', origem: 'direto', pais: 'FR', paginas: 1, visitas: 1 },  // antes dos 7
    { dia: '2026-12-08', caminho: '/', origem: 'direto', pais: 'PT', paginas: 4, visitas: 4 },             // o 1.º dos 7
    { dia: '2026-12-08', caminho: '/', origem: '', pais: 'PT', paginas: 6, visitas: 0 },
    { dia: HOJE, caminho: '/pecas/prato/', origem: 'google.com', pais: 'FR', paginas: 1, visitas: 1 },
    { dia: HOJE, caminho: '/pecas/prato/', origem: '', pais: 'NL', paginas: 2, visitas: 0 },
    { dia: '2026-12-15', caminho: '/', origem: 'direto', pais: 'PT', paginas: 7, visitas: 7 },             // depois de hoje
  ]);

  const r7 = await loja(env).visitas(7);
  assert.deepEqual([r7.dias, r7.desde, r7.ate, r7.inicio], [7, '2026-12-08', HOJE, '2026-09-15']);
  assert.deepEqual(r7.total, { visitas: 5, paginas: 13 });
  assert.deepEqual(r7.porDia, diasSeguidos('2026-12-08', HOJE).map((dia) => ({
    dia, ...(dia === '2026-12-08' ? { visitas: 4, paginas: 10 } : dia === HOJE ? { visitas: 1, paginas: 3 } : { visitas: 0, paginas: 0 }),
  })));
  assert.deepEqual(r7.paginas, [{ caminho: '/', paginas: 10, visitas: 4 }, { caminho: '/pecas/prato/', paginas: 3, visitas: 1 }]);
  assert.deepEqual(r7.origens, [{ origem: 'direto', visitas: 4 }, { origem: 'google.com', visitas: 1 }], 'sem a navegação interna');
  assert.deepEqual(r7.paises, [{ pais: 'PT', visitas: 4 }, { pais: 'FR', visitas: 1 }], 'sem os países só de navegação interna');

  const r30 = await loja(env).visitas(30);
  assert.deepEqual([r30.desde, r30.ate, r30.inicio, r30.porDia.length], ['2026-11-15', HOJE, '2026-09-15', 30]);
  assert.deepEqual(r30.total, { visitas: 9, paginas: 17 });
  // empates: por caminho (ou origem, ou país) a subir
  assert.deepEqual(r30.paginas.map((p) => [p.caminho, p.paginas]), [['/', 10], ['/pecas/prato/', 3], ['/sobre/', 3], ['/contactos/', 1]]);
  assert.deepEqual(r30.origens, [{ origem: 'direto', visitas: 5 }, { origem: 'instagram.com', visitas: 3 }, { origem: 'google.com', visitas: 1 }]);
  assert.deepEqual(r30.paises, [{ pais: 'PT', visitas: 4 }, { pais: 'ES', visitas: 3 }, { pais: 'FR', visitas: 2 }]);

  const r90 = await loja(env).visitas(90);
  assert.deepEqual([r90.desde, r90.ate, r90.inicio], ['2026-09-16', HOJE, '2026-09-15']);
  assert.deepEqual(r90.porDia.map((d) => d.dia), diasSeguidos('2026-09-16', HOJE), 'os 90 dias, cada um uma vez (também na mudança da hora, a 25 out)');
  assert.equal(r90.porDia.length, 90);
  assert.deepEqual(r90.total, { visitas: 20, paginas: 28 });
  assert.equal(r90.porDia.reduce((n, d) => n + d.visitas, 0), r90.total.visitas);
  assert.equal(r90.porDia.reduce((n, d) => n + d.paginas, 0), r90.total.paginas);
  assert.deepEqual(r90.porDia[0], { dia: '2026-09-16', visitas: 2, paginas: 2 });
  assert.deepEqual(r90.origens, [
    { origem: 'bing.com', visitas: 9 }, { origem: 'direto', visitas: 5 }, { origem: 'google.com', visitas: 3 }, { origem: 'instagram.com', visitas: 3 },
  ]);
  assert.deepEqual(r90.paises, [{ pais: 'DE', visitas: 9 }, { pais: 'PT', visitas: 6 }, { pais: 'ES', visitas: 3 }, { pais: 'FR', visitas: 2 }]);
  for (const r of [r7, r30, r90]) {
    const numeros = [r.total.visitas, r.total.paginas, ...r.porDia.flatMap((d) => [d.visitas, d.paginas]), ...r.paginas.flatMap((p) => [p.paginas, p.visitas]),
      ...r.origens.map((o) => o.visitas), ...r.paises.map((p) => p.visitas)];
    assert.ok(numeros.every((n) => Number.isInteger(n) && n >= 0), 'contagens inteiras e ≥ 0');
  }
});

test('visitas: as listas ficam pelos limites (40 páginas, 10 origens, 10 países), das maiores para as menores', async (t) => {
  relogio(t);
  const env = cenario();
  const linhas = [];
  for (let i = 0; i < 45; i++) linhas.push({ dia: HOJE, caminho: `/pecas/p${String(i).padStart(2, '0')}/`, origem: '', pais: 'PT', paginas: i + 1, visitas: 0 });
  const PAISES = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR'];
  for (let i = 0; i < 12; i++) linhas.push({ dia: HOJE, caminho: '/', origem: `o${String(i).padStart(2, '0')}.exemplo`, pais: PAISES[i], paginas: 1, visitas: i + 1 });
  env.VISITAS.semear(linhas);
  const r = await loja(env).visitas(7);
  assert.deepEqual(LIMITES, { paginas: 40, origens: 10, paises: 10 });
  // p44 (45 vistas) … p12 (13): 33 páginas; depois o empate a 12, «/» antes de «/pecas/p11/»; e até p06 (7)
  assert.equal(r.paginas.length, 40);
  assert.deepEqual(r.paginas[0], { caminho: '/pecas/p44/', paginas: 45, visitas: 0 });
  assert.deepEqual(r.paginas.slice(33, 35), [{ caminho: '/', paginas: 12, visitas: 78 }, { caminho: '/pecas/p11/', paginas: 12, visitas: 0 }]);
  assert.deepEqual(r.paginas.at(-1), { caminho: '/pecas/p06/', paginas: 7, visitas: 0 });
  assert.equal(r.origens.length, 10);
  assert.deepEqual(r.origens.map((o) => o.visitas), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  assert.equal(r.origens[0].origem, 'o11.exemplo');
  assert.equal(r.paises.length, 10);
  assert.deepEqual(r.paises.map((p) => p.pais), PAISES.slice(2).reverse());
  assert.deepEqual(r.total, { visitas: 78, paginas: 45 * 46 / 2 + 12 });
});

test('o beacon chega ao painel: o que o /visita conta é o que visitas() devolve', async (t) => {
  relogio(t);
  const env = cenario();
  await beacon(env, { c: '/pecas/taca/', o: 'www.google.pt' });
  await beacon(env, { c: '/loja/', o: 'limascrafts.pt' });
  await beacon(env, { c: '/en/pieces/bowl/', o: '' }, { pais: 'GB' });
  const r = await loja(env).visitas(7);
  assert.equal(r.inicio, HOJE);
  assert.deepEqual(r.total, { visitas: 2, paginas: 3 });
  assert.deepEqual(r.porDia.at(-1), { dia: HOJE, visitas: 2, paginas: 3 });
  assert.deepEqual(r.paginas, [
    { caminho: '/en/pieces/bowl/', paginas: 1, visitas: 1 }, { caminho: '/loja/', paginas: 1, visitas: 0 }, { caminho: '/pecas/taca/', paginas: 1, visitas: 1 },
  ]);
  assert.deepEqual(r.origens, [{ origem: 'direto', visitas: 1 }, { origem: 'google.pt', visitas: 1 }]);
  assert.deepEqual(r.paises, [{ pais: 'GB', visitas: 1 }, { pais: 'PT', visitas: 1 }]);
});

test('visitas: sem a D1, ou com a D1 em baixo, atira (o painel diz que não estão disponíveis)', async (t) => {
  relogio(t);
  await assert.rejects(loja(cenario({ VISITAS: undefined })).visitas(30), /VISITAS/);
  const env = cenario();
  env.VISITAS.falhar = true;
  await assert.rejects(loja(env).visitas(30), /D1_ERROR/);
});
