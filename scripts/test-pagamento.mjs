// A página do pedido que paga no site, e a página da encomenda, num browser de verdade (Playwright, o do carimbo).
//   node scripts/test-pagamento.mjs
// Constrói o site em _site-pagamento/ com a API em http://127.0.0.1:8958 (o --api= do build, como o LC_API do
// construir.sh; só para esta prova: nunca é o endereço do Worker verdadeiro), serve-o em 127.0.0.1:8957 e põe em 127.0.0.1:8958 uma API FALSA (node:http) que responde o que cada
// prova escolhe. Nada vai à Stripe nem ao Worker das encomendas.
// O Playwright: PLAYWRIGHT=<pasta>, senão o do carimbo ($WEBSITES_DIR/carimbo/node_modules/playwright; sem a variável,
// ~/Websites). As portas 8957 e 8958 têm de estar livres.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createServer as servidorDeTeste } from 'node:net';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { pecas, maximoDe, aVenda, PORTES, euros } from '../src/util.mjs';
import * as Portes from '../src/lib/portes.mjs';
import { PAISES_UE } from '../src/lib/paises.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASTA = '_site-pagamento';
const PORTA_SITE = 8957;
const PORTA_API = 8958;
const SITE = `http://127.0.0.1:${PORTA_SITE}`;
const API = `http://127.0.0.1:${PORTA_API}`;
const WEBSITES = process.env.WEBSITES_DIR || join(homedir(), 'Websites');

let pw = null;
for (const c of [process.env.PLAYWRIGHT, join(WEBSITES, 'carimbo', 'node_modules', 'playwright')].filter(Boolean)) {
  try { pw = createRequire(import.meta.url)(c); break; } catch { /* o seguinte */ }
}
if (!pw) { console.error('FALHA: o Playwright não abre (PLAYWRIGHT=…, ou o do carimbo em $WEBSITES_DIR)'); process.exit(1); }
const livre = (porta) => new Promise((ok) => { const s = servidorDeTeste().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true))); s.listen(porta, '127.0.0.1'); });
for (const p of [PORTA_SITE, PORTA_API]) if (!(await livre(p))) { console.error(`FALHA: a porta ${p} não está livre`); process.exit(1); }

// ——— o site com o endereço da API falsa ———
const construir = (lingua, limpar) => execFileSync(process.execPath, ['src/build.mjs', `--lingua=${lingua}`, ...(limpar ? ['--limpar'] : []), '--base=', `--site=${SITE}`, `--saida=${PASTA}`, '--versao=1', `--api=${API}`], { cwd: RAIZ, stdio: ['ignore', 'pipe', 'pipe'] });   // (os avisos do conteúdo só saem se a construção falhar)
construir('pt', true);
construir('en', false);

const servidorDoSite = spawn(process.execPath, ['scripts/servir.mjs', String(PORTA_SITE), join(RAIZ, PASTA)], { cwd: RAIZ, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, falha) => { servidorDoSite.stdout.once('data', ok); servidorDoSite.once('exit', () => falha(new Error('o servidor do site não arrancou'))); });

// ——— a API falsa ———
const api = { pedidos: [], opcoes: [], respostas: {}, atrasos: {} };
const reiniciar = () => { api.pedidos = []; api.opcoes = []; api.atrasos = {}; api.respostas = { 'GET /disponivel': [200, { pecas: {} }] }; };
const lerCorpo = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { try { ok(b ? JSON.parse(b) : null); } catch { ok(null); } }); });
const servidorDaApi = createServer(async (req, res) => {
  const u = new URL(req.url, API);
  const cors = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
  if (req.method === 'OPTIONS') { api.opcoes.push(u.pathname); res.writeHead(204, cors); res.end(); return; }
  if (u.pathname === '/stripe-falsa') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><title>Stripe falsa</title><p>página de pagamento falsa</p>'); return; }
  const corpo = await lerCorpo(req);
  const rota = `${req.method} ${u.pathname}`;
  const registo = { rota, consulta: Object.fromEntries(u.searchParams), corpo, tipo: req.headers['content-type'] || '', chegou: Date.now(), respondido: null };
  api.pedidos.push(registo);
  const n = api.pedidos.filter((p) => p.rota === rota).length;
  const f = api.respostas[rota];
  const [estado, json] = typeof f === 'function' ? f(corpo, n, registo.consulta) : f || [404, { erro: 'sem resposta' }];
  if (api.atrasos[rota]) await new Promise((ok) => setTimeout(ok, api.atrasos[rota]));
  registo.respondido = Date.now();
  res.writeHead(estado, { ...cors, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(json));
});
await new Promise((ok) => servidorDaApi.listen(PORTA_API, '127.0.0.1', ok));
const pedidosDe = (rota) => api.pedidos.filter((p) => p.rota === rota);

// ——— as peças das provas (do site de verdade; o peso e as opções ajustam-se no pecas.json que o browser recebe) ———
const boas = pecas.filter((p) => aVenda(p) && typeof p.preco === 'number' && p.peso > 0);
const A = boas.find((p) => maximoDe(p) >= 2 && p.preco * 2 <= 25);          // leva 2
const unicas = boas.filter((p) => maximoDe(p) === 1 && p.preco <= 10);
const [B, D, E] = unicas;                                                    // únicas
const C = boas.find((p) => ![A, B, D, E].includes(p) && maximoDe(p) === 1);  // fica «sem peso» (a rota muda o pecas.json)
assert.ok(A && B && D && E && C, 'faltam peças no content/ para as provas');
const linha = (p, qtd = 1, opcao = null) => ({ id: p.id, opcao, qtd });
const CESTO = [linha(A, 2), linha(B)];
const centimos = (cesto, entrega, zona, semPeso = []) => Portes.contasDoPedido(PORTES, cesto.map((i) => {
  const p = pecas.find((x) => x.id === i.id);
  return { preco: p.preco, peso: semPeso.includes(i.id) ? null : p.peso, qtd: i.qtd };
}), entrega, zona);
const MARIA = { nome: 'Maria Exemplo', email: 'maria@exemplo.pt', telefone: '912345678', morada: 'Rua do Exemplo 1', cp: '8200-001', localidade: 'Albufeira' };

// ——— o browser ———
const browser = await pw.chromium.launch();
const resultados = [];
async function prova(nome, fn) {
  reiniciar();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-PT', timezoneId: 'Europe/Lisbon' });
  ctx.setDefaultTimeout(6000);
  const page = await ctx.newPage();
  const avarias = [];
  page.on('pageerror', (e) => avarias.push(String(e)));
  try {
    await fn({ page, ctx });
    if (avarias.length) throw new Error(`erro na página: ${avarias[0]}`);
    resultados.push([nome, null]);
    console.log(`ok     ${nome}`);
  } catch (e) {
    resultados.push([nome, e]);
    console.log(`FALHA  ${nome}\n         ${String(e.message).split('\n').join('\n         ')}`);
  } finally {
    await ctx.close();
  }
}
/** Um cesto no localStorage (só uma vez por separador: depois de esvaziado, não volta). `mudar(pecas)` ajusta o pecas.json. */
async function semear(ctx, cesto, mudar) {
  await ctx.addInitScript((c) => { if (!sessionStorage.getItem('semeado')) { sessionStorage.setItem('semeado', '1'); localStorage.setItem('limascrafts:pedido', c); } }, JSON.stringify(cesto));
  if (mudar) {
    await ctx.route('**/pecas.json', async (rota) => {
      const r = await rota.fetch();
      const j = await r.json();
      mudar(j);
      await rota.fulfill({ response: r, json: j });
    });
  }
}
const FORM = '[data-pedido-form]';
const campo = (page, nome) => page.locator(`${FORM} [name="${nome}"]`);
async function abrir(page, caminho = '/pedido/') {
  await page.goto(SITE + caminho);
  await page.waitForSelector(`${FORM}:not([hidden])`);
}
async function preencher(page, dados = MARIA, { termos = true } = {}) {
  for (const [k, v] of Object.entries(dados)) await campo(page, k).fill(v);
  if (termos) await campo(page, 'termos').check();
}
const visivel = (page, sel) => page.locator(sel).first().isVisible();
const texto = (page, sel) => page.locator(sel).first().innerText();
const BOTAO = `${FORM} [data-pagar]`;
const semPesoDe = (...ids) => (j) => { for (const p of j) if (ids.includes(p.id)) p.peso = null; };
const URL_STRIPE = `${API}/stripe-falsa`;
const ID_ENC = 'LC-20261210-ABC123';
const CHAVE = 'abcdefghjkmnpqrstuvw';

// ———————————————————————————————————————————————————————————————————————————————————————————— o pedido

await prova('pedido pagável: os campos e «Encomendar e pagar»; sem o email nem o Instagram', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  for (const n of ['nome', 'email', 'telefone', 'morada', 'cp', 'localidade', 'nif', 'notas']) assert.ok(await campo(page, n).isVisible(), `o campo ${n} devia estar à vista`);
  assert.equal(await campo(page, 'email').getAttribute('type'), 'email');
  assert.equal(await campo(page, 'telefone').getAttribute('type'), 'tel');
  assert.equal(await campo(page, 'nif').getAttribute('required'), null, 'o NIF é opcional');
  assert.ok(!(await campo(page, 'local').isVisible()), '«Localidade e país» dá lugar à morada');
  assert.deepEqual(await page.locator(`${FORM} input[name=pagamento]`).evaluateAll((l) => l.map((x) => x.value)), ['cartao', 'mbway', 'multibanco']);
  assert.equal(await campo(page, 'pagamento').first().isChecked(), true, 'o cartão vem marcado');
  assert.equal((await texto(page, BOTAO)).trim(), 'Encomendar e pagar');
  assert.ok(await visivel(page, BOTAO));
  assert.ok(!(await visivel(page, `${FORM} [data-enviar="email"]`)), 'sem o botão do email');
  assert.ok(!(await visivel(page, `${FORM} [data-enviar="instagram"]`)), 'sem o botão do Instagram');
  assert.ok(!(await visivel(page, `${FORM} [data-pedido-motivo]`)), 'sem a frase do porquê');
  const c = centimos(CESTO, 'envio', 'pt');
  assert.ok(c.pagavel);
  assert.ok((await texto(page, '[data-pedido-total]')).includes(euros(c.total / 100)), 'o total com os portes');
  // os controlos desenhados pelo site (as apps da Meta no Android escurecem os do browser) e a lista só clara
  const estilo = await page.evaluate(() => {
    const css = (s) => getComputedStyle(document.querySelector(s));
    return { radio: css('input[name=pagamento]').appearance, caixa: css('input[name=termos]').appearance, pais: css('select[name=pais]').colorScheme };
  });
  assert.equal(estilo.radio, 'none');
  assert.equal(estilo.caixa, 'none');
  assert.equal(estilo.pais, 'light only', 'color-scheme: only light (o Chromium escreve-o «light only»)');
});

await prova('uma peça sem peso, com envio: o email e o Instagram, com a frase do porquê', async ({ page, ctx }) => {
  await semear(ctx, [linha(C), linha(B)], semPesoDe(C.id));
  await abrir(page);
  assert.equal((await texto(page, `${FORM} [data-pedido-motivo]`)).trim(), 'Uma das peças ainda não tem peso. Mande-me o pedido e respondo com os portes.');
  assert.ok(await visivel(page, `${FORM} [data-enviar="email"]`));
  assert.ok(await visivel(page, `${FORM} [data-enviar="instagram"]`));
  assert.ok(!(await visivel(page, BOTAO)), 'sem «Encomendar e pagar»');
  for (const n of ['email', 'telefone', 'morada', 'pagamento', 'termos']) assert.ok(!(await campo(page, n).first().isVisible()), `${n} só serve para pagar`);
  assert.ok(await campo(page, 'local').isVisible(), 'a «Localidade e país» de sempre');
  // faz o que fazia: abre o email já escrito
  await page.evaluate(() => { window.__abrirEmail = (u) => { window.__mailto = u; }; });
  await campo(page, 'nome').fill('Maria Exemplo');
  await campo(page, 'local').fill('Faro, Portugal');
  await page.click(`${FORM} [data-enviar="email"]`);
  const mailto = await page.evaluate(() => window.__mailto);
  assert.ok(mailto && mailto.startsWith('mailto:limascrafts@gmail.com?subject='), mailto);
  assert.ok(decodeURIComponent(mailto).includes('Faro, Portugal'));
  assert.equal(pedidosDe('POST /checkout').length, 0, 'não paga');
});

await prova('atelier: sem morada, e o total sem portes; uma peça sem peso passa a pagar-se online', async ({ page, ctx }) => {
  await semear(ctx, [linha(C), linha(B)], semPesoDe(C.id));
  await abrir(page);
  assert.ok(!(await visivel(page, BOTAO)), 'com envio, esta peça não se paga online');
  await page.check(`${FORM} input[name=entrega][value=atelier]`);
  assert.ok(await visivel(page, BOTAO), 'no atelier não há portes, e o peso não conta');
  assert.ok(!(await visivel(page, `${FORM} [data-enviar="email"]`)));
  assert.ok(!(await visivel(page, `${FORM} [data-pedido-motivo]`)));
  for (const n of ['morada', 'cp', 'localidade', 'pais']) assert.ok(!(await campo(page, n).isVisible()), `${n} não se pede no atelier`);
  assert.ok(await campo(page, 'email').isVisible());
  const t = await texto(page, '[data-pedido-total]');
  const soma = (pecas.find((p) => p.id === C.id).preco + pecas.find((p) => p.id === B.id).preco);
  assert.ok(t.includes(euros(soma)) && /atelier/.test(t) && !/Portes/.test(t), t);
  await preencher(page, { nome: MARIA.nome, email: MARIA.email, telefone: MARIA.telefone });
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: Math.round(soma * 100) }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  const corpo = pedidosDe('POST /checkout')[0].corpo;
  assert.equal(corpo.entrega, 'atelier');
  assert.equal(corpo.zona, undefined);
  assert.equal(corpo.total_cents, Math.round(soma * 100));
  assert.equal(corpo.cliente.morada, undefined);
});

await prova('as notas seguem no /checkout', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  await preencher(page);
  await campo(page, 'notas').fill('Para oferecer no Natal.\nSe puder, com um laço.');
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: 1 }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  assert.equal(pedidosDe('POST /checkout')[0].corpo.notas, 'Para oferecer no Natal.\nSe puder, com um laço.');
});

await prova('no computador, os dados à esquerda e o resumo à direita (peças, pagamento, total e botão), fixo ao descer', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  const caixa = (sel) => page.locator(sel).first().boundingBox();
  const dados = await caixa('[data-pedido-dados]'), resumo = await caixa('[data-pedido-resumo]');
  assert.ok(dados && resumo, 'há os dados e o resumo');
  assert.ok(dados.x + dados.width <= resumo.x, 'o resumo fica à direita dos dados');
  assert.ok(Math.abs(dados.y - resumo.y) < 2, 'lado a lado, a começar à mesma altura');
  for (const sel of ['[data-pedido-lista]', `${FORM} input[name=pagamento]`, `${FORM} [name=termos]`, '[data-pedido-total]', BOTAO]) {
    const b = await caixa(sel);
    assert.ok(b.x >= resumo.x - 1 && b.x + b.width <= resumo.x + resumo.width + 1, `${sel} devia estar no resumo`);
  }
  for (const n of ['nome', 'email', 'telefone', 'nif', 'morada', 'cp', 'localidade', 'notas']) {
    const b = await caixa(`${FORM} [name="${n}"]`);
    assert.ok(b.x + b.width <= dados.x + dados.width + 1, `o campo ${n} devia estar nos dados`);
  }
  // os campos dois a dois: o email ao lado do nome, o NIF ao lado do telefone
  const [nome, email, tel, nif] = await Promise.all(['nome', 'email', 'telefone', 'nif'].map((n) => caixa(`${FORM} [name="${n}"]`)));
  assert.ok(Math.abs(nome.y - email.y) < 2 && email.x > nome.x, 'o email ao lado do nome');
  assert.ok(Math.abs(tel.y - nif.y) < 2 && nif.x > tel.x, 'o NIF ao lado do telefone');
  // ao descer até ao fim dos dados, o resumo continua à vista
  await page.evaluate(() => { const d = document.querySelector('[data-pedido-dados]').getBoundingClientRect(); window.scrollTo(0, d.bottom + scrollY - innerHeight); });
  await page.waitForTimeout(100);
  const r = await page.evaluate(() => { const x = document.querySelector('[data-pedido-resumo]').getBoundingClientRect(); return { top: x.top, bottom: x.bottom, h: innerHeight }; });
  assert.ok(r.top >= 0 && r.bottom <= r.h, `o resumo devia continuar à vista (${JSON.stringify(r)})`);
});

await prova('no telemóvel, as peças em cima, depois os dados, e o pagamento e o botão no fim', async ({ page, ctx }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await semear(ctx, CESTO);
  await abrir(page);
  const caixa = (sel) => page.locator(sel).first().boundingBox();
  const [lista, dados, pag, botao] = await Promise.all(['[data-pedido-lista]', '[data-pedido-dados]', `${FORM} input[name=pagamento]`, BOTAO].map(caixa));
  assert.ok(lista.y + lista.height <= dados.y, 'as peças antes dos dados');
  assert.ok(dados.y + dados.height <= pag.y, 'o pagamento depois dos dados');
  assert.ok(pag.y < botao.y, 'o botão no fim');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'nada sai para o lado');
});

await prova('no telemóvel, «Encomendar e pagar» com os dados por preencher: o nome do campo que falta fica à vista, abaixo do topo', async ({ page, ctx }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await semear(ctx, CESTO);
  await abrir(page);
  await page.locator(BOTAO).click();
  await page.waitForFunction(() => document.activeElement?.matches('[data-pedido-form] input, [data-pedido-form] select'));
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => {
    const campo = document.activeElement;
    const rotulo = campo.closest('label');
    return { nome: campo.name, rotulo: rotulo ? Math.round(rotulo.getBoundingClientRect().top) : null, topo: Math.round(document.querySelector('.topo').getBoundingClientRect().bottom) };
  });
  assert.equal(r.nome, 'nome', 'o primeiro campo que falta é o nome');
  assert.ok(r.rotulo !== null && r.rotulo >= r.topo, `o nome do campo devia ficar abaixo do topo (${JSON.stringify(r)})`);
});

await prova('as marcas do pagamento: Visa, Mastercard, Apple Pay e Google Pay no cartão; os logótipos do MB WAY e do Multibanco', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  await page.waitForFunction(() => [...document.querySelectorAll('[data-pedido-form] fieldset img')].every((i) => i.complete));
  const opcoes = await page.locator(`${FORM} input[name=pagamento]`).evaluateAll((l) => l.map((x) => {
    const r = x.closest('label');
    return { nome: r.textContent.replace(/\s+/g, ' ').trim(), marcas: [...r.querySelectorAll('img')].map((i) => ({ alt: i.alt, src: i.getAttribute('src'), ok: i.naturalWidth > 0, h: Math.round(i.getBoundingClientRect().height) })) };
  }));
  assert.deepEqual(opcoes.map((o) => o.nome), ['Cartão', 'MB WAY', 'Multibanco']);
  assert.deepEqual(opcoes[0].marcas.map((m) => m.alt), ['Visa', 'Mastercard', 'Apple Pay', 'Google Pay']);
  assert.deepEqual(opcoes.slice(1).map((o) => o.marcas.map((m) => m.alt)), [[''], ['']], 'o nome já está escrito ao lado');
  const todas = opcoes.flatMap((o) => o.marcas);
  assert.deepEqual(todas.map((m) => m.src.replace(/^.*\/assets\/pagamentos\//, '')), ['visa.svg', 'mastercard.svg', 'applepay.svg', 'googlepay.svg', 'mbway.svg', 'multibanco.svg']);
  assert.ok(todas.every((m) => m.ok), 'todos os logótipos carregam');
  assert.equal(new Set(todas.map((m) => m.h)).size, 1, `todos à mesma altura (a Apple e a Google não deixam a deles mais pequena): ${todas.map((m) => m.h)}`);
});

await prova('com todas as peças indisponíveis, ficam as peças (com «Tirar») e saem os dados e o botão', async ({ page, ctx }) => {
  await semear(ctx, [linha(B)]);
  api.respostas['GET /disponivel'] = [200, { pecas: { [B.id]: { reservadas: 1, vendidas: 0, ate: new Date(Date.now() + 600_000).toISOString(), multibanco: false } } }];
  await page.goto(SITE + '/pedido/');
  await page.waitForFunction(() => document.querySelector('.item__esgotada'));
  assert.ok(await visivel(page, '.item'), 'a peça continua à vista');
  assert.ok(await visivel(page, '.item__tirar'), 'com o «Tirar»');
  assert.ok(!(await visivel(page, '[data-pedido-dados]')), 'sem os dados');
  assert.ok(!(await visivel(page, BOTAO)), 'sem o botão de pagar');
  assert.ok(!(await visivel(page, '[data-pedido-vazio]')), 'não diz que está vazio');
});

await prova('o MB WAY está sempre à vista; sem telemóvel português, a frase fica no telefone e não se manda', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  const mb = `${FORM} input[name=pagamento][value=mbway]`;
  assert.ok(await visivel(page, mb), 'sem telefone, o MB WAY já se vê');
  await campo(page, 'telefone').fill('+34 612 345 678');
  assert.ok(await visivel(page, mb), 'com um telefone espanhol continua à vista');
  await page.check(mb);
  await preencher(page, { ...MARIA, telefone: '+34 612 345 678' });
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('[data-pedido-form] [name=telefone]').validationMessage !== '');
  assert.equal(await campo(page, 'telefone').evaluate((x) => x.validationMessage), 'O MB WAY precisa de um telemóvel português.');
  assert.equal(pedidosDe('POST /checkout').length, 0, 'não chama o Worker');
  assert.equal(await page.locator(mb).isChecked(), true, 'o MB WAY continua escolhido');
  await campo(page, 'telefone').fill('812345678');
  assert.equal(await campo(page, 'telefone').evaluate((x) => x.validationMessage), '', 'a frase sai quando o telefone muda');
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('[data-pedido-form] [name=telefone]').validationMessage !== '');
  assert.equal(pedidosDe('POST /checkout').length, 0, 'um 81 não é telemóvel');
  // com o cartão, qualquer telefone serve: a frase do MB WAY sai ao mudar o pagamento
  await page.check(`${FORM} input[name=pagamento][value=cartao]`);
  assert.equal(await campo(page, 'telefone').evaluate((x) => x.validationMessage), '', 'a frase sai ao escolher o cartão');
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: 1 }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  assert.equal(pedidosDe('POST /checkout')[0].corpo.pagamento, 'cartao');
});

await prova('o MB WAY com telemóvel português (com ou sem o +351) segue no /checkout', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  await page.check(`${FORM} input[name=pagamento][value=mbway]`);
  await preencher(page, { ...MARIA, telefone: '+351 962 222 222' });
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: 1 }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  assert.equal(pedidosDe('POST /checkout')[0].corpo.pagamento, 'mbway');
  assert.equal(pedidosDe('POST /checkout')[0].corpo.cliente.telefone, '+351 962 222 222');
});

await prova('UE: a lista de países, sem Portugal', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  assert.ok(!(await campo(page, 'pais').isVisible()), 'em Portugal não há país a escolher');
  await page.check(`${FORM} input[name=zona][value=ue]`);
  assert.ok(await campo(page, 'pais').isVisible());
  const opcoes = await campo(page, 'pais').locator('option').evaluateAll((l) => l.map((o) => [o.value, o.textContent.trim()]));
  assert.equal(opcoes[0][0], '', 'a primeira linha pede para escolher');
  assert.deepEqual(opcoes.slice(1).map((o) => o[0]), PAISES_UE.map((p) => p.id));
  assert.ok(!opcoes.some((o) => o[0] === 'PT' || o[1] === 'Portugal'), 'sem Portugal');
  assert.deepEqual(opcoes.slice(1).map((o) => o[1]), PAISES_UE.map((p) => p.pt));
  // o país é obrigatório, e vai no pedido
  await preencher(page, { ...MARIA, cp: '75001', localidade: 'Paris' });
  await page.click(BOTAO);
  assert.equal(pedidosDe('POST /checkout').length, 0, 'sem país, não segue');
  await campo(page, 'pais').selectOption('FR');
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: 1 }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  const corpo = pedidosDe('POST /checkout')[0].corpo;
  assert.equal(corpo.zona, 'ue');
  assert.equal(corpo.cliente.pais, 'FR');
  assert.equal(corpo.cliente.cp, '75001');
});

await prova('submeter manda o total que se vê e a língua, e vai para o url da resposta', async ({ page, ctx }) => {
  const opcao = (j) => { const p = j.find((x) => x.id === A.id); p.opcoes = { rotulo: 'Cor', valores: [{ id: 'azul', rotulo: 'Azul' }, { id: 'verde', rotulo: 'Verde' }] }; };
  await semear(ctx, [linha(A, 2, 'azul'), linha(B)], opcao);
  await abrir(page);
  const mostrado = await texto(page, '[data-pedido-total]');
  const c = centimos(CESTO, 'envio', 'pt');
  assert.ok(mostrado.includes(euros(c.total / 100)));
  await preencher(page, { ...MARIA, nif: '' });
  await campo(page, 'pagamento').nth(2).check();
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: c.total }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  const corpo = pedidosDe('POST /checkout')[0].corpo;
  assert.equal(corpo.lingua, 'pt');
  assert.equal(corpo.total_cents, c.total, 'o total que a página mostra, em cêntimos');
  assert.deepEqual(corpo.linhas, [{ id: A.id, opcao: 'azul', qtd: 2 }, { id: B.id, opcao: null, qtd: 1 }]);
  assert.equal(corpo.entrega, 'envio');
  assert.equal(corpo.zona, 'pt');
  assert.equal(corpo.pagamento, 'multibanco');
  assert.equal(corpo.termos, true);
  assert.deepEqual(corpo.cliente, { nome: MARIA.nome, email: MARIA.email, telefone: MARIA.telefone, morada: MARIA.morada, cp: MARIA.cp, localidade: MARIA.localidade });
  assert.equal(corpo.notas, undefined);
});

await prova('409 preços: o total passa a ser o do servidor e a página pede para confirmar; o 2.º clique passa', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  await preencher(page);
  const pa = pecas.find((p) => p.id === A.id), pb = pecas.find((p) => p.id === B.id);
  const novoA = pa.preco + 1;
  const subtotal = (novoA * 2 + pb.preco) * 100, portes = 700, total = subtotal + portes;
  const frase = 'Os preços mudaram entretanto. Confirme o total e carregue outra vez em «Encomendar e pagar».';
  api.respostas['POST /checkout'] = (corpo, n) => (n === 1
    ? [409, { erro: frase, motivo: 'precos', total_cents: total, linhas: [{ id: A.id, preco: novoA }, { id: B.id, preco: pb.preco }], portes_cents: portes }]
    : [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: corpo.total_cents }]);
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('[data-pedido-aviso]') && !document.querySelector('[data-pedido-aviso]').hidden);
  assert.equal((await texto(page, '[data-pedido-aviso]')).trim(), frase);
  const t = await texto(page, '[data-pedido-total]');
  assert.ok(t.includes(euros(total / 100)), `o total do servidor: ${t}`);
  assert.ok(t.includes(euros(portes / 100)), `os portes do servidor: ${t}`);
  assert.ok((await texto(page, '.item .item__preco')).includes(euros(novoA * 2)), 'o preço novo na linha');
  assert.equal(await page.locator(BOTAO).isDisabled(), false, 'o botão volta a servir');
  assert.equal(pedidosDe('POST /checkout').length, 1, 'a página não repete sozinha');
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  const pedidos = pedidosDe('POST /checkout');
  assert.equal(pedidos.length, 2, 'dois pedidos: sem ciclo');
  assert.equal(pedidos[1].corpo.total_cents, total, 'o 2.º clique manda o total que o servidor deu');
});

await prova('409 reservada: a linha diz «Reservada…» e não conta', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  await preencher(page);
  const daqui = (ms) => new Date(Date.now() + ms).toISOString();
  api.respostas['POST /checkout'] = [409, { erro: 'esta peça está reservada neste momento.', motivo: 'reservada', linha: 0, ate: daqui(20 * 60_000) }];
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('.item__esgotada'));
  assert.equal((await texto(page, '.item__esgotada')).trim(), 'Reservada: alguém está a pagá-la; volte a tentar daqui a pouco.');
  const so = centimos([linha(B)], 'envio', 'pt');
  assert.ok((await texto(page, '[data-pedido-total]')).includes(euros(so.total / 100)), 'só conta a outra peça');
  assert.equal(await page.locator('.item').count(), 2, 'a linha continua à vista');
  // uma reserva de Multibanco dura dias: o /disponivel, que sabe qual é, diz até quando
  await page.reload();
  await page.waitForSelector(`${FORM}:not([hidden])`);
  await preencher(page);
  api.respostas['POST /checkout'] = () => {
    api.respostas['GET /disponivel'] = [200, { pecas: { [B.id]: { reservadas: 1, vendidas: 0, ate: daqui(3 * 86_400_000), multibanco: true } } }];
    return [409, { erro: 'esta peça está reservada neste momento.', motivo: 'reservada', linha: 1, ate: daqui(3 * 86_400_000) }];
  };
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('.item__esgotada'));
  await page.waitForFunction(() => /^Reservada até/.test((document.querySelector('.item__esgotada') || {}).textContent || ''));
  assert.match((await texto(page, '.item__esgotada')).trim(), /^Reservada até \d{1,2} de \p{L}+\.$/u);
  // vendida entretanto: «Esgotada»
  api.respostas['GET /disponivel'] = [200, { pecas: {} }];
  await page.reload();
  await page.waitForSelector(`${FORM}:not([hidden])`);
  await preencher(page);
  api.respostas['POST /checkout'] = [409, { erro: 'esta peça acabou de ser vendida.', motivo: 'vendida', linha: 1, ate: null }];
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('.item__esgotada'));
  assert.equal((await texto(page, '.item__esgotada')).trim(), 'Esgotada');
});

await prova('ao abrir, uma peça reservada: «Reservada: alguém está a pagá-la…» ou «Reservada até <dia>.»', async ({ page, ctx }) => {
  await semear(ctx, [linha(A, 2), linha(B), linha(D), linha(E)]);
  const tresDias = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const maxA = maximoDe(A);
  api.respostas['GET /disponivel'] = [200, { pecas: {
    [A.id]: { reservadas: maxA - 1, vendidas: 0, ate: new Date(Date.now() + 600_000).toISOString(), multibanco: false },   // livres 1 < 2
    [B.id]: { reservadas: 1, vendidas: 0, ate: tresDias, multibanco: true },
    [D.id]: { reservadas: 0, vendidas: 1, ate: null, multibanco: false },
  } }];
  await abrir(page);
  await page.waitForFunction(() => document.querySelectorAll('.item__esgotada').length === 3);
  assert.equal(pedidosDe('GET /disponivel')[0].consulta.ids, [A.id, B.id, D.id, E.id].join(','));
  const dizem = await page.locator('.item').evaluateAll((l) => l.map((i) => [i.querySelector('.item__nome').textContent, (i.querySelector('.item__esgotada') || {}).textContent || '']));
  const nome = (p) => pecas.find((x) => x.id === p.id).nome;
  assert.deepEqual(dizem[0], [nome(A), 'Reservada: alguém está a pagá-la; volte a tentar daqui a pouco.']);
  assert.match(dizem[1][1], /^Reservada até \d{1,2} de \p{L}+\.$/u);
  assert.equal(dizem[2][1], 'Esgotada');
  assert.equal(dizem[3][1], '');
  const so = centimos([linha(E)], 'envio', 'pt');
  assert.ok((await texto(page, '[data-pedido-total]')).includes(euros(so.total / 100)), 'só conta a que está livre');
  // com uma a menos no pedido, a peça volta a caber e deixa de estar marcada
  await page.click('[data-k-menos="0"]');
  await page.waitForFunction(() => document.querySelectorAll('.item__esgotada').length === 2);
  // o /disponivel falha: a página segue sem avisos (o /checkout confere tudo outra vez)
  api.respostas['GET /disponivel'] = [500, { erro: 'avaria' }];
  await page.reload();
  await page.waitForSelector(`${FORM}:not([hidden])`);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.item__esgotada').count(), 0, 'sem avisos');
  assert.ok(await visivel(page, BOTAO));
});

await prova('400 com campo: a frase fica no campo; 429 e 503: mostra o erro', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  await preencher(page);
  api.respostas['POST /checkout'] = [400, { erro: 'Indique um código postal do continente, como 2735-000.', campo: 'cp' }];
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('[data-pedido-form] [name=cp]').validationMessage !== '');
  assert.equal(await campo(page, 'cp').evaluate((x) => x.validationMessage), 'Indique um código postal do continente, como 2735-000.');
  await campo(page, 'cp').fill('8200-002');
  assert.equal(await campo(page, 'cp').evaluate((x) => x.validationMessage), '', 'a frase sai quando o campo muda');
  api.respostas['POST /checkout'] = [429, { erro: 'Foram muitos pedidos seguidos. Espere um minuto e tente outra vez.' }];
  await page.click(BOTAO);
  await page.waitForFunction(() => { const a = document.querySelector('[data-pedido-aviso]'); return a && !a.hidden; });
  assert.equal((await texto(page, '[data-pedido-aviso]')).trim(), 'Foram muitos pedidos seguidos. Espere um minuto e tente outra vez.');
  api.respostas['POST /checkout'] = [503, { erro: 'Não consegui confirmar as peças. Tente daqui a pouco.' }];
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('[data-pedido-aviso]').textContent.includes('confirmar as peças'));
  assert.equal(await page.locator(BOTAO).isDisabled(), false);
});

// ———————————————————————————————————————————————————————————————————————————————————————————— a página da encomenda

const dizEncomenda = (extra = {}) => ({ id: ID_ENC, estado: 'paga', lingua: 'pt', entrega: 'envio', linhas: [{ nome: 'Peça', qtd: 1, preco: 1000 }], subtotal: 1000, portes: 500, total: 1500, ...extra });

await prova('/encomenda/ paga: o obrigado, e o pedido fica vazio', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['GET /encomenda'] = [200, dizEncomenda()];
  await page.goto(`${SITE}/encomenda/?e=${ID_ENC}&c=${CHAVE}&s=cs_test_abcdefghijk`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Obrigada'));
  assert.equal((await texto(page, 'section[data-encomenda] p')).trim(), `Obrigada! A encomenda ${ID_ENC} está paga. Mandei-lhe um email com o resumo.`);
  assert.deepEqual(pedidosDe('GET /encomenda')[0].consulta, { e: ID_ENC, c: CHAVE, s: 'cs_test_abcdefghijk' });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('limascrafts:pedido') || '[]').length), 0, 'o cesto esvaziou');
  assert.ok(!(await visivel(page, '[data-pedido-contador]')), 'o contador do cabeçalho também');
  assert.ok((await page.locator('meta[name=robots]').getAttribute('content')).includes('noindex'));
  await page.goto(`${SITE}/pedido/`);
  await page.waitForSelector('[data-pedido-vazio]:not([hidden])');
  assert.ok(!(await visivel(page, FORM)));
  assert.equal(pedidosDe('GET /encomenda').length, 1, 'uma paga não volta a perguntar');
});

await prova('/encomenda/ com Multibanco: a entidade, a referência, o valor e a validade', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  const validade = Math.floor(Date.UTC(2026, 11, 20, 12) / 1000);
  api.respostas['GET /encomenda'] = [200, dizEncomenda({ estado: 'pendente', multibanco: { entidade: '12345', referencia: '123456789', valor: 1550, validade, url: null } })];
  await page.goto(`${SITE}/encomenda/?e=${ID_ENC}&c=${CHAVE}&s=cs_test_abcdefghijk`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  const t = (await texto(page, 'section[data-encomenda]')).replace(/\s+/g, ' ');
  for (const x of ['Entidade 12345', 'Referência 123 456 789', 'Valor 15,50 €', 'Validade 20 de dezembro']) assert.ok(t.includes(x), `falta «${x}» em: ${t}`);
  assert.ok(t.includes('Mandei-lhe também estes dados por email. A peça fica guardada até 20 de dezembro.'), t);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('limascrafts:pedido') || '[]').length), 0, 'o cesto esvaziou');
  assert.equal(pedidosDe('GET /encomenda').length, 1, 'com a referência, não volta a perguntar');
});

await prova('/encomenda/?cancelado=: chama o desistir, e as peças continuam no pedido', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['POST /encomenda/desistir'] = [200, { estado: 'expirou' }];
  await page.goto(`${SITE}/encomenda/?cancelado=${ID_ENC}&c=${CHAVE}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Cancelou'));
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('Cancelou o pagamento. As peças continuam no seu pedido.'));
  const p = pedidosDe('POST /encomenda/desistir');
  assert.equal(p.length, 1);
  assert.deepEqual(p[0].corpo, { e: ID_ENC, c: CHAVE });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('limascrafts:pedido')).length), 2, 'o cesto fica');
  await page.click('section[data-encomenda] a[href$="/pedido/"]');
  await page.waitForSelector(`${FORM}:not([hidden])`);
  assert.equal(await page.locator('.item').count(), 2, 'as peças continuam no pedido');
});

await prova('/encomenda/ expirou ou falhou: o pagamento não chegou a ser feito, e o cesto fica', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  for (const estado of ['expirou', 'falhou']) {
    api.respostas['GET /encomenda'] = [200, dizEncomenda({ estado })];
    await page.goto(`${SITE}/encomenda/?e=${ID_ENC}&c=${CHAVE}&s=cs_test_abcdefghijk`);
    await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('não chegou'));
    assert.ok((await texto(page, 'section[data-encomenda]')).includes('O pagamento não chegou a ser feito. As peças continuam no seu pedido.'));
    assert.ok(await visivel(page, 'section[data-encomenda] a[href$="/pedido/"]'));
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('limascrafts:pedido')).length), 2, `${estado}: o cesto fica`);
  }
});

await prova('/encomenda/ pendente: pergunta no máximo 8 vezes, e o cesto fica', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await page.clock.install();
  api.respostas['GET /encomenda'] = [200, dizEncomenda({ estado: 'pendente' })];
  await page.goto(`${SITE}/encomenda/?e=${ID_ENC}&c=${CHAVE}&s=cs_test_abcdefghijk`);
  for (let i = 0; i < 14; i++) { await page.clock.runFor(12_000); await page.waitForTimeout(80); }
  assert.equal(pedidosDe('GET /encomenda').length, 8);
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('Ainda não recebi a confirmação do pagamento.'));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('limascrafts:pedido')).length), 2);
});

const COM_S = `e=${ID_ENC}&c=${CHAVE}&s=cs_test_abcdefghijk`;
const cestoDe = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('limascrafts:pedido') || '[]').length);
const MB_DE = (extra = {}) => dizEncomenda({ estado: 'pendente', multibanco: { entidade: '12345', referencia: '123456789', valor: 1550, validade: Math.floor(Date.UTC(2026, 11, 20, 12) / 1000), url: null }, ...extra });

// «Pagar de outra forma» (10 dez 2026): quem já tem a referência Multibanco muda de ideias; sem isto a peça ficava presa
// até a referência caducar, até para a própria pessoa
await prova('/encomenda/ com Multibanco: «Pagar de outra forma» cancela a referência e põe as peças outra vez no pedido', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['GET /encomenda'] = [200, MB_DE({ linhas: [{ id: A.id, opcao: null, nome: 'A', qtd: 2, preco: 1000 }, { id: B.id, opcao: null, nome: 'B', qtd: 1, preco: 500 }] })];
  api.respostas['POST /encomenda/desistir'] = [200, { estado: 'expirou' }];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  assert.equal(await cestoDe(page), 0, 'com a referência, o cesto esvaziou');
  const t = (await texto(page, 'section[data-encomenda]')).replace(/\s+/g, ' ');
  assert.ok(t.includes('Prefere pagar com cartão ou MB WAY? Cancelo esta referência e as peças voltam ao seu pedido.'), t);
  await page.click('section[data-encomenda] button[data-trocar]');
  await page.waitForURL(`${SITE}/pedido/`);
  const p = pedidosDe('POST /encomenda/desistir');
  assert.equal(p.length, 1);
  assert.deepEqual(p[0].corpo, { e: ID_ENC, c: CHAVE, trocar: true });
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('limascrafts:pedido'))), [linha(A, 2), linha(B)]);
  await page.waitForSelector(`${FORM}:not([hidden])`);
});

await prova('«Pagar de outra forma»: sem a certeza de que a referência caiu, diz-o e fica; só com ?s= (sem a chave) não aparece', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['GET /encomenda'] = [200, MB_DE()];
  api.respostas['POST /encomenda/desistir'] = [200, { estado: 'pendente' }];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  await page.waitForSelector('section[data-encomenda] button[data-trocar]');
  await page.click('section[data-encomenda] button[data-trocar]');
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Não consegui cancelar a referência agora'));
  assert.ok(page.url().startsWith(`${SITE}/encomenda/`), page.url());
  assert.equal(await page.isEnabled('section[data-encomenda] button[data-trocar]'), true);
  assert.equal(await cestoDe(page), 0);
  await page.goto(`${SITE}/encomenda/?s=cs_test_abcdefghijk`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  assert.equal(await page.$('section[data-encomenda] button[data-trocar]'), null, 'sem a chave não há botão');
});

await prova('o cesto: um link do email (?e=&c=, sem s) de uma encomenda paga deixa-o como está', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['GET /encomenda'] = [200, dizEncomenda()];
  await page.goto(`${SITE}/encomenda/?e=${ID_ENC}&c=${CHAVE}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Obrigada'));
  assert.equal(await cestoDe(page), 2);
  api.respostas['GET /encomenda'] = [200, MB_DE()];
  await page.reload();
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  assert.equal(await cestoDe(page), 2, 'nem com a referência Multibanco');
});

await prova('o cesto: ?e=&c=&s= esvazia-o uma só vez; aberta outra vez, deixa o cesto novo', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['GET /encomenda'] = [200, dizEncomenda()];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Obrigada'));
  assert.equal(await cestoDe(page), 0);
  await page.evaluate((c) => localStorage.setItem('limascrafts:pedido', c), JSON.stringify([linha(D)]));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Obrigada'));
  assert.equal(await cestoDe(page), 1, 'o cesto novo fica');
});

await prova('o cesto: ?e=&c=&s= com a encomenda enviada deixa-o como está', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['GET /encomenda'] = [200, dizEncomenda({ estado: 'enviada' })];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Obrigada'));
  assert.equal(await cestoDe(page), 2);
});

await prova('a espera: um 500 à 2.ª pergunta e a paga à 3.ª: aparece o obrigado', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await page.clock.install();
  api.respostas['GET /encomenda'] = (c, n) => (n === 1 ? [200, dizEncomenda({ estado: 'pendente' })] : n === 2 ? [500, { erro: 'avaria' }] : [200, dizEncomenda()]);
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  for (let i = 0; i < 4; i++) { await page.clock.runFor(12_000); await page.waitForTimeout(80); }
  assert.equal(pedidosDe('GET /encomenda').length, 3);
  assert.equal((await texto(page, 'section[data-encomenda] p')).trim(), `Obrigada! A encomenda ${ID_ENC} está paga. Mandei-lhe um email com o resumo.`);
});

await prova('a espera: depois de um «pendente», se todas as perguntas falham, às 8 diz que ainda não recebeu a confirmação', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await page.clock.install();
  api.respostas['GET /encomenda'] = (c, n) => (n === 1 ? [200, dizEncomenda({ estado: 'pendente' })] : [500, { erro: 'avaria' }]);
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  for (let i = 0; i < 14; i++) { await page.clock.runFor(12_000); await page.waitForTimeout(80); }
  assert.equal(pedidosDe('GET /encomenda').length, 8);
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('Ainda não recebi a confirmação do pagamento.'));
  assert.equal(await cestoDe(page), 2);
});

await prova('a espera: sem nenhuma resposta, às 8 mostra o erro e não fica a «confirmar»', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await page.clock.install();
  api.respostas['GET /encomenda'] = [500, { erro: 'avaria' }];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  for (let i = 0; i < 14; i++) { await page.clock.runFor(12_000); await page.waitForTimeout(80); }
  assert.equal(pedidosDe('GET /encomenda').length, 8);
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('Não consegui ver a encomenda agora.'));
});

await prova('plural: Multibanco com duas peças diz «As peças ficam guardadas até…»; com uma só, «A peça fica guardada…»', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  const duas = [{ nome: 'Uma', qtd: 1, preco: 1000 }, { nome: 'Outra', qtd: 1, preco: 500 }];
  api.respostas['GET /encomenda'] = [200, MB_DE({ linhas: duas })];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('As peças ficam guardadas até 20 de dezembro.'));
  api.respostas['GET /encomenda'] = [200, MB_DE({ linhas: [{ nome: 'Uma', qtd: 2, preco: 1000 }] })];
  await page.reload();
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('As peças ficam guardadas até 20 de dezembro.'), 'uma linha com 2 unidades também');
  api.respostas['GET /encomenda'] = [200, MB_DE({ linhas: [{ nome: 'Uma', qtd: 1, preco: 1000 }] })];
  await page.reload();
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('A peça fica guardada até 20 de dezembro.'));
});

await prova('plural: ?cancelado= com uma só unidade no pedido diz «A peça continua no seu pedido.»', async ({ page, ctx }) => {
  await semear(ctx, [linha(B)]);
  api.respostas['POST /encomenda/desistir'] = [200, { estado: 'expirou' }];
  await page.goto(`${SITE}/encomenda/?cancelado=${ID_ENC}&c=${CHAVE}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Cancelou'));
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('Cancelou o pagamento. A peça continua no seu pedido.'));
  api.respostas['GET /encomenda'] = [200, dizEncomenda({ estado: 'falhou' })];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('não chegou'));
  assert.ok((await texto(page, 'section[data-encomenda]')).includes('O pagamento não chegou a ser feito. A peça continua no seu pedido.'));
});

await prova('o desistir vai como texto simples, sem preflight', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  api.respostas['POST /encomenda/desistir'] = [200, { estado: 'expirou' }];
  await page.goto(`${SITE}/encomenda/?cancelado=${ID_ENC}&c=${CHAVE}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Cancelou'));
  const p = pedidosDe('POST /encomenda/desistir');
  assert.equal(p.length, 1);
  assert.match(p[0].tipo, /^text\/plain/);
  assert.deepEqual(p[0].corpo, { e: ID_ENC, c: CHAVE });
  assert.deepEqual(api.opcoes, [], 'nenhum OPTIONS');
});

/** Do pedido preenchido até à «página da Stripe» (a falsa), com o checkout a dar a encomenda e a chave. */
async function irParaAStripe(page, ctx, cesto = CESTO) {
  await semear(ctx, cesto);
  await abrir(page);
  await preencher(page);
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: 1 }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
}

await prova('o «Voltar» do browser fecha a página da Stripe; o próximo «Encomendar e pagar» espera pelo desistir', async ({ page, ctx }) => {
  await irParaAStripe(page, ctx);
  api.respostas['POST /encomenda/desistir'] = [200, { estado: 'expirou' }];
  api.atrasos['POST /encomenda/desistir'] = 500;
  await page.goBack();
  await page.waitForSelector(`${FORM}:not([hidden])`);
  await page.waitForFunction(() => true);
  await preencher(page);
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  const d = pedidosDe('POST /encomenda/desistir');
  assert.equal(d.length, 1);
  assert.deepEqual(d[0].corpo, { e: ID_ENC, c: CHAVE });
  const c = pedidosDe('POST /checkout');
  assert.equal(c.length, 2);
  assert.ok(c[1].chegou >= d[0].respondido, 'o 2.º /checkout só depois de o desistir responder');
});

await prova('o «Voltar»: se o desistir diz «feita» (com a sessão), vai para a página da encomenda com ?e=&c=&s=', async ({ page, ctx }) => {
  await irParaAStripe(page, ctx);
  api.respostas['POST /encomenda/desistir'] = [200, { estado: 'paga', feita: true, s: 'cs_test_abcdefghijk' }];
  api.respostas['GET /encomenda'] = [200, dizEncomenda()];
  await page.goBack();
  await page.waitForURL(`${SITE}/encomenda/?e=${ID_ENC}&c=${CHAVE}&s=cs_test_abcdefghijk`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Obrigada'));
  assert.deepEqual(pedidosDe('GET /encomenda')[0].consulta, { e: ID_ENC, c: CHAVE, s: 'cs_test_abcdefghijk' });
});

await prova('chegar a /encomenda/ esquece o checkout: o pedido, aberto depois, não chama o desistir', async ({ page, ctx }) => {
  await irParaAStripe(page, ctx);
  api.respostas['GET /encomenda'] = [200, MB_DE()];
  await page.goto(`${SITE}/encomenda/?${COM_S}`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  await page.goto(`${SITE}/pedido/`);
  await page.waitForTimeout(600);
  assert.equal(pedidosDe('POST /encomenda/desistir').length, 0);
});

await prova('o total: um 409 «preços» e depois um 409 de uma linha reservada: o total que se vê e se manda não conta a linha', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page);
  await preencher(page);
  const pa = pecas.find((p) => p.id === A.id), pb = pecas.find((p) => p.id === B.id);
  const novoA = pa.preco + 1;
  const total1 = (novoA * 2 + pb.preco) * 100 + 700;
  api.respostas['POST /checkout'] = (corpo, n) => (n === 1
    ? [409, { erro: 'Os preços mudaram.', motivo: 'precos', total_cents: total1, linhas: [{ id: A.id, preco: novoA }, { id: B.id, preco: pb.preco }], portes_cents: 700 }]
    : n === 2 ? [409, { erro: 'reservada.', motivo: 'reservada', linha: 0, ate: new Date(Date.now() + 600_000).toISOString() }]
      : [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: corpo.total_cents }]);
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('[data-pedido-aviso]') && !document.querySelector('[data-pedido-aviso]').hidden);
  assert.ok((await texto(page, '[data-pedido-total]')).includes(euros(total1 / 100)), 'o total do servidor');
  await page.click(BOTAO);
  await page.waitForFunction(() => document.querySelector('.item__esgotada'));
  const so = centimos([linha(B)], 'envio', 'pt');
  const visto = await texto(page, '[data-pedido-total]');
  assert.ok(visto.includes(euros(so.total / 100)) && !visto.includes(euros(total1 / 100)), `o total sem a linha: ${visto}`);
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  const c = pedidosDe('POST /checkout');
  assert.equal(c.length, 3);
  assert.equal(c[2].corpo.total_cents, so.total, 'o que se manda é o que se vê');
  assert.deepEqual(c[2].corpo.linhas.map((l) => l.id), [B.id]);
});

// ———————————————————————————————————————————————————————————————————————————————————————————— inglês

await prova('em inglês: /en/order/ e /en/order-status/, com os textos em inglês', async ({ page, ctx }) => {
  await semear(ctx, CESTO);
  await abrir(page, '/en/order/');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en-GB');
  assert.equal((await texto(page, BOTAO)).trim(), 'Order and pay');
  for (const x of ['Email', 'Phone', 'Address', 'Postcode', 'Town or city']) assert.ok((await page.locator(`${FORM}`).innerText()).includes(x), `falta «${x}»`);
  assert.deepEqual((await page.locator(`${FORM} input[name=pagamento]`).evaluateAll((l) => l.map((x) => x.closest('label').textContent.trim()))), ['Card', 'MB WAY', 'Multibanco']);
  await page.check(`${FORM} input[name=zona][value=ue]`);
  const paises = await campo(page, 'pais').locator('option').allTextContents();
  assert.ok(paises.includes('Germany') && !paises.includes('Alemanha') && !paises.includes('Portugal'));
  const c = centimos(CESTO, 'envio', 'ue');
  assert.ok(c.pagavel, 'a UE paga-se');
  await preencher(page, { ...MARIA, cp: '10115', localidade: 'Berlin' });
  await campo(page, 'pais').selectOption('DE');
  api.respostas['POST /checkout'] = [200, { encomenda: ID_ENC, chave: CHAVE, url: URL_STRIPE, total_cents: c.total }];
  await page.click(BOTAO);
  await page.waitForURL(URL_STRIPE);
  const corpo = pedidosDe('POST /checkout')[0].corpo;
  assert.equal(corpo.lingua, 'en');
  assert.equal(corpo.total_cents, c.total);
  // a página da encomenda
  api.respostas['GET /encomenda'] = [200, dizEncomenda({ lingua: 'en' })];
  await page.goto(`${SITE}/en/order-status/?e=${ID_ENC}&c=${CHAVE}&s=cs_test_abcdefghijk`);
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('Thank you'));
  assert.equal((await texto(page, 'section[data-encomenda] p')).trim(), `Thank you! Order ${ID_ENC} is paid. I’ve emailed you a summary.`);
  api.respostas['GET /encomenda'] = [200, dizEncomenda({ estado: 'pendente', lingua: 'en', multibanco: { entidade: '12345', referencia: '123456789', valor: 1550, validade: Math.floor(Date.UTC(2026, 11, 20, 12) / 1000), url: null } })];
  await page.reload();
  await page.waitForFunction(() => document.querySelector('section[data-encomenda]').textContent.includes('12345'));
  const t = (await texto(page, 'section[data-encomenda]')).replace(/\s+/g, ' ');
  for (const x of ['Entity 12345', 'Reference 123 456 789', 'Amount €15.50', 'Valid until 20 December', 'I’ve also emailed you these details. The piece is held for you until 20 December.']) assert.ok(t.includes(x), `falta «${x}» em: ${t}`);
});

// ——— o fim ———
await browser.close();
servidorDoSite.kill();
servidorDaApi.close();
const falhadas = resultados.filter(([, e]) => e);
console.log(`\n${resultados.length - falhadas.length} de ${resultados.length} provas passam.`);
process.exit(falhadas.length ? 1 : 0);
