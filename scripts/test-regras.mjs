// As regras das peças (src/lib/regras.mjs): o que bloqueia a publicação, o que esconde uma peça, o que só avisa, a
// ordem das peças, os endereços novos e o que o painel não pode mudar. O painel da Limas'Crafts usa uma cópia byte a
// byte deste ficheiro (estatico/js/regras.js), por isso estas provas valem para os três leitores.
//   node scripts/test-regras.mjs
import assert from 'node:assert/strict';
import * as R from '../src/lib/regras.mjs';

let passou = 0;
const falhas = [];
function prova(nome, f) {
  try { f(); passou++; } catch (e) { falhas.push(`✗ ${nome}\n    ${String(e.message).split('\n').join('\n    ')}`); }
}

/* Uma peça como as de hoje (a prato-gato, com o estado que a migração lhe dá). */
const gato = () => ({
  id: 'prato-gato', nome: 'Prato «Eu ❤ o meu gato»', nome_en: '“Eu ❤ o meu gato” plate', categorias: ['pratos'], preco: 12,
  unica: false, quantidade: 3, estado: 'a-venda', frase: 'Para quem tem um gato a mandar lá em casa.', frase_en: 'For anyone with a cat running the house.',
  fotos: ['prato-gato-1'], data: '2025-12-11', slug_en: 'i-love-my-cat-plate', fonte: ['DSHl12yjUKC'],
});
const CTX = { id: 'prato-gato', categorias: ['pratos', 'parede', 'espanta-espiritos', 'casa', 'natal'], fotos: ['prato-gato-1', 'outra'] };
const chaves = (l) => l.map((p) => p.chave);
const comChave = (l, c) => l.find((p) => p.chave === c);
const dados = (pecas, extra = {}) => ({
  categorias: [{ id: 'pratos', nome: 'Pratos', foto: 'cat-pratos' }, { id: 'casa', nome: 'Casa', foto: 'cat-casa' }],
  pecas: Object.fromEntries(pecas.map((p) => [p.id, R.serializar(p)])),
  ficheirosFotos: ['prato-gato-1', 'outra', 'cat-pratos', 'cat-casa'],
  ...extra,
});

// ——— a forma dos ficheiros e os endereços ———
prova('gerarSlug: tira acentos, aspas e símbolos', () => assert.equal(R.gerarSlug('Prato «Menina sonhadora»', []), 'prato-menina-sonhadora'));
prova('gerarSlug: um nome repetido ganha -2', () => assert.equal(R.gerarSlug('Prato gato', ['prato-gato']), 'prato-gato-2'));
prova('gerarSlug: -3 quando o -2 também existe', () => assert.equal(R.gerarSlug('Prato gato', new Set(['prato-gato', 'prato-gato-2'])), 'prato-gato-3'));
prova('gerarSlug: um nome só com símbolos dá «peca»', () => assert.equal(R.gerarSlug('❤️!!', []), 'peca'));
prova('gerarSlug: até 80 letras, sem hífen no fim', () => { const s = R.gerarSlug('a'.repeat(79) + ' bbbb', []); assert.ok(s.length <= 80 && !s.endsWith('-'), s); });
prova('serializar: 2 espaços e \\n no fim', () => assert.equal(R.serializar({ a: 1 }), '{\n  "a": 1\n}\n'));
prova('terminacaoDe', () => { assert.equal(R.terminacaoDe('x\n'), '\n'); assert.equal(R.terminacaoDe('x'), ''); });
prova('ficheiroDaPeca e idDoFicheiro', () => {
  assert.equal(R.ficheiroDaPeca('prato-gato'), 'content/pecas/prato-gato.json');
  assert.equal(R.idDoFicheiro('content/pecas/prato-gato.json'), 'prato-gato');
  assert.equal(R.idDoFicheiro('content/pecas/../x.json'), null);
  assert.equal(R.idDoFicheiro('content/categorias.json'), null);
});
prova('slugEnDe: o slug_en quando há; senão, do nome inglês', () => {
  assert.equal(R.slugEnDe(gato()), 'i-love-my-cat-plate');
  const { slug_en, ...sem } = gato();
  assert.equal(R.slugEnDe(sem), 'eu-o-meu-gato-plate');
});
prova('nomeDeFotoValido', () => { assert.ok(R.nomeDeFotoValido('prato-gato-1')); assert.ok(!R.nomeDeFotoValido('Foto 1')); assert.ok(!R.nomeDeFotoValido('')); });

// ——— os problemas de uma peça ———
prova('uma peça como as de hoje não tem problemas', () => assert.deepEqual(R.problemasDaPeca(gato(), CTX), []));
prova('sem nome inglês: esconde a peça (neutraliza)', () => {
  const p = comChave(R.problemasDaPeca({ ...gato(), nome_en: '' }, CTX), 'peca:prato-gato:nome_en');
  assert.equal(p?.classe, 'neutraliza'); assert.equal(p.efeito, 'esconder'); assert.equal(p.campo, 'nome_en');
});
prova('sem nome: esconde', () => assert.equal(comChave(R.problemasDaPeca({ ...gato(), nome: '  ' }, CTX), 'peca:prato-gato:nome')?.efeito, 'esconder'));
prova('com descrição e sem a inglesa: esconde', () => assert.equal(comChave(R.problemasDaPeca({ ...gato(), frase_en: '' }, CTX), 'peca:prato-gato:frase_en')?.efeito, 'esconder'));
prova('sem preço: avisa, e NÃO é lembrete (impede uma peça nova)', () => {
  const p = comChave(R.problemasDaPeca({ ...gato(), preco: null }, CTX), 'peca:prato-gato:preco');
  assert.equal(p?.classe, 'avisa'); assert.ok(!p.lembrete); assert.equal(p.mensagem, 'Falta o preço.');
});
prova('preço com 3 casas: preco:numero', () => assert.ok(chaves(R.problemasDaPeca({ ...gato(), preco: 12.345 }, CTX)).includes('peca:prato-gato:preco:numero')));
prova('preço em texto: preco:numero', () => assert.ok(chaves(R.problemasDaPeca({ ...gato(), preco: '12' }, CTX)).includes('peca:prato-gato:preco:numero')));
prova('preço fora dos limites: preco:limites', () => {
  assert.ok(chaves(R.problemasDaPeca({ ...gato(), preco: 0.2 }, CTX)).includes('peca:prato-gato:preco:limites'));
  assert.ok(chaves(R.problemasDaPeca({ ...gato(), preco: 20000 }, CTX)).includes('peca:prato-gato:preco:limites'));
  assert.ok(!chaves(R.problemasDaPeca({ ...gato(), preco: 0.5 }, CTX)).includes('peca:prato-gato:preco:limites'));
});
prova('sem descrição: avisa', () => assert.equal(comChave(R.problemasDaPeca({ ...gato(), frase: '', frase_en: '' }, CTX), 'peca:prato-gato:frase')?.classe, 'avisa'));
prova('categoria que não existe: esconde', () => assert.equal(comChave(R.problemasDaPeca({ ...gato(), categorias: ['vasos'] }, CTX), 'peca:prato-gato:categoria')?.efeito, 'esconder'));
prova('estado inválido: esconde', () => assert.equal(comChave(R.problemasDaPeca({ ...gato(), estado: 'vendida' }, CTX), 'peca:prato-gato:estado')?.efeito, 'esconder'));
prova('os três estados valem', () => { for (const e of R.ESTADOS) assert.deepEqual(R.problemasDaPeca({ ...gato(), estado: e }, CTX), []); });
prova('sem fotografias: esconde', () => assert.equal(comChave(R.problemasDaPeca({ ...gato(), fotos: [] }, CTX), 'peca:prato-gato:fotos')?.efeito, 'esconder'));
prova('uma fotografia que não existe: sem_fotografia; todas em falta: esconde', () => {
  const l = R.problemasDaPeca({ ...gato(), fotos: ['prato-gato-1', 'sumiu'] }, CTX);
  const p = comChave(l, 'peca:prato-gato:foto-em-falta:sumiu');
  assert.equal(p?.efeito, 'sem_fotografia'); assert.equal(p.foto, 'sumiu');
  assert.ok(!chaves(l).includes('peca:prato-gato:fotos:nenhuma'));
  assert.equal(comChave(R.problemasDaPeca({ ...gato(), fotos: ['sumiu'] }, CTX), 'peca:prato-gato:fotos:nenhuma')?.efeito, 'esconder');
});
prova('mais de 8 fotografias: avisa', () => assert.ok(chaves(R.problemasDaPeca({ ...gato(), fotos: Array(9).fill('outra') }, CTX)).includes('peca:prato-gato:fotos:muitas')));
prova('nome comprido de mais: avisa', () => assert.ok(chaves(R.problemasDaPeca({ ...gato(), nome: 'x'.repeat(81) }, CTX)).includes('peca:prato-gato:nome:comprido')));
prova('medidas sem o inglês: avisa medidas_en', () => {
  assert.ok(chaves(R.problemasDaPeca({ ...gato(), medidas: '25 cm' }, CTX)).includes('peca:prato-gato:medidas_en'));
  assert.deepEqual(R.problemasDaPeca({ ...gato(), medidas: '25 cm', medidas_en: '25 cm' }, CTX), []);
});
prova('peso: é opcional (sem ele, nem vazio, nenhum problema)', () => {
  for (const peso of [undefined, null, '']) assert.deepEqual(R.problemasDaPeca({ ...gato(), peso }, CTX), [], String(peso));
  assert.deepEqual(R.problemasDaPeca({ ...gato(), peso: 450 }, CTX), []);
});
prova('peso em texto ou com casas: peso:numero (avisa, não é lembrete)', () => {
  for (const peso of ['450', 450.5, NaN]) {
    const p = comChave(R.problemasDaPeca({ ...gato(), peso }, CTX), 'peca:prato-gato:peso:numero');
    assert.equal(p?.classe, 'avisa', String(peso)); assert.ok(!p.lembrete); assert.equal(p.campo, 'peso');
  }
});
prova('peso fora dos limites (1 g a 30 kg): peso:limites', () => {
  for (const peso of [0, -5, 30001]) assert.ok(chaves(R.problemasDaPeca({ ...gato(), peso }, CTX)).includes('peca:prato-gato:peso:limites'), String(peso));
  for (const peso of [1, 30000]) assert.deepEqual(R.problemasDaPeca({ ...gato(), peso }, CTX), [], String(peso));
});
prova('ingles, unica e data com valores errados: avisam', () => {
  const l = chaves(R.problemasDaPeca({ ...gato(), ingles: 'talvez', unica: 'sim', data: '11/12/2025' }, CTX));
  for (const c of ['ingles', 'unica', 'data']) assert.ok(l.includes(`peca:prato-gato:${c}`), c);
  assert.deepEqual(R.problemasDaPeca({ ...gato(), ingles: 'automatico', data: '2026-12-04T10:32' }, CTX), []);
});
// ——— o que o site não pode mostrar nos textos (o testar.mjs confere-o em todas as páginas e pararia tudo) ———
prova('um telefone num texto esconde a peça (neutraliza), no campo onde está', () => {
  const l = R.problemasDaPeca({ ...gato(), frase: 'Para encomendas, liga-me: 900 000 000.', frase_en: 'To order, call me: 900 000 000.' }, CTX);
  for (const campo of ['frase', 'frase_en']) {
    const p = comChave(l, `peca:prato-gato:telefone:${campo}`);
    assert.equal(p?.classe, 'neutraliza', campo); assert.equal(p.efeito, 'esconder', campo); assert.equal(p.campo, campo);
  }
  assert.equal(comChave(l, 'peca:prato-gato:telefone:frase').mensagem, 'Tira o número de telefone (o site é público): a peça fica escondida do site.');
});
prova('um telefone com o indicativo, sem espaços ou partido numa linha nova também conta', () => {
  for (const [campo, texto] of [['medidas', 'Ø 20 cm (+351 900000000)'], ['nome', 'Prato 900000000'], ['frase', 'Liga-me: 900 000\n000.']]) {
    assert.ok(chaves(R.problemasDaPeca({ ...gato(), [campo]: texto }, CTX)).includes(`peca:prato-gato:telefone:${campo}`), texto);
  }
});
prova('o inglês igual ao português (a cópia «por fazer») não repete o problema', () => {
  const t = 'Liga-me: 900 000 000.';
  const l = chaves(R.problemasDaPeca({ ...gato(), frase: t, frase_en: t, ingles: 'por-fazer' }, CTX));
  assert.ok(l.includes('peca:prato-gato:telefone:frase'), l.join(', '));
  assert.ok(!l.includes('peca:prato-gato:telefone:frase_en'), l.join(', '));
});
prova('uma frase que a lei proíbe esconde a peça, sem ligar a acentos, maiúsculas nem linhas', () => {
  const l = R.problemasDaPeca({ ...gato(), frase: 'FOTOGRAFIAS MERAMENTE\nILUSTRATIVAS: cada peça é única.', nome: 'Prato (nao aceitamos devolucoes)' }, CTX);
  const p = comChave(l, 'peca:prato-gato:frase-proibida:frase:fotografias-meramente-ilustrativas');
  assert.equal(p?.classe, 'neutraliza'); assert.equal(p.efeito, 'esconder'); assert.equal(p.campo, 'frase');
  assert.equal(p.mensagem, 'Tira «fotografias meramente ilustrativas» (a lei não deixa): a peça fica escondida do site.');
  assert.ok(chaves(l).includes('peca:prato-gato:frase-proibida:nome:nao-aceitamos-devolucoes'), chaves(l).join(', '));
});
prova('as palavras de todos os dias não são problema («basta dizer», «undefined», «gerado por IA», um peso)', () => {
  assert.deepEqual(R.problemasDaPeca({
    ...gato(), frase: 'Faço noutras cores, basta dizer. Pintado à mão, nada gerado por IA.',
    frase_en: 'If you change your mind about the colour, just tell me. The shape stays undefined until the kiln.',
    medidas: 'Ø 22 cm, 960 g', medidas_en: 'Ø 22 cm, 960 g',
  }, CTX), []);
});
prova('cada chave tem sempre a mesma classe', () => {
  const vistas = new Map();
  const casos = [{ nome: '' }, { nome_en: '' }, { preco: null }, { preco: 'x' }, { preco: 0 }, { categorias: ['x'] }, { categorias: [] }, { quantidade: 0 }, { quantidade: 1000 }, { quantidade: 'x' }, { quantidade: null }, { estado: 'x' }, { fotos: [] }, { fotos: ['z'] }, { frase: '' }, { frase_en: '' }, { medidas: 'a' }, { peso: 'x' }, { peso: 1.5 }, { peso: 0 }, { peso: 99999 },
    { frase: 'Liga 900 000 000' }, { nome_en: 'Plate 900 000 000' }, { frase: 'Imagens meramente ilustrativas.' }];
  for (const c of casos) for (const p of R.problemasDaPeca({ ...gato(), ...c }, CTX)) {
    if (vistas.has(p.chave)) assert.equal(vistas.get(p.chave), p.classe, p.chave); else vistas.set(p.chave, p.classe);
  }
});

// ——— todos os ficheiros ———
prova('problemas(): um JSON partido bloqueia', () => {
  const l = R.problemas({ ...dados([gato()]), pecas: { 'prato-gato': '{ partido' } });
  assert.equal(comChave(l, 'peca:prato-gato:ilegivel')?.classe, 'bloqueia');
});
prova('problemas(): o id tem de ser o nome do ficheiro', () => {
  const l = R.problemas({ ...dados([]), pecas: { 'prato-gato': R.serializar({ ...gato(), id: 'outro' }) } });
  assert.equal(comChave(l, 'peca:prato-gato:id')?.classe, 'bloqueia');
});
prova('problemas(): um nome de ficheiro inválido bloqueia', () => {
  const l = R.problemas({ ...dados([]), pecas: { 'Prato Gato': R.serializar({ ...gato(), id: 'Prato Gato' }) } });
  assert.equal(comChave(l, 'peca:Prato Gato:endereco')?.classe, 'bloqueia');
});
prova('problemas(): sem categorias, bloqueia', () => {
  assert.equal(comChave(R.problemas({ ...dados([gato()]), categorias: null }), 'categorias:ausente')?.classe, 'bloqueia');
  assert.equal(comChave(R.problemas({ ...dados([gato()]), categorias: '[' }), 'categorias:ilegivel')?.classe, 'bloqueia');
  assert.equal(comChave(R.problemas({ ...dados([gato()]), categorias: R.serializar({ a: 1 }) }), 'categorias:forma')?.classe, 'bloqueia');
});
prova('problemas(): dois slug_en iguais escondem só a segunda (pelo id)', () => {
  const a = { ...gato(), id: 'a-gato' }; const b = { ...gato(), id: 'b-gato' };
  const l = R.problemas(dados([b, a]));
  assert.ok(!chaves(l).includes('peca:a-gato:slug_en:repetido'));
  assert.equal(comChave(l, 'peca:b-gato:slug_en:repetido')?.efeito, 'esconder');
});
prova('problemas(): um slug_en inválido esconde', () => assert.equal(comChave(R.problemas(dados([{ ...gato(), slug_en: 'Cat Plate' }])), 'peca:prato-gato:slug_en')?.efeito, 'esconder'));
prova('problemas(): perto do teto do ficheiro, um lembrete', () => {
  const l = R.problemas(dados([{ ...gato(), frase: 'x'.repeat(600), frase_en: 'y'.repeat(600), fonte: ['z'.repeat(52000)] }]));
  const p = comChave(l, 'peca:prato-gato:tecto');
  assert.equal(p?.classe, 'avisa'); assert.equal(p.lembrete, true);
});
prova('neutralizar(): a fotografia em falta sai; a peça escondida fica «escondida»', () => {
  const sem = { ...gato(), id: 'sem-nome', nome_en: '', slug_en: 'sem-nome' };
  const d = dados([{ ...gato(), fotos: ['prato-gato-1', 'sumiu'] }, sem]);
  const n = R.neutralizar(d, R.problemas(d));
  assert.deepEqual(n.pecas['prato-gato'].fotos, ['prato-gato-1']);
  assert.equal(n.pecas['sem-nome'].estado, 'escondida');
  assert.deepEqual(n.efeitos.map((e) => [e.id, e.efeitos.join(',')]).sort(), [['prato-gato', 'sem_fotografia'], ['sem-nome', 'esconder']]);
});
prova('neutralizar(): a peça com um telefone fica «escondida»; a do lado continua à venda', () => {
  const tel = { ...gato(), id: 'tel', slug_en: 'tel', frase: 'Liga-me: 900 000 000.', frase_en: 'Call me: 900 000 000.' };
  const d = dados([gato(), tel]);
  const n = R.neutralizar(d, R.problemas(d));
  assert.equal(n.pecas.tel.estado, 'escondida'); assert.equal(n.pecas['prato-gato'].estado, 'a-venda');
  assert.deepEqual(n.efeitos.map((e) => e.id), ['tel']);
});

// ——— o que o painel não pode mudar ———
prova('mudancasBloqueadas: as escolhas (opcoes) não mudam', () => assert.deepEqual(R.mudancasBloqueadas({ opcoes: { a: 1 } }, { opcoes: { a: 2 } }), [{ caminho: 'opcoes', motivo: 'mudou' }]));
prova('mudancasBloqueadas: destaque, fonte e confirmar não mudam; uma chave nova também não', () => {
  assert.deepEqual(R.mudancasBloqueadas({ destaque: true }, {}), [{ caminho: 'destaque', motivo: 'saiu' }]);
  assert.deepEqual(R.mudancasBloqueadas({}, { truque: 1 }), [{ caminho: 'truque', motivo: 'chave_nova' }]);
});
prova('mudancasBloqueadas: uma peça nova pode nascer com id, data e slug_en', () => assert.deepEqual(R.mudancasBloqueadas({}, { id: 'x', data: '2026-12-04T10:00', slug_en: 'x', nome: 'X', preco: 3 }), []));
prova('mudancasBloqueadas: a data, o id e o slug_en de uma peça que existe não mudam', () => {
  assert.deepEqual(R.mudancasBloqueadas({ data: '2025-01-01' }, { data: '2026-01-01' }), [{ caminho: 'data', motivo: 'mudou' }]);
  assert.deepEqual(R.mudancasBloqueadas(gato(), { ...gato(), slug_en: 'cat' }), [{ caminho: 'slug_en', motivo: 'mudou' }]);
});
prova('mudancasBloqueadas: os campos do formulário mudam à vontade', () => assert.deepEqual(R.mudancasBloqueadas(gato(), { ...gato(), nome: 'Outro', preco: 30, estado: 'esgotada', medidas: '20 cm', medidas_en: '20 cm', peso: 450, ingles: 'automatico' }), []));
prova('mudancasBloqueadas: o peso entra, muda e sai', () => {
  assert.deepEqual(R.mudancasBloqueadas(gato(), { ...gato(), peso: 450 }), []);
  assert.deepEqual(R.mudancasBloqueadas({ ...gato(), peso: 450 }, { ...gato(), peso: 600 }), []);
  assert.deepEqual(R.mudancasBloqueadas({ ...gato(), peso: 450 }, gato()), []);
});
prova('ordenarComo: o peso entra a seguir às medidas, antes das fotografias', () => {
  const k = Object.keys(R.ordenarComo(gato(), { ...gato(), peso: 450 }));
  assert.equal(k.indexOf('peso'), k.indexOf('fotos') - 1, k.join(','));
});
prova('ordenarComo: as chaves que havia ficam no lugar; as novas pela ordem do formulário', () => {
  const r = R.ordenarComo({ id: 'x', nome: 'X', fotos: [], fonte: [] }, { id: 'x', nome: 'X', medidas: 'm', fotos: [], fonte: [], estado: 'a-venda' });
  assert.deepEqual(Object.keys(r), ['id', 'nome', 'estado', 'medidas', 'fotos', 'fonte']);
});

// ——— várias categorias por peça (7 dez 2026: a Clarisa quer um prato de Natal em «Pratos» e em «Natal») ———
prova('categoriasDe: a lista de categorias, sem repetidas', () => assert.deepEqual(R.categoriasDe({ categorias: ['pratos', 'natal', 'pratos'] }), ['pratos', 'natal']));
prova('categoriasDe: a peça antiga, com «categoria» em texto, vale como uma lista de uma', () => assert.deepEqual(R.categoriasDe({ categoria: 'pratos' }), ['pratos']));
/* As duas juntas só as escreve um separador do painel aberto desde antes das categorias em lista (o painel de agora
   tira a «categoria» quando grava as categorias): a «categoria» é a escolha mais nova dela, e não se pode perder. */
prova('categoriasDe: a «categoria» em texto ao lado da lista (de um painel aberto de antes) ganha à lista', () => {
  assert.deepEqual(R.categoriasDe({ categorias: ['natal'], categoria: 'pratos' }), ['pratos']);
  assert.deepEqual(R.categoriasDe({ categorias: ['natal', 'pratos'], categoria: null }), ['natal', 'pratos']);
  assert.deepEqual(R.categoriasDe({ categorias: ['natal'], categoria: '' }), ['natal']);
});
prova('categoriasDe: sem nenhuma, lista vazia', () => {
  assert.deepEqual(R.categoriasDe({}), []);
  assert.deepEqual(R.categoriasDe({ categorias: [] }), []);
  assert.deepEqual(R.categoriasDe({ categorias: ['', 3, null, 'natal'] }), ['natal']);
  assert.deepEqual(R.categoriasDe(null), []);
});
prova('duas categorias que existem: nada a dizer', () => assert.deepEqual(R.problemasDaPeca({ ...gato(), categorias: ['pratos', 'natal'] }, CTX), []));
prova('a peça antiga, com «categoria» em texto, continua certa', () => {
  const g = gato(); delete g.categorias;
  assert.deepEqual(R.problemasDaPeca({ ...g, categoria: 'pratos' }, CTX), []);
});
prova('sem nenhuma categoria: esconde, e o erro é do campo das categorias', () => {
  const p = comChave(R.problemasDaPeca({ ...gato(), categorias: [] }, CTX), 'peca:prato-gato:categoria');
  assert.equal(p?.efeito, 'esconder'); assert.equal(p.campo, 'categorias');
  assert.equal(p.mensagem, 'Escolhe pelo menos uma categoria: sem ela, a peça fica escondida do site.');
});
prova('uma das categorias não existe: esconde e diz qual', () => {
  const p = comChave(R.problemasDaPeca({ ...gato(), categorias: ['pratos', 'vasos'] }, CTX), 'peca:prato-gato:categoria');
  assert.equal(p?.efeito, 'esconder'); assert.ok(p.mensagem.includes('«vasos»'), p.mensagem);
});
prova('mudancasBloqueadas: as categorias e a quantidade mudam à vontade, e a «categoria» antiga pode sair', () => {
  const g = gato(); delete g.categorias; g.categoria = 'pratos';
  assert.deepEqual(R.mudancasBloqueadas(g, gato()), []);
  assert.deepEqual(R.mudancasBloqueadas(gato(), { ...gato(), categorias: ['natal', 'pratos'], quantidade: 7 }), []);
});
prova('ordenarComo: a quantidade entra a seguir a «Peça única»', () => {
  const g = gato(); delete g.quantidade;
  const k = Object.keys(R.ordenarComo(g, { ...g, quantidade: 4 }));
  assert.equal(k.indexOf('quantidade'), k.indexOf('unica') + 1, k.join(','));
});

// ——— a quantidade (7 dez 2026: «pode pedir as que eu tiver em stock») ———
prova('quantidade: um número inteiro de 1 a 999', () => {
  for (const q of [1, 3, 999]) assert.deepEqual(R.problemasDaPeca({ ...gato(), quantidade: q }, CTX), [], String(q));
});
prova('quantidade que não é um número inteiro: quantidade:numero', () => {
  for (const q of [2.5, '3', 'muitas']) assert.equal(comChave(R.problemasDaPeca({ ...gato(), quantidade: q }, CTX), 'peca:prato-gato:quantidade:numero')?.classe, 'avisa', String(q));
});
prova('quantidade 0: diz para a marcar como esgotada', () => {
  const p = comChave(R.problemasDaPeca({ ...gato(), quantidade: 0 }, CTX), 'peca:prato-gato:quantidade:limites');
  assert.equal(p?.classe, 'avisa'); assert.equal(p.campo, 'quantidade');
  assert.equal(p.mensagem, 'Se já não tens nenhuma, marca a peça como esgotada.');
});
prova('quantidade acima de 999: quantidade:limites', () => assert.equal(comChave(R.problemasDaPeca({ ...gato(), quantidade: 1000 }, CTX), 'peca:prato-gato:quantidade:limites')?.mensagem, 'A quantidade vai até 999.'));
prova('uma peça que não é única tem de dizer quantas há', () => {
  const g = gato(); delete g.quantidade;
  const p = comChave(R.problemasDaPeca(g, CTX), 'peca:prato-gato:quantidade');
  assert.equal(p?.classe, 'avisa'); assert.ok(!p.lembrete); assert.equal(p.campo, 'quantidade'); assert.equal(p.mensagem, 'Diz quantas tens.');
});
prova('uma peça única não precisa de quantidade', () => {
  const g = gato(); delete g.quantidade;
  assert.deepEqual(R.problemasDaPeca({ ...g, unica: true }, CTX), []);
});
prova('maximoDe: quantas se podem pedir de uma vez', () => {
  assert.equal(R.maximoDe({ ...gato(), quantidade: 4 }), 4);
  assert.equal(R.maximoDe({ ...gato(), unica: true, quantidade: 4 }), 1);
  const g = gato(); delete g.quantidade;
  assert.equal(R.maximoDe(g), 20);
  assert.equal(R.maximoDe({ ...g, quantidade: 0 }), 20);
  assert.equal(R.maximoDe({ ...g, quantidade: 'x' }), 20);
});

// ——— a ordem e o estado ———
const p = (id, estado, data, nome = id) => ({ id, estado, data, nome });
prova('ordemDoSite: as à venda primeiro, as mais novas primeiro, as esgotadas no fim', () => {
  const l = [p('esg-nova', 'esgotada', '2026-12-01'), p('velha', 'a-venda', '2025-01-01'), p('nova', 'a-venda', '2026-12-04T10:00')].sort(R.ordemDoSite);
  assert.deepEqual(l.map((x) => x.id), ['nova', 'velha', 'esg-nova']);
});
prova('ordemDoSite: no mesmo dia, a da hora mais tarde primeiro; empate pelo nome', () => {
  const l = [p('b', 'a-venda', '2026-12-04', 'Bule'), p('a', 'a-venda', '2026-12-04', 'Asa'), p('c', 'a-venda', '2026-12-04T09:00')].sort(R.ordemDoSite);
  assert.deepEqual(l.map((x) => x.id), ['c', 'a', 'b']);
});
prova('ordemDoPainel: só pela data (o estado não mexe na lista)', () => {
  const l = [p('a', 'a-venda', '2025-01-01'), p('b', 'esgotada', '2026-01-01'), p('c', 'escondida', '2024-01-01')].sort(R.ordemDoPainel);
  assert.deepEqual(l.map((x) => x.id), ['b', 'a', 'c']);
});
prova('estadoDe, noSite e aVenda', () => {
  assert.equal(R.estadoDe({ estado: 'esgotada' }), 'esgotada');
  assert.equal(R.estadoDe({ estado: 'xyz' }), 'escondida');
  assert.equal(R.estadoDe({}), 'escondida');
  assert.ok(R.noSite({ estado: 'esgotada' }) && !R.noSite({ estado: 'escondida' }));
  assert.ok(R.aVenda({ estado: 'a-venda' }) && !R.aVenda({ estado: 'esgotada' }));
});
prova('fotosEmUso: as das peças e as das categorias', () => {
  const u = R.fotosEmUso(dados([{ ...gato(), fotos: ['prato-gato-1', 'outra'] }]));
  for (const n of ['prato-gato-1', 'outra', 'cat-pratos', 'cat-casa']) assert.ok(u.has(n), n);
});
prova('as constantes do desenho', () => {
  assert.deepEqual(R.ESTADOS, ['a-venda', 'esgotada', 'escondida']);
  assert.deepEqual(R.NOMES_ESTADOS, { 'a-venda': 'À venda', esgotada: 'Esgotada', escondida: 'Escondida' });
  assert.deepEqual(R.CAMPOS_DE_NASCENCA, ['id', 'data', 'slug_en']);
  assert.deepEqual(R.TAMANHOS, { nome: 80, frase: 600, medidas: 80, fotos: 8, nomeFoto: 100, nomeCategoria: 40, curtoCategoria: 20, fraseCategoria: 160 });
  assert.deepEqual(R.LIMITES, { preco: [0.5, 10000], peso: [1, 30000], quantidade: [1, 999], zoom: [1, 3] });
  assert.ok(R.CAMPOS_EDITAVEIS.includes('categorias') && R.CAMPOS_EDITAVEIS.includes('quantidade') && R.CAMPOS_EDITAVEIS.includes('categoria'));
  assert.deepEqual(R.CAMPOS_DE_TEXTO, ['nome', 'nome_en', 'frase', 'frase_en', 'medidas', 'medidas_en']);
  assert.ok(!R.CAMPOS_EDITAVEIS.includes('data') && R.CAMPOS_EDITAVEIS.includes('estado') && R.CAMPOS_EDITAVEIS.includes('peso'));
});

// as categorias (11 dez 2026)
const certo = (c, nome) => prova(nome, () => assert.ok(c));
const CAT = (o = {}) => ({ id: 'pratos', nome: 'Pratos', curto: 'Pratos', frase: 'Pratos de barro.', foto: 'f1', nome_en: 'Plates', curto_en: 'Plates', frase_en: 'Clay plates.', slug_en: 'plates', ...o });
const PC = (lista, fotos = ['f1']) => R.problemasDasCategorias(lista, { fotos });
certo(PC([CAT()]).length === 0, 'uma categoria certa não tem problemas');
certo(PC([CAT({ nome: 'x'.repeat(41) })]).some((p) => p.chave === 'categoria:pratos:nome:comprido' && p.classe === 'avisa'), 'nome com 41 letras avisa');
certo(PC([CAT({ curto: 'x'.repeat(21) })]).some((p) => p.chave === 'categoria:pratos:curto:comprido'), 'nome curto com 21 letras avisa');
certo(PC([CAT({ frase: 'x'.repeat(161) })]).some((p) => p.chave === 'categoria:pratos:frase:comprida'), 'frase com 161 letras avisa');
certo(PC([CAT({ nome: '' })]).some((p) => p.chave === 'categoria:pratos:nome' && p.classe === 'avisa'), 'sem nome avisa');
certo(PC([CAT({ frase_en: '' })]).some((p) => p.chave === 'categoria:pratos:frase_en' && p.classe === 'avisa'), 'sem a frase inglesa avisa');
certo(PC([CAT({ foto: 'nao-existe' })]).some((p) => p.chave === 'categoria:pratos:foto-em-falta' && p.classe === 'neutraliza' && p.efeito === 'sem_fotografia'), 'fotografia fora da biblioteca neutraliza');
certo(PC([CAT({ foco: '101% 0%' })]).some((p) => p.chave === 'categoria:pratos:foco'), 'foco acima de 100 avisa');
certo(PC([CAT({ zoom: 3.5 })]).some((p) => p.chave === 'categoria:pratos:zoom') && PC([CAT({ zoom: 1.255 })]).some((p) => p.chave === 'categoria:pratos:zoom'), 'zoom fora de 1–3 ou com 3 casas avisa');
certo(PC([CAT({ foco: '0% 100%', zoom: 3 })]).length === 0, 'foco nos cantos e zoom 3 valem');
certo(PC([CAT({ nome: 'Liga 912 345 678' })]).some((p) => p.chave === 'categoria:pratos:telefone:nome'), 'um telefone avisa');
certo(PC([CAT({ frase: 'Não aceitamos devoluções.' })]).some((p) => p.chave.startsWith('categoria:pratos:frase-proibida:frase:')), 'uma frase proibida avisa');
certo(PC([CAT({ curto: 'Prendinhas' })]).some((p) => p.chave === 'categoria:pratos:nome-antigo:curto') && PC([CAT({ nome_en: 'Little gifts' })]).some((p) => p.chave === 'categoria:pratos:nome-antigo:nome_en'), 'os nomes antigos avisam');
certo(PC([CAT({ escondida: 'sim' })]).some((p) => p.chave === 'categoria:pratos:escondida'), '«escondida» que não é true avisa');
certo(PC([CAT(), { id: 'velha', slug_en: 'old', apagada: true }]).length === 0, 'uma apagada não tem campos a conferir');
certo(PC([CAT(), CAT({ slug_en: 'outro' })]).some((p) => p.chave === 'categorias:id-repetido' && p.classe === 'bloqueia'), 'id repetido bloqueia');
certo(PC([CAT(), CAT({ id: 'outra' })]).some((p) => p.chave === 'categorias:slug-en-repetido' && p.classe === 'bloqueia'), 'slug_en repetido bloqueia (apagadas incluídas)');
// problemas(): uma peça numa categoria apagada é «não existe»; esconder não cria problemas
const dadosC = (cats, peca) => ({ categorias: JSON.stringify(cats), pecas: { p: JSON.stringify(peca) }, ficheirosFotos: ['f1'] });
const PECA = { id: 'p', nome: 'P', nome_en: 'P', categorias: ['pratos'], preco: 5, unica: true, estado: 'a-venda', frase: 'F', frase_en: 'F', fotos: ['f1'], data: '2026-12-11', slug_en: 'p' };
certo(R.problemas(dadosC([CAT({ escondida: true })], PECA)).length === 0, 'esconder a categoria de uma peça não cria problemas');
certo(R.problemas(dadosC([{ id: 'pratos', slug_en: 'plates', apagada: true }, CAT({ id: 'outra', slug_en: 'other' })], PECA)).some((p) => p.chave === 'peca:p:categoria'), 'uma peça numa apagada fica «numa categoria que não existe»');
// enquadramentoDe nos extremos
certo(JSON.stringify(R.enquadramentoDe({ foco: '0% 100%', zoom: 3 })) === '{"foco":"0% 100%","zoom":3}', 'enquadramentoDe nos extremos');
certo(JSON.stringify(R.enquadramentoDe({})) === '{"foco":"50% 50%","zoom":1}' && R.enquadramentoDe({ foco: 'x', zoom: 'y' }).zoom === 1, 'enquadramentoDe sem nada, ou com lixo: o de sempre');
certo(R.focoEmTexto(45.4, -3) === '45% 0%' && R.arredondarZoom(1.256) === 1.26 && R.arredondarZoom(9) === 3, 'focoEmTexto e arredondarZoom');
// ativas
const ativas = R.categoriasAtivas([CAT(), CAT({ id: 'natal', slug_en: 'christmas', escondida: true }), { id: 'velha', slug_en: 'old', apagada: true }]);
certo(ativas.has('pratos') && !ativas.has('natal') && !ativas.has('velha'), 'categoriasAtivas: sem as escondidas e as apagadas');
certo(R.pecaNumaCategoriaAtiva({ categorias: ['natal', 'pratos'] }, ativas) && !R.pecaNumaCategoriaAtiva({ categorias: ['natal'] }, ativas), 'pecaNumaCategoriaAtiva');
// mudancasNasCategorias
const M = (a, d, pecas = []) => R.mudancasNasCategorias(a, d, { pecas }).map((x) => `${x.id}:${x.motivo}`).join(',');
const A = [CAT(), CAT({ id: 'natal', slug_en: 'christmas' })];
certo(M(A, [A[1], { ...A[0], nome: 'Pratinhos', foco: '10% 20%', zoom: 1.5, escondida: true }]) === '', 'mudar a ordem, o texto, o enquadramento e esconder: pode');
certo(M(A, [A[0]]) === 'natal:saiu', 'tirar uma da lista: não (apaga-se com «apagada»)');
certo(M(A, [A[0], { ...A[1], slug_en: 'xmas' }]) === 'natal:nascenca', 'mudar o slug_en: não');
certo(M(A, [A[0], { id: 'natal', slug_en: 'christmas', apagada: true }]) === '', 'apagar sem peças: pode');
certo(M(A, [A[0], { id: 'natal', slug_en: 'christmas', apagada: true }], [{ ...PECA, estado: 'escondida', categorias: ['natal'] }]) === 'natal:com-pecas', 'apagar com uma peça (mesmo escondida): não');
certo(M([A[0], { id: 'natal', slug_en: 'christmas', apagada: true }], A) === 'natal:voltou', 'desapagar: não');
certo(M(A, [...A, CAT({ id: 'pratos-2', slug_en: 'christmas' })]) === 'pratos-2:repetido', 'uma nova com o slug_en de outra: não');
certo(M([...A, { id: 'velha', slug_en: 'old', apagada: true }], [...A, { id: 'velha', slug_en: 'old', apagada: true }, CAT({ id: 'velha-2', slug_en: 'old' })]) === 'velha-2:repetido', 'uma nova com o slug_en de uma apagada: não');
certo(M(A, [{ ...A[0], destaque: true }, A[1]]) === 'pratos:campo', 'uma chave que o painel não conhece: não');
// fotosEmUso conta as das categorias (já contava) e não falha nas apagadas
certo(R.fotosEmUso({ categorias: JSON.stringify([CAT(), { id: 'v', slug_en: 'v', apagada: true }]) }).has('f1'), 'fotosEmUso com uma apagada');

for (const f of falhas) console.error(f);
console.log(`${falhas.length ? '✗' : 'ok:'} ${passou} provas passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
