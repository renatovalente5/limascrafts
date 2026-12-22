// A contagem das visitas num browser de verdade (Playwright, o do carimbo): o que cada página manda ao /visita.
//   node scripts/test-visitas.mjs
// Chegar de outro sítio é uma visita, e a página diz de qual. Andar no site, recarregar e voltar atrás não são: a página
// diz o próprio site, e o contador (worker/encomendas/visitas.js) conta só a página. O assets/js/site.js é o verdadeiro;
// as páginas são de faz-de-conta, só com o data-contar. No Chromium e no WebKit (o do iPhone).
// O Playwright: PLAYWRIGHT=<pasta>, senão o do carimbo ($WEBSITES_DIR/carimbo/node_modules/playwright; sem a variável,
// ~/Websites).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
let pw = null;
for (const c of [process.env.PLAYWRIGHT, join(process.env.WEBSITES_DIR || join(homedir(), 'Websites'), 'carimbo', 'node_modules', 'playwright')].filter(Boolean)) {
  try { pw = createRequire(import.meta.url)(c); break; } catch { /* o seguinte */ }
}
if (!pw) { console.error('FALHA: o Playwright não abre (PLAYWRIGHT=…, ou o do carimbo em $WEBSITES_DIR)'); process.exit(1); }

const SITE_JS = readFileSync(join(RAIZ, 'assets', 'js', 'site.js'));
const avisos = [];
const servidor = createServer((req, res) => {
  const { port } = servidor.address();
  if (req.method === 'POST' && req.url === '/visita') {
    let b = '';
    req.on('data', (c) => { b += c; }).on('end', () => { avisos.push(JSON.parse(b)); res.writeHead(204).end(); });
  } else if (req.url === '/site.js') res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(SITE_JS);
  else {
    // o /fora/ faz de outro sítio (o localhost: outro nome para o mesmo computador); as outras páginas são do site
    const fora = req.url === '/fora/';
    const link = fora ? `http://127.0.0.1:${port}/` : req.url === '/' ? '/loja/' : '/';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(`<!doctype html><title>${req.url}</title><body${fora ? '' : ' data-contar="/visita"'}><a href="${link}">seguir</a>${fora ? '' : '<script src="/site.js"></script>'}`);
  }
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const { port } = servidor.address();

let falhou = 0;
const certo = (sim, texto, achado) => { if (!sim) falhou += 1; console.log(`${sim ? 'ok    ' : 'FALHA '} ${texto}${sim ? '' : `\n         ${JSON.stringify(achado)}`}`); };
for (const motor of ['chromium', 'webkit']) {
  const browser = await pw[motor].launch();
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(10000);
  // um browser comandado por um programa não conta: aqui faz-se passar por um de uma pessoa
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const passo = async (texto, fazer, c, o) => {
    avisos.length = 0;
    await fazer();
    for (let i = 0; i < 50 && !avisos.length; i += 1) await page.waitForTimeout(100);
    await page.waitForTimeout(200);
    certo(avisos.length === 1 && avisos[0].c === c && avisos[0].o === o, `${motor}: ${texto} (${c}, «${o}»)`, avisos);
  };
  await passo('abrir o endereço à mão não tem origem', () => page.goto(`http://127.0.0.1:${port}/`), '/', '');
  await passo('recarregar diz o próprio site', () => page.reload(), '/', '127.0.0.1');
  await page.goto(`http://localhost:${port}/fora/`);
  await passo('chegar de outro sítio diz de qual', () => page.click('a'), '/', 'localhost');
  await passo('recarregar, depois de chegar de outro sítio, diz o próprio site', () => page.reload(), '/', '127.0.0.1');
  await passo('andar no site diz o próprio site', () => page.click('a'), '/loja/', '127.0.0.1');
  await passo('voltar atrás diz o próprio site', () => page.goBack(), '/', '127.0.0.1');
  await browser.close();
}
servidor.close();
console.log(falhou ? `\n${falhou} falharam` : '\ntudo certo');
process.exit(falhou ? 1 : 0);
