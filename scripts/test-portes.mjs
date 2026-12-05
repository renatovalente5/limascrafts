// Os portes por peso (src/lib/portes.mjs): a forma da tabela (content/portes.json), o peso de um pedido e a conta dos
// portes. A mesma conta corre no browser (assets/js/portes.js, que o build.mjs gera); o scripts/testar.mjs confere que
// essa cópia dá o mesmo.
//   node scripts/test-portes.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../src/lib/portes.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
let passou = 0;
const falhas = [];
function prova(nome, f) {
  try { f(); passou++; } catch (e) { falhas.push(`✗ ${nome}\n    ${String(e.message).split('\n').join('\n    ')}`); }
}
const chaves = (l) => l.map((p) => p.chave);
const verdadeira = () => JSON.parse(readFileSync(join(raiz, P.FICHEIRO_PORTES), 'utf8'));

/* Uma tabela de exemplo. Os preços NÃO são os da Clarisa: servem só para as provas. */
const tabela = () => ({
  embalagem: 0,
  zonas: [
    { id: 'pt', nome: 'Portugal', nome_en: 'Portugal', para: 'para Portugal', para_en: 'to Portugal',
      escaloes: [{ ate: 1000, preco: 4.5 }, { ate: 2000, preco: 6 }, { ate: 5000, preco: null }] },
    { id: 'ue', nome: 'UE', nome_en: 'EU', para: 'para a UE', para_en: 'to the EU',
      escaloes: [{ ate: 2000, preco: 12.9 }] },
  ],
});

// ——— a tabela verdadeira ———
prova('content/portes.json não tem problemas', () => {
  assert.deepEqual(P.problemasDosPortes(readFileSync(join(raiz, P.FICHEIRO_PORTES), 'utf8')), []);
});
prova('content/portes.json: Portugal e outro país da UE (o Reino Unido não)', () => {
  assert.deepEqual(verdadeira().zonas.map((z) => z.id), ['pt', 'ue']);
});

// ——— a forma ———
prova('uma tabela certa (texto ou objeto) não tem problemas', () => {
  assert.deepEqual(P.problemasDosPortes(tabela()), []);
  assert.deepEqual(P.problemasDosPortes(JSON.stringify(tabela())), []);
});
prova('sem ficheiro, ilegível ou sem a forma: bloqueia', () => {
  assert.deepEqual(chaves(P.problemasDosPortes(null)), ['portes:ausente']);
  assert.deepEqual(chaves(P.problemasDosPortes('{ partido')), ['portes:ilegivel']);
  assert.deepEqual(chaves(P.problemasDosPortes('[]')), ['portes:forma']);
  for (const x of [null, '{ partido', '[]']) for (const p of P.problemasDosPortes(x)) {
    assert.equal(p.classe, 'bloqueia'); assert.equal(p.ficheiro, 'content/portes.json');
  }
});
prova('a embalagem: um número inteiro de gramas, de 0 a 100 kg', () => {
  for (const e of [-1, 1.5, '10', null, 100001]) assert.ok(chaves(P.problemasDosPortes({ ...tabela(), embalagem: e })).includes('portes:embalagem'), String(e));
  for (const e of [0, 250]) assert.deepEqual(P.problemasDosPortes({ ...tabela(), embalagem: e }), [], String(e));
});
prova('sem zonas: bloqueia', () => {
  assert.deepEqual(chaves(P.problemasDosPortes({ ...tabela(), zonas: [] })), ['portes:zonas']);
  assert.deepEqual(chaves(P.problemasDosPortes({ embalagem: 0 })), ['portes:zonas']);
});
prova('uma zona repetida, sem id válido ou sem um dos textos', () => {
  const t = tabela(); t.zonas.push({ ...t.zonas[0] });
  assert.deepEqual(chaves(P.problemasDosPortes(t)), ['portes:zona:pt:repetida']);
  const u = tabela(); u.zonas[0].id = 'Portugal';
  assert.deepEqual(chaves(P.problemasDosPortes(u)), ['portes:zona:0']);
  const v = tabela(); delete v.zonas[1].para_en;
  assert.deepEqual(chaves(P.problemasDosPortes(v)), ['portes:zona:ue:para_en']);
});
prova('os escalões: pesos inteiros, sempre a subir, até 100 kg', () => {
  const t = tabela(); t.zonas[0].escaloes[1].ate = 1000;   // igual ao anterior
  assert.deepEqual(chaves(P.problemasDosPortes(t)), ['portes:zona:pt:escalao:1']);
  const u = tabela(); u.zonas[1].escaloes[0].ate = 100001;
  assert.deepEqual(chaves(P.problemasDosPortes(u)), ['portes:zona:ue:escalao:0']);
  const v = tabela(); v.zonas[1].escaloes = [];
  assert.deepEqual(chaves(P.problemasDosPortes(v)), ['portes:zona:ue:escaloes']);
  const w = tabela(); w.zonas[0].escaloes[0].ate = 999.5;
  assert.deepEqual(chaves(P.problemasDosPortes(w)), ['portes:zona:pt:escalao:0']);
});
prova('o preço de um escalão: null, ou um número ≥ 0 com até 2 casas', () => {
  for (const preco of [-1, 4.555, '4.5']) {
    const t = tabela(); t.zonas[0].escaloes[0].preco = preco;
    assert.deepEqual(chaves(P.problemasDosPortes(t)), ['portes:zona:pt:preco:0'], String(preco));
  }
  for (const preco of [0, 4.5, 12.99, null]) {
    const t = tabela(); t.zonas[0].escaloes[0].preco = preco;
    assert.deepEqual(P.problemasDosPortes(t), [], String(preco));
  }
});

// ——— o peso do pedido ———
prova('pesoDoPedido: peso × quantidade, mais a embalagem', () => {
  assert.equal(P.pesoDoPedido([{ peso: 300, qtd: 2 }, { peso: 450, qtd: 1 }], 0), 1050);
  assert.equal(P.pesoDoPedido([{ peso: 300, qtd: 2 }], 150), 750);
});
prova('pesoDoPedido: uma peça sem peso, uma quantidade errada ou um pedido vazio dão null', () => {
  assert.equal(P.pesoDoPedido([{ peso: 300, qtd: 1 }, { peso: null, qtd: 1 }], 0), null);
  assert.equal(P.pesoDoPedido([{ qtd: 1 }], 0), null);
  assert.equal(P.pesoDoPedido([{ peso: 300, qtd: 0 }], 0), null);
  assert.equal(P.pesoDoPedido([], 0), null);
});

// ——— a conta ———
prova('calcularPortes: o primeiro escalão que chega (o limite do escalão ainda conta)', () => {
  assert.deepEqual(P.calcularPortes(tabela(), [{ peso: 1000, qtd: 1 }], 'pt'), { estado: 'ok', preco: 4.5, peso: 1000, ate: 1000 });
  assert.deepEqual(P.calcularPortes(tabela(), [{ peso: 1001, qtd: 1 }], 'pt'), { estado: 'ok', preco: 6, peso: 1001, ate: 2000 });
  assert.deepEqual(P.calcularPortes(tabela(), [{ peso: 500, qtd: 3 }], 'ue'), { estado: 'ok', preco: 12.9, peso: 1500, ate: 2000 });
});
prova('calcularPortes: a embalagem conta para o escalão', () => {
  assert.equal(P.calcularPortes({ ...tabela(), embalagem: 200 }, [{ peso: 900, qtd: 1 }], 'pt').ate, 2000);
});
prova('calcularPortes: escalão sem preço, acima do último, peça sem peso, zona que não há', () => {
  assert.deepEqual(P.calcularPortes(tabela(), [{ peso: 3000, qtd: 1 }], 'pt'), { estado: 'sem-preco', peso: 3000, ate: 5000 });
  assert.deepEqual(P.calcularPortes(tabela(), [{ peso: 2500, qtd: 1 }], 'ue'), { estado: 'acima', peso: 2500, maximo: 2000 });
  assert.deepEqual(P.calcularPortes(tabela(), [{ peso: null, qtd: 1 }], 'pt'), { estado: 'sem-peso' });
  assert.deepEqual(P.calcularPortes(tabela(), [{ peso: 300, qtd: 1 }], 'uk'), { estado: 'sem-zona' });
  assert.deepEqual(P.calcularPortes(null, [{ peso: 300, qtd: 1 }], 'pt'), { estado: 'sem-zona' });
});
prova('calcularPortes com a tabela verdadeira: sem o preço do escalão, os portes ficam para a resposta', () => {
  const t = verdadeira();
  const primeiro = t.zonas.find((z) => z.id === 'pt').escaloes[0];
  assert.equal(P.calcularPortes(t, [{ peso: 400, qtd: 1 }], 'pt').estado, typeof primeiro.preco === 'number' ? 'ok' : 'sem-preco');
});
prova('tabelaCompleta', () => {
  assert.ok(!P.tabelaCompleta(tabela()));   // tem um preço null
  const t = tabela(); t.zonas[0].escaloes[2].preco = 9;
  assert.ok(P.tabelaCompleta(t));
  assert.ok(!P.tabelaCompleta(null));
});
prova('portes.mjs é um módulo puro (corre no browser e num Worker)', () => {
  const codigo = readFileSync(join(raiz, 'src', 'lib', 'portes.mjs'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/^\s*import\b/m.test(codigo), 'tem um import');
  assert.ok(!/\b(require|process|globalThis|window|document)\b|node:/.test(codigo), 'usa o Node ou o browser');
});

for (const f of falhas) console.error(f);
console.log(`${falhas.length ? '✗' : 'ok:'} ${passou} provas passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
