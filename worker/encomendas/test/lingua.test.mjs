import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EN from '../en.mjs';
import { linguaValida, frasesDe, frase, LOCALE_STRIPE, PAGINA_DA_ENCOMENDA, PAGINA_DO_PEDIDO, NOME_DA_ZONA } from '../lingua.js';

const PASTA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RE_T = /(?<![\w.$])t\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.|\$(?!\{))*)`)/g;
const marcadores = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/* Os literais de t('…'), t("…") e t(`…`) (sem ${}) de cada *.js da pasta. */
function frasesUsadas() {
  const achadas = [];
  for (const f of fs.readdirSync(PASTA).filter((n) => n.endsWith('.js'))) {
    const fonte = fs.readFileSync(path.join(PASTA, f), 'utf8');
    for (const m of fonte.matchAll(RE_T)) {
      const bruta = m[1] ?? m[2] ?? m[3];
      achadas.push({ ficheiro: f, pt: bruta.replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c)) });
    }
  }
  return achadas;
}

test('cada t(\'…\') dos módulos tem tradução no en.mjs', () => {
  const faltam = [];
  for (const { ficheiro, pt } of frasesUsadas()) {
    if (typeof EN[pt] !== 'string' || EN[pt] === '') faltam.push(`${ficheiro}: ${pt}`);
    else assert.deepEqual(marcadores(EN[pt]), marcadores(pt), `os {marcadores} de «${pt}» diferem na tradução`);
  }
  assert.deepEqual(faltam, [], 'frases sem tradução no en.mjs');
});

test('o leitor dos t(\'…\') apanha as aspas simples, duplas e as crases', () => {
  const achadas = [...`t('a') t("b") t(\`c {x}\`) at('d') x.t('e') t(variavel)`.matchAll(RE_T)].map((m) => m[1] ?? m[2] ?? m[3]);
  assert.deepEqual(achadas, ['a', 'b', 'c {x}']);
});

test('linguaValida: só pt e en', () => {
  assert.equal(linguaValida('en'), 'en');
  assert.equal(linguaValida('pt'), 'pt');
  for (const x of ['fr', 'EN', '', undefined, null, 5, {}]) assert.equal(linguaValida(x), 'pt', String(x));
});

test('frasesDe: o português é a chave; sem tradução sai em português; os marcadores trocam-se', () => {
  const dic = { 'Olá, {nome}!': 'Hello, {nome}!', 'Vazia': '' };
  assert.equal(frase(dic, 'Olá, {nome}!', { nome: 'Ana' }), 'Hello, Ana!');
  assert.equal(frase(dic, 'Olá, {nome}!'), 'Hello, {nome}!', 'sem valor, o marcador fica');
  assert.equal(frase(dic, 'Sem tradução {n}', { n: 3 }), 'Sem tradução 3');
  assert.equal(frase(dic, 'Vazia'), 'Vazia', 'tradução vazia = português');
  const pt = frasesDe('pt');
  assert.equal(pt('Frase {a}', { a: 1 }), 'Frase 1');
  assert.equal(frasesDe('en')('Uma frase que ninguém traduziu'), 'Uma frase que ninguém traduziu');
  assert.equal(frasesDe('xx')('Olá'), 'Olá');
});

test('as constantes por língua: Stripe, páginas e zonas', () => {
  assert.deepEqual({ ...LOCALE_STRIPE }, { pt: 'pt', en: 'en-GB' });
  assert.deepEqual({ ...PAGINA_DA_ENCOMENDA }, { pt: '/encomenda/', en: '/en/order-status/' });
  assert.deepEqual({ ...PAGINA_DO_PEDIDO }, { pt: '/pedido/', en: '/en/order/' });
  assert.deepEqual(NOME_DA_ZONA.pt, { pt: 'Portugal continental', ilhas: 'Açores e Madeira', ue: 'União Europeia' });
  assert.deepEqual(NOME_DA_ZONA.en, { pt: 'Mainland Portugal', ilhas: 'Azores and Madeira', ue: 'European Union' });
});
