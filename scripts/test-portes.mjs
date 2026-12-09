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
prova('content/portes.json: Portugal continental, Açores e Madeira, e outro país da UE (o Reino Unido não)', () => {
  assert.deepEqual(verdadeira().zonas.map((z) => [z.id, z.nome]),
    [['pt', 'Portugal continental'], ['ilhas', 'Açores e Madeira'], ['ue', 'Outro país da União Europeia']]);
});
prova('content/portes.json: portes grátis a partir de 60 €, só para Portugal continental (a Clarisa, 5 dez 2026)', () => {
  assert.deepEqual(verdadeira().zonas.map((z) => [z.id, z.gratis_a_partir ?? null]), [['pt', 60], ['ilhas', null], ['ue', null]]);
});
prova('content/portes.json: a tabela da Clarisa (o Portes.docx dela, 8 dez 2026), [até gramas, euros]', () => {
  const de = (id) => verdadeira().zonas.find((z) => z.id === id).escaloes.map((x) => [x.ate, x.preco]);
  assert.deepEqual(de('pt'), [[500, 5], [2000, 7], [5000, 9], [10000, 13]]);
  assert.deepEqual(de('ilhas'), [[500, 5], [2000, 7], [5000, 12], [10000, 17]]);
  assert.deepEqual(de('ue'), [[100, 7], [250, 8], [500, 11], [1000, 15], [2000, 23]]);
});
prova('a tabela da Clarisa: o limite conta, acima do último escalão confirma-se na resposta, grátis só no continente', () => {
  const t = { ...verdadeira(), embalagem: 0 }; // a embalagem prova-se à parte: aqui contam os escalões
  assert.deepEqual(P.calcularPortes(t, [{ peso: 500, qtd: 1, preco: 20 }], 'pt'), { estado: 'ok', preco: 5, peso: 500, ate: 500 });
  assert.deepEqual(P.calcularPortes(t, [{ peso: 501, qtd: 1, preco: 20 }], 'ilhas'), { estado: 'ok', preco: 7, peso: 501, ate: 2000 });
  assert.deepEqual(P.calcularPortes(t, [{ peso: 600, qtd: 2, preco: 20 }], 'ue'), { estado: 'ok', preco: 23, peso: 1200, ate: 2000 });
  assert.deepEqual(P.calcularPortes(t, [{ peso: 2100, qtd: 1, preco: 20 }], 'ue'), { estado: 'acima', peso: 2100, maximo: 2000 });
  assert.deepEqual(P.calcularPortes(t, [{ peso: 10500, qtd: 1, preco: 20 }], 'ilhas'), { estado: 'acima', peso: 10500, maximo: 10000 });
  assert.equal(P.calcularPortes(t, [{ peso: 3000, qtd: 1, preco: 60 }], 'pt').estado, 'gratis');
  assert.deepEqual(P.calcularPortes(t, [{ peso: 3000, qtd: 1, preco: 60 }], 'ilhas'), { estado: 'ok', preco: 12, peso: 3000, ate: 5000 });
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
prova('os portes grátis de uma zona («gratis_a_partir»): sem ele, null, ou um valor ≥ 0 com até 2 casas', () => {
  for (const g of [-1, 60.555, '60', Infinity]) {
    const t = tabela(); t.zonas[0].gratis_a_partir = g;
    assert.deepEqual(chaves(P.problemasDosPortes(t)), ['portes:zona:pt:gratis'], String(g));
  }
  for (const g of [null, 0, 60, 59.99]) {
    const t = tabela(); t.zonas[0].gratis_a_partir = g;
    assert.deepEqual(P.problemasDosPortes(t), [], String(g));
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
// ——— os portes grátis (a soma das peças, com as quantidades, chega ao valor da zona) ———
const comGratis = () => { const t = tabela(); t.zonas[0].gratis_a_partir = 60; return t; };
prova('calcularPortes: grátis a partir do valor da zona (o próprio valor já conta)', () => {
  assert.deepEqual(P.calcularPortes(comGratis(), [{ peso: 300, qtd: 2, preco: 30 }], 'pt'), { estado: 'gratis', preco: 0, a_partir: 60 });
  assert.deepEqual(P.calcularPortes(comGratis(), [{ peso: 300, qtd: 1, preco: 59.99 }], 'pt'), { estado: 'ok', preco: 4.5, peso: 300, ate: 1000 });
});
prova('calcularPortes: os portes grátis são só da zona que os tem', () => {
  assert.deepEqual(P.calcularPortes(comGratis(), [{ peso: 300, qtd: 1, preco: 100 }], 'ue'), { estado: 'ok', preco: 12.9, peso: 300, ate: 2000 });
});
prova('calcularPortes: grátis mesmo sem o peso de uma peça, acima do último escalão ou num escalão sem preço', () => {
  assert.equal(P.calcularPortes(comGratis(), [{ peso: null, qtd: 1, preco: 80 }], 'pt').estado, 'gratis');
  assert.equal(P.calcularPortes(comGratis(), [{ peso: 9000, qtd: 1, preco: 80 }], 'pt').estado, 'gratis');
  assert.equal(P.calcularPortes(comGratis(), [{ peso: 3000, qtd: 1, preco: 80 }], 'pt').estado, 'gratis');
});
prova('calcularPortes: uma peça sem preço não conta (as outras chegam: grátis; não chegam: os portes do peso)', () => {
  assert.equal(P.calcularPortes(comGratis(), [{ peso: 300, qtd: 1, preco: 70 }, { peso: 300, qtd: 1, preco: null }], 'pt').estado, 'gratis');
  assert.deepEqual(P.calcularPortes(comGratis(), [{ peso: 300, qtd: 1, preco: 20 }, { peso: 300, qtd: 1 }], 'pt'), { estado: 'ok', preco: 4.5, peso: 600, ate: 1000 });
  assert.deepEqual(P.calcularPortes(comGratis(), [{ peso: 300, qtd: 1 }], 'pt'), { estado: 'ok', preco: 4.5, peso: 300, ate: 1000 });
});
prova('calcularPortes: a soma faz-se em cêntimos (4,35 € × 100 são 435 €, e não 434,99…)', () => {
  const t = tabela(); t.zonas[0].gratis_a_partir = 435;
  assert.equal(P.calcularPortes(t, [{ peso: 10, qtd: 100, preco: 4.35 }], 'pt').estado, 'gratis');
});
prova('somaDoPedido: preço × quantidade das peças com preço, em euros', () => {
  assert.equal(P.somaDoPedido([{ peso: 300, qtd: 2, preco: 12.5 }, { peso: 100, qtd: 1, preco: null }, { qtd: 3, preco: 0.1 }]), 25.3);
  assert.equal(P.somaDoPedido([{ peso: 300, qtd: 1 }]), 0);
  assert.equal(P.somaDoPedido([]), 0);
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
// ——— a conta do pedido, em cêntimos ———
/* A tabela de exemplo da conta: a forma do content/portes.json, congelada aqui. */
const T = {
  embalagem: 0,
  zonas: [
    { id: 'pt', nome: 'Portugal continental', nome_en: 'Mainland Portugal', para: 'para Portugal continental', para_en: 'to mainland Portugal', gratis_a_partir: 60,
      escaloes: [{ ate: 500, preco: 5 }, { ate: 2000, preco: 7 }, { ate: 5000, preco: 9 }, { ate: 10000, preco: 13 }] },
    { id: 'ilhas', nome: 'Açores e Madeira', nome_en: 'Azores and Madeira', para: 'para os Açores e a Madeira', para_en: 'to the Azores and Madeira', gratis_a_partir: null,
      escaloes: [{ ate: 500, preco: 5 }, { ate: 2000, preco: 7 }, { ate: 5000, preco: 12 }, { ate: 10000, preco: 17 }] },
    { id: 'ue', nome: 'Outro país da União Europeia', nome_en: 'Another EU country', para: 'para a União Europeia', para_en: 'to the European Union', gratis_a_partir: null,
      escaloes: [{ ate: 100, preco: 7 }, { ate: 250, preco: 8 }, { ate: 500, preco: 11 }, { ate: 1000, preco: 15 }, { ate: 2000, preco: 23 }] },
  ],
};
const c = (itens, entrega, zona) => P.contasDoPedido(T, itens, entrega, zona);
const pick = (r) => ({ pagavel: r.pagavel, subtotal: r.subtotal, portes: r.portes, total: r.total });
prova('contasDoPedido: peças e portes, em cêntimos', () => {
  assert.deepEqual(pick(c([{ preco: 12.9, peso: 400, qtd: 2 }], 'envio', 'pt')), { pagavel: true, subtotal: 2580, portes: 700, total: 3280 });
});
prova('contasDoPedido: os portes grátis valem sem peso', () => {
  assert.equal(c([{ preco: 61, peso: null, qtd: 1 }], 'envio', 'pt').total, 6100);
});
prova('contasDoPedido: ilhas e UE', () => {
  assert.equal(c([{ preco: 10, peso: 1500, qtd: 1 }], 'envio', 'ilhas').portes, 700);
  assert.equal(c([{ preco: 8, peso: 90, qtd: 1 }], 'envio', 'ue').total, 1500);
});
prova('contasDoPedido: no atelier não há portes nem conta de portes', () => {
  assert.deepEqual(pick(c([{ preco: 8, peso: null, qtd: 1 }], 'atelier', null)), { pagavel: true, subtotal: 800, portes: 0, total: 800 });
  assert.equal(c([{ preco: 8, peso: null, qtd: 1 }], 'atelier', null).portesInfo, null);
});
prova('contasDoPedido: o que não se consegue pagar diz porquê', () => {
  assert.equal(c([{ preco: 8, peso: null, qtd: 1 }], 'envio', 'pt').motivo, 'sem-peso');
  assert.equal(c([{ preco: 10, peso: 2500, qtd: 1 }], 'envio', 'ue').motivo, 'acima');
  assert.equal(c([{ preco: null, peso: 100, qtd: 1 }], 'envio', 'pt').motivo, 'peca-sem-preco');
  assert.equal(c([], 'envio', 'pt').motivo, 'vazio');
  assert.equal(c([{ preco: 8, peso: 100, qtd: 1 }], 'envio', 'xx').motivo, 'sem-zona');
  assert.equal(c([{ preco: 8, peso: 100, qtd: 1 }], 'envio', 'pt').pagavel, true);
  assert.equal(P.contasDoPedido(tabela(), [{ preco: 8, peso: 3000, qtd: 1 }], 'envio', 'pt').motivo, 'sem-preco');
});
prova('contasDoPedido: linhas sem quantidade válida são ignoradas', () => {
  const r0 = c([{ preco: 8, peso: 100, qtd: 0 }], 'atelier', null);
  assert.equal(r0.pagavel, false);
  assert.equal(r0.motivo, 'vazio');
  assert.deepEqual(pick(c([{ preco: 8, peso: 100, qtd: 1 }, { preco: 5, peso: 100, qtd: 0 }], 'atelier', null)),
    { pagavel: true, subtotal: 800, portes: 0, total: 800 });
  for (const qtd of [-1, 1.5, NaN, '2', undefined]) {
    assert.deepEqual(pick(c([{ preco: 8, peso: 100, qtd: 1 }, { preco: 5, peso: 100, qtd }], 'atelier', null)),
      { pagavel: true, subtotal: 800, portes: 0, total: 800 }, 'qtd ' + String(qtd));
    assert.equal(c([{ preco: 5, peso: 100, qtd }], 'envio', 'pt').motivo, 'vazio');
  }
});
prova('contasDoPedido: uma linha de quantidade inválida e sem preço não dá peca-sem-preco', () => {
  const r = c([{ preco: 8, peso: 100, qtd: 1 }, { preco: null, peso: 100, qtd: 0 }], 'atelier', null);
  assert.equal(r.pagavel, true);
  assert.equal(r.subtotal, 800);
});
prova('contasDoPedido: sem 30.000000000000004', () => {
  assert.equal(c([{ preco: 0.1, peso: 10, qtd: 3 }], 'atelier', null).subtotal, 30);
});
prova('portes.mjs é um módulo puro (corre no browser e num Worker)', () => {
  const codigo = readFileSync(join(raiz, 'src', 'lib', 'portes.mjs'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/^\s*import\b/m.test(codigo), 'tem um import');
  assert.ok(!/\b(require|process|globalThis|window|document)\b|node:/.test(codigo), 'usa o Node ou o browser');
});

for (const f of falhas) console.error(f);
console.log(`${falhas.length ? '✗' : 'ok:'} ${passou} provas passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
