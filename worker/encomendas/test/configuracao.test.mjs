/* O wrangler.toml: o domínio, os travões do /checkout e do /visita, a D1 das visitas, a entrada Stock do painel, o
   remetente e o ensaio. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

/* Um leitor de TOML que chega para este ficheiro: tabelas, listas de tabelas, texto, números, booleanos, listas de
   texto e tabelas na linha ({ limit = 5, period = 60 }). Os comentários estão em linhas suas. */
function lerToml(texto) {
  const raiz = {};
  let atual = raiz;
  const descer = (caminho) => caminho.reduce((o, k) => (o[k] ??= {}), raiz);
  const valor = (v) => JSON.parse(v.trim().replace(/^\{(.*)\}$/, (_, d) => `{${d.replace(/([A-Za-z_][A-Za-z0-9_]*)\s*=/g, '"$1":')}}`));
  for (const bruta of texto.split('\n')) {
    const linha = bruta.trim();
    if (!linha || linha.startsWith('#')) continue;
    let m;
    if ((m = /^\[\[([^\]]+)\]\]$/.exec(linha))) {
      const caminho = m[1].split('.');
      const pai = descer(caminho.slice(0, -1));
      (pai[caminho.at(-1)] ??= []).push((atual = {}));
    } else if ((m = /^\[([^\]]+)\]$/.exec(linha))) {
      atual = descer(m[1].split('.'));
    } else if ((m = /^([A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(linha))) {
      atual[m[1]] = valor(m[2]);
    } else {
      throw new Error(`linha que o leitor não conhece: ${linha}`);
    }
  }
  return raiz;
}

const TEXTO = fs.readFileSync(path.resolve(AQUI, '../wrangler.toml'), 'utf8');
const T = lerToml(TEXTO);
const ENSAIO = T.env.ensaio;

test('produção: só o domínio encomendas.limascrafts.pt, sem workers.dev nem pré-visualizações', () => {
  assert.equal(T.name, 'limascrafts-encomendas');
  assert.equal(T.main, 'index.js');
  assert.ok(fs.existsSync(path.resolve(AQUI, '..', T.main)));
  assert.equal(T.workers_dev, false);
  assert.equal(T.preview_urls, false);
  assert.deepEqual(T.routes, [{ pattern: 'encomendas.limascrafts.pt', custom_domain: true }]);
  assert.deepEqual(T.durable_objects.bindings.map((b) => [b.name, b.class_name]), [['ENCOMENDA', 'Encomenda'], ['STOCK', 'LivroDasReservas']]);
  assert.deepEqual(T.migrations, [{ tag: 'v1', new_sqlite_classes: ['Encomenda', 'LivroDasReservas'] }]);
});

test('os registos: só as linhas que o código escreve, sem a de cada pedido (guardava o IP de quem visita o site)', () => {
  assert.deepEqual(T.observability, { logs: { enabled: true, invocation_logs: false } });
  assert.equal(ENSAIO.observability, undefined, 'o ensaio herda esta escolha');
});

test('sem cron (a conta está no teto: 5 de 5)', () => {
  assert.equal(T.triggers, undefined);
  assert.equal(ENSAIO.triggers, undefined);
  assert.doesNotMatch(TEXTO, /crons/);
});

test('os travões: o do /checkout 5 por minuto (1107, 1108 no ensaio) e o do /visita 60 por minuto (1111, 1112 no ensaio)', () => {
  assert.deepEqual(T.ratelimits, [
    { name: 'TRAVAO_CHECKOUT', namespace_id: '1107', simple: { limit: 5, period: 60 } },
    { name: 'TRAVAO_VISITAS', namespace_id: '1111', simple: { limit: 60, period: 60 } },
  ]);
  assert.deepEqual(ENSAIO.ratelimits, [
    { name: 'TRAVAO_CHECKOUT', namespace_id: '1108', simple: { limit: 5, period: 60 } },
    { name: 'TRAVAO_VISITAS', namespace_id: '1112', simple: { limit: 60, period: 60 } },
  ]);
});

test('a D1 das visitas: VISITAS → limascrafts-visitas, com as migrações em migracoes/; o ensaio tem a sua', () => {
  assert.deepEqual(T.d1_databases, [{ binding: 'VISITAS', database_name: 'limascrafts-visitas', database_id: '28c26108-12f2-4ccb-a63d-023835eeba8c', migrations_dir: 'migracoes' }]);
  assert.equal(ENSAIO.d1_databases.length, 1);
  const e = ENSAIO.d1_databases[0];
  assert.deepEqual([e.binding, e.database_name, e.migrations_dir], ['VISITAS', 'limascrafts-visitas-ensaio', 'migracoes']);
  assert.match(e.database_id, /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|POR-CRIAR)$/);
  assert.notEqual(e.database_id, T.d1_databases[0].database_id, 'o ensaio não conta nas visitas a sério');
  const pasta = path.resolve(AQUI, '..', T.d1_databases[0].migrations_dir);
  assert.deepEqual(fs.readdirSync(pasta).filter((f) => f.endsWith('.sql')).sort(), ['0001_visitas.sql']);
});

test('o PAINEL é a entrada Stock do limascrafts-painel, nos dois ambientes; o SITE (o Worker do site) só em produção', () => {
  assert.deepEqual(T.services, [
    { binding: 'PAINEL', service: 'limascrafts-painel', entrypoint: 'Stock' },
    { binding: 'SITE', service: 'limascrafts-site' },
  ], 'produção');
  assert.deepEqual(ENSAIO.services, [{ binding: 'PAINEL', service: 'limascrafts-painel', entrypoint: 'Stock' }], 'ensaio (lê o catálogo pelo CATALOGO_URL, noutra zona)');
});

test('o ensaio: workers.dev, ENSAIO=1, STOCK_RAMO=ensaio-loja, SITE_URL http://127.0.0.1:8957, sem STORE_EMAIL no ficheiro', () => {
  assert.equal(ENSAIO.name, 'limascrafts-encomendas-ensaio');
  assert.equal(ENSAIO.workers_dev, true);
  assert.deepEqual(ENSAIO.routes, [], 'o ensaio não tem rotas (e não herda o domínio de produção)');
  const v = ENSAIO.vars;
  assert.equal(v.ENSAIO, '1');
  assert.equal(v.STOCK_RAMO, 'ensaio-loja');
  assert.equal(v.SITE_URL, 'http://127.0.0.1:8957');
  assert.equal(v.ALLOWED_ORIGINS, 'http://127.0.0.1:8957');
  assert.equal(v.CATALOGO_URL, 'https://limascrafts.pt/loja.json');
  assert.equal(v.STORE_EMAIL, undefined, 'a caixa de testes é um segredo: o repositório é público');
  assert.equal(T.vars.ENSAIO, '');
  assert.equal(T.vars.STOCK_RAMO, 'main');
  assert.equal(T.vars.CATALOGO_URL, '');
  assert.equal(T.vars.STORE_EMAIL, 'limascrafts@gmail.com');
  assert.equal(T.vars.SITE_URL, 'https://limascrafts.pt');
  assert.equal(T.vars.ALLOWED_ORIGINS, 'https://limascrafts.pt');
  assert.equal(T.vars.LOGO_URL, 'https://limascrafts.pt/assets/marca/logo-email.png');
  for (const amb of [T.vars, v]) {
    assert.equal(amb.STRIPE_API_VERSION, '2026-07-29.dahlia');
    for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'PAINEL_SEGREDO']) assert.equal(amb[k], undefined, k);
  }
  assert.doesNotMatch(TEXTO, /(sk|rk)_(live|test)_[A-Za-z0-9]|whsec_[A-Za-z0-9]/);
});

test('o remetente é encomendas@limascrafts.pt, e só ele', () => {
  for (const [nome, amb] of [['produção', T], ['ensaio', ENSAIO]]) {
    assert.deepEqual(amb.send_email, [{ name: 'EMAIL', allowed_sender_addresses: ['encomendas@limascrafts.pt'] }], nome);
    assert.equal(amb.vars.FROM_EMAIL, 'encomendas@limascrafts.pt', nome);
  }
});

test('o ficheiro só tem os emails limascrafts@gmail.com e encomendas@limascrafts.pt', () => {
  const emails = new Set((TEXTO.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map((e) => e.toLowerCase()));
  assert.deepEqual([...emails].sort(), ['encomendas@limascrafts.pt', 'limascrafts@gmail.com']);
});

test('os KV: id de 32 caracteres hexadecimais, ou POR-CRIAR', () => {
  for (const [nome, amb] of [['produção', T], ['ensaio', ENSAIO]]) {
    assert.equal(amb.kv_namespaces.length, 1, nome);
    assert.equal(amb.kv_namespaces[0].binding, 'ORDERS', nome);
    assert.match(amb.kv_namespaces[0].id, /^([0-9a-f]{32}|POR-CRIAR)$/, nome);
  }
  const [a, b] = [T.kv_namespaces[0].id, ENSAIO.kv_namespaces[0].id];
  assert.ok(a === 'POR-CRIAR' || a !== b, 'o ensaio não escreve no KV a sério');
});

test('o index.js exporta as duas classes dos objetos duráveis (a do livro com os métodos RPC) e a entrada Loja do painel', async () => {
  const m = await import('../index.js');
  assert.equal(typeof m.Encomenda, 'function');
  assert.equal(typeof m.LivroDasReservas, 'function');
  for (const nome of ['fetch', 'alarm']) assert.equal(typeof m.Encomenda.prototype[nome], 'function', nome);
  for (const nome of ['reservar', 'estender', 'libertar', 'vender', 'gravada', 'estado', 'pendentesDe', 'alarm']) {
    assert.equal(typeof m.LivroDasReservas.prototype[nome], 'function', nome);
  }
  for (const nome of ['reservasDe', 'anularPendentesDe', 'listarEncomendas', 'verEncomenda', 'mudarEstado', 'reembolsar', 'visitas']) {
    assert.equal(typeof m.Loja.prototype[nome], 'function', nome);
  }
});
