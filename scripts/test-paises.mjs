// Os países da UE e os meios de pagamento (src/lib/paises.mjs e src/lib/pagamentos.mjs), partilhados pelo site e pelo
// Worker das encomendas.
//   node scripts/test-paises.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAISES_UE, paisDaUe, nomeDoPais } from '../src/lib/paises.mjs';
import { MEIOS_DE_PAGAMENTO, NOMES_DOS_PAGAMENTOS } from '../src/lib/pagamentos.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
let passou = 0;
const falhas = [];
function prova(nome, f) {
  try { f(); passou++; } catch (e) { falhas.push(`✗ ${nome}\n    ${String(e.message).split('\n').join('\n    ')}`); }
}

prova('são 26 países da UE, sem Portugal nem o Reino Unido', () => {
  assert.equal(PAISES_UE.length, 26);
  const ids = PAISES_UE.map((p) => p.id);
  assert.ok(!ids.includes('PT'));
  assert.ok(!ids.includes('GB'));
  assert.ok(ids.includes('GR'));
});
prova('os ids não se repetem e cada país tem nome em PT e em EN', () => {
  assert.equal(new Set(PAISES_UE.map((p) => p.id)).size, PAISES_UE.length);
  for (const p of PAISES_UE) {
    assert.match(p.id, /^[A-Z]{2}$/);
    assert.ok(p.pt && p.en, p.id);
  }
});
prova('a lista está congelada e por ordem do nome em PT', () => {
  assert.ok(Object.isFrozen(PAISES_UE));
  const nomes = PAISES_UE.map((p) => p.pt);
  assert.deepEqual(nomes, [...nomes].sort((a, b) => a.localeCompare(b, 'pt')));
});
prova('paisDaUe', () => {
  assert.equal(paisDaUe('ES'), true);
  assert.equal(paisDaUe('PT'), false);
  assert.equal(paisDaUe('GB'), false);
  assert.equal(paisDaUe(undefined), false);
});
prova('nomeDoPais', () => {
  assert.equal(nomeDoPais('ES', 'pt'), 'Espanha');
  assert.equal(nomeDoPais('ES', 'en'), 'Spain');
  assert.equal(nomeDoPais('NL', 'pt'), 'Países Baixos');
  assert.equal(nomeDoPais('CZ', 'pt'), 'Chéquia');
  assert.equal(nomeDoPais('PT', 'pt'), null);
});
prova('os meios de pagamento e os nomes para os textos legais', () => {
  assert.deepEqual([...MEIOS_DE_PAGAMENTO], ['cartao', 'mbway', 'multibanco']);
  assert.ok(Object.isFrozen(MEIOS_DE_PAGAMENTO));
  assert.deepEqual(Object.keys(NOMES_DOS_PAGAMENTOS).sort(), [...MEIOS_DE_PAGAMENTO].sort());
  for (const m of MEIOS_DE_PAGAMENTO) assert.ok(NOMES_DOS_PAGAMENTOS[m].pt && NOMES_DOS_PAGAMENTOS[m].en, m);
});
prova('paises.mjs e pagamentos.mjs são módulos puros (correm num Worker)', () => {
  for (const f of ['paises.mjs', 'pagamentos.mjs']) {
    const codigo = readFileSync(join(raiz, 'src', 'lib', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/^\s*import\b/m.test(codigo), f + ' tem um import');
    assert.ok(!/\b(require|process|globalThis|window|document)\b|node:/.test(codigo), f + ' usa o Node ou o browser');
  }
});

for (const f of falhas) console.error(f);
console.log(`${falhas.length ? '✗' : 'ok:'} ${passou} provas passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
