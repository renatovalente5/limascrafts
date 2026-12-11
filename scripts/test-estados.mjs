// Os estados das peças no site, numa CÓPIA do repositório (um clone APFS numa pasta temporária: o repositório não
// muda): põe peças esgotadas e escondidas, constrói as duas línguas e confere o que o site mostra.
//   node scripts/test-estados.mjs            (--guardar deixa a cópia para ver à mão)
// O que se confere:
//   · na categoria, a esgotada vem depois de todas as à venda, com «Esgotada» e o preço apagado;
//   · a ficha da esgotada não tem o formulário: tem «Esgotada», «Perguntar se volto a fazer» e o SoldOut no ld;
//   · a escondida não tem página: o endereço dela (pt e en) reencaminha para a categoria, com noindex;
//   · o pecas.json (pt e en) não tem as escondidas e marca as esgotadas;
//   · «As preferidas»: 5, só à venda, as destaque primeiro e depois as mais novas;
//   · as medidas: «Medidas:» em português; «Size:» em inglês só com medidas_en;
//   · uma descrição curta (menos de 20 letras) leva antes o nome e a marca, nas duas línguas;
//   · o inglês das peças vai como o painel o gravou: a cópia do português («por fazer», quando a tradução falhou) e
//     um nome próprio português no nome inglês não param o testar.mjs, que continua a apanhar o resto;
//   · o que a Clarisa escreve numa peça é dela: palavras de todos os dias que o testar.mjs apanharia num texto do site
//     («basta dizer», «change your mind», «undefined», «gerado por IA») vão para o site sem parar a publicação; um
//     telefone ou uma frase que a lei proíbe escondem só essa peça (as regras) e não chegam a nenhuma página; as
//     frases proibidas das regras são as do legal-comum; e o testar.mjs continua a apanhá-las nos textos do site;
//   · várias categorias (7 dez 2026): uma peça em duas aparece nas duas, e a primeira é a da ficha; uma categoria sem
//     peças no site não aparece (nem página, nem ligações); uma escondida cuja categoria não está no site leva à loja;
//   · a quantidade (7 dez 2026): o formulário deixa pedir até à quantidade dela, com 1 não há escolha, sem quantidade
//     vai até 20; o pecas.json leva o «maximo» de cada peça;
//   · o scripts/testar.mjs passa na cópia.
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as R from '../src/lib/regras.mjs';
import { CAMINHOS_ANTIGOS } from '../src/reencaminhar.mjs';
import { frasesProibidas } from '../legal-comum/index.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const pasta = mkdtempSync(join(tmpdir(), 'limascrafts-estados-'));
const copia = join(pasta, 'site');
try { execFileSync('cp', ['-c', '-R', raiz, copia]); } catch { execFileSync('cp', ['-R', raiz, copia]); }

const ficheiro = (id) => join(copia, 'content/pecas', `${id}.json`);
const mudar = (id, campos) => {
  const p = JSON.parse(readFileSync(ficheiro(id), 'utf8'));
  writeFileSync(ficheiro(id), JSON.stringify({ ...p, ...campos }, null, 2) + '\n');
};
// Primeiro, todas as peças à venda, como estavam quando estas provas se escreveram: a Clarisa esconde e mostra peças no
// painel (a 7 dez escondeu 25), e as provas não podem depender disso. Depois, cada prova muda o que precisa.
for (const n of readdirSync(join(copia, 'content/pecas')).filter((x) => x.endsWith('.json'))) mudar(n.slice(0, -5), { estado: 'a-venda' });

// Nenhuma peça é fixa: ela apaga e acrescenta peças no painel. Cada cenário escolhe a sua no content/ da cópia, entre as
// peças que estão no site (o util.mjs da cópia: fotografia, nomes, e pelo menos uma categoria ativa), e nunca a mesma
// duas vezes; sem peça que sirva, o teste pára com uma mensagem clara. As categorias das que precisam delas põem-se aqui.
const doSite = JSON.parse(execFileSync('node', ['--input-type=module', '-e',
  `const U = await import(${JSON.stringify(pathToFileURL(join(copia, 'src/util.mjs')).href)});
   console.log(JSON.stringify({ ids: U.pecas.map((p) => p.id), cats: U.categorias.map((c) => ({ id: c.id, n: U.pecasDe(c.id).length })) }));`],
{ cwd: copia, encoding: 'utf8' }));
const peca = (id) => JSON.parse(readFileSync(ficheiro(id), 'utf8'));
const usadas = new Set();
/** Uma peça do site (à venda) escolhida no content/ da cópia, que ainda não serviu a outro cenário. */
const escolher = (descricao, serve = () => true) => {
  const id = [...doSite.ids].sort().find((x) => { const p = JSON.parse(readFileSync(ficheiro(x), 'utf8')); return !usadas.has(x) && p.estado === 'a-venda' && serve(p); });
  if (!id) throw new Error(`não há nenhuma peça à venda ${descricao} no content/: o teste não se pode montar`);
  usadas.add(id);
  return id;
};
const texto = (v) => typeof v === 'string' && v.trim() !== '';
// As categorias da prova: P, onde ficam as peças dos estados (a mais cheia do site), e Q, outra, para a peça em duas.
const porCheia = [...doSite.cats].sort((x, y) => y.n - x.n || x.id.localeCompare(y.id));
if (porCheia.length < 2) throw new Error('são precisas pelo menos 2 categorias ativas com peças no content/');
const P = porCheia[0].id;
const Q = porCheia[1].id;

const TEMDESTAQUE = doSite.ids.some((id) => peca(id).destaque === true);
const NATAL_ESGOTADA = escolher('que entraria nas preferidas', (p) => !TEMDESTAQUE || p.destaque === true);
const ESGOTADA = escolher('com nome e medidas a pôr (a esgotada)');
const ESCONDIDA = escolher('para esconder, que já existia nas propostas B e C (o endereço antigo reencaminha)', (p) => CAMINHOS_ANTIGOS.includes(`/pecas/${p.id}/`));
const MEDIDAS_PT = escolher('para ficar só com medidas em português');
const SEM_MEDIDAS = escolher('com uma descrição de 20 letras ou mais, numa só linha', (p) => texto(p.frase) && p.frase === p.frase.trim() && p.frase.length >= 20 && !/[\n\r]/.test(p.frase));
const JARRA = escolher('para esconder com a categoria dela');
const CURTA = escolher('para lhe pôr uma descrição curta');
const GATOS_ID = escolher('para ficar com o inglês «por fazer»', (p) => texto(p.slug_en));
const CORACOES = escolher('para lhe pôr um nome inglês com «Corações»', (p) => texto(p.slug_en));
const LIVRE_ID = escolher('para lhe pôr palavras de todos os dias');
const TELEFONE = escolher('para lhe pôr um telefone');
const ILUSTRATIVAS = escolher('para lhe pôr uma frase que a lei proíbe');
const DUAS = escolher('para pôr em duas categorias');
const PRENDINHAS_ID = escolher('para a categoria nova «Prendinhas»');
const SEM_CATEGORIA = escolher('para esconder numa categoria sem peças');
const CAVALINHO = escolher('para pedir até 3');
const LAGARTO = escolher('para pedir só 1');
const FOLHA = escolher('sem quantidade (até 20)');

const lerPeca = peca;
/** A página da categoria de uma peça (a primeira das dela), como o reencaminhamento de uma escondida a mostra. */
const daCategoria = (id) => `/loja/${R.categoriasDe(lerPeca(id))[0]}/`;
const trocarCategorias = (id, categorias, campos = {}) => {
  const p = lerPeca(id);
  delete p.categoria;
  writeFileSync(ficheiro(id), JSON.stringify({ ...p, categorias, ...campos }, null, 2) + '\n');
};
const fCategorias = join(copia, 'content/categorias.json');
const catalogo = JSON.parse(readFileSync(fCategorias, 'utf8'));
const categoria = (id) => catalogo.find((k) => k.id === id);
const slugEn = (id) => R.slugEnDe(lerPeca(id));

// As peças que a prova põe em P ficam só nessa categoria (a primeira categoria delas é então a do reencaminhamento).
for (const id of [ESGOTADA, ESCONDIDA, JARRA, TELEFONE, ILUSTRATIVAS]) trocarCategorias(id, [P]);
mudar(ESGOTADA, { estado: 'esgotada', medidas: 'Ø 22 cm', medidas_en: 'Ø 22 cm' });
mudar(ESCONDIDA, { estado: 'escondida' });
mudar(MEDIDAS_PT, { medidas: '20 × 20 cm', medidas_en: undefined });
mudar(SEM_MEDIDAS, { medidas: undefined, medidas_en: undefined });
mudar(NATAL_ESGOTADA, { estado: 'esgotada' });
mudar(JARRA, { estado: 'escondida' });
// O texto das peças é o que o painel grava: uma descrição curta; o inglês «por fazer» (a tradução falhou ao gravar e
// ficou a cópia do português, aqui com uma linha nova na descrição); e um nome próprio português no nome inglês.
mudar(CURTA, { frase: 'Pintado à mão.', frase_en: 'Hand painted.' });
const GATOS = { nome: 'Gatos com coração', frase: 'Três gatos de barro com um coração.\nPintados à mão, para pendurar à janela.', medidas: '3 peças de 10 cm' };
mudar(GATOS_ID, { ...GATOS, nome_en: GATOS.nome, frase_en: GATOS.frase, medidas_en: GATOS.medidas, ingles: 'por-fazer' });
mudar(CORACOES, { nome_en: '“Corações” hearts', ingles: 'automatico' });
// Palavras de todos os dias que o testar.mjs apanharia num texto do site; um telefone (de ensaio: 900…); uma frase que
// a lei proíbe.
const LIVRE = {
  frase: 'Faço noutras cores, basta dizer. Pintado à mão, nada gerado por IA.',
  frase_en: 'If you change your mind about the colour, just tell me. The shape stays undefined until the kiln. Nothing AI-generated.',
};
mudar(LIVRE_ID, LIVRE);
mudar(TELEFONE, { frase: 'Para encomendas, liga-me: 900 000 000.', frase_en: 'To order, call me: 900 000 000.' });
mudar(ILUSTRATIVAS, { frase: 'Fotografias meramente ilustrativas: cada peça é única.', frase_en: 'Photos for illustration only: each piece is unique.' });

// Várias categorias e a quantidade (7 dez 2026). Duas categorias novas no catálogo da cópia (com ids só deste teste, que
// não chocam com as dela): «Prendinhas», com uma peça, e «Promoções», sem nenhuma no site.
const PRENDINHAS = 'ensaio-prendinhas';
const PROMOCOES = 'ensaio-promocoes';
const catNova = (id, nome, nomeEn, foto) => ({ id, nome, curto: nome, frase: `${nome} feitas à mão.`, foto, nome_en: nomeEn, curto_en: nomeEn, frase_en: `${nomeEn}, handmade.`, slug_en: R.gerarSlug(nomeEn) });
const juntar = (c) => { if (!catalogo.some((k) => k.id === c.id)) catalogo.push(c); };
juntar(catNova(PRENDINHAS, 'Prendinhas de ensaio', 'Test little gifts', lerPeca(PRENDINHAS_ID).fotos[0]));
juntar(catNova(PROMOCOES, 'Promoções de ensaio', 'Test sale', lerPeca(CAVALINHO).fotos[0]));
writeFileSync(fCategorias, JSON.stringify(catalogo, null, 2) + '\n');
trocarCategorias(DUAS, [P, Q]);
trocarCategorias(PRENDINHAS_ID, [PRENDINHAS]);
trocarCategorias(SEM_CATEGORIA, [PROMOCOES], { estado: 'escondida' });
mudar(CAVALINHO, { unica: false, quantidade: 3 });
mudar(LAGARTO, { unica: false, quantidade: 1 });
mudar(FOLHA, { unica: false, quantidade: undefined });

const correr = (cmd, args) => execFileSync(cmd, args, { cwd: copia, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const saidaDe = (e) => `${String(e.stdout || '')}${String(e.stderr || '')}`;
let construiu = false;
let testar = '';
const falhas = [];
try {
  correr('sh', ['scripts/construir.sh', '', 'https://limascrafts.pt']);
  construiu = true;
} catch (e) {
  falhas.push(`a construção falhou:\n${saidaDe(e)}`.slice(0, 3000));
}
if (construiu) try { testar = correr('node', ['scripts/testar.mjs', '_site']); } catch (e) { testar = saidaDe(e); }

let passou = 0;
function prova(nome, f) { try { f(); passou++; } catch (e) { falhas.push(`✗ ${nome}\n    ${String(e.message).split('\n').join('\n    ')}`); } }
const certo = (cond, msg) => { if (!cond) throw new Error(msg); };
const pagina = (c) => { const f = join(copia, '_site', c, c.endsWith('.json') ? '' : 'index.html'); certo(existsSync(f), `falta ${c}`); return readFileSync(f, 'utf8'); };
const ehStubPara = (h, destino) => h.includes('content="redirect-stub"') && h.includes(`<a id="go" href="${destino}">`) && h.includes('name="robots" content="noindex"');
const cartoes = (h) => [...h.matchAll(/<a class="cartao" href="\/(?:pecas|en\/pieces)\/([a-z0-9-]+)\/"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ slug: m[1], html: m[2] }));
const pecasNaCopia = Object.fromEntries([ESGOTADA, ESCONDIDA, NATAL_ESGOTADA].map((id) => [id, peca(id)]));
const slugCat = (id) => categoria(id).slug_en;

if (construiu) {
  prova('o testar.mjs passa na cópia', () => certo(testar.startsWith('ok:'), testar.slice(0, 3000)));

  prova('na categoria, a esgotada vem depois de todas as à venda, com «Esgotada» e o preço apagado', () => {
    const l = cartoes(pagina(`loja/${P}/`));
    const i = l.findIndex((c) => c.slug === ESGOTADA);
    certo(l.length >= 3, `a categoria ${P} só tem ${l.length} peças`);
    certo(i === l.length - 1, `a esgotada (${ESGOTADA}) está em ${i + 1} de ${l.length}`);
    certo(/etiqueta--esgotada[^>]*>Esgotada</.test(l[i].html), 'sem a etiqueta «Esgotada»');
    certo(l[i].html.includes('preco--esgotada'), 'sem o preço apagado');
    certo(!l.some((c) => c.slug === ESCONDIDA), 'a escondida aparece na categoria');
    certo(!l.slice(0, -1).some((c) => c.html.includes('Esgotada')), 'uma à venda com «Esgotada»');
  });
  prova('em inglês, a etiqueta é «Sold out»', () => {
    const l = cartoes(pagina(`en/shop/${slugCat(P)}/`));
    const c = l.find((x) => x.slug === slugEn(ESGOTADA));
    certo(c && /etiqueta--esgotada[^>]*>Sold out</.test(c.html), 'sem «Sold out» no cartão');
    certo(l.at(-1).slug === slugEn(ESGOTADA), 'a esgotada não está no fim');
  });

  prova('a ficha da esgotada: sem formulário, «Esgotada», «Perguntar se volto a fazer» e SoldOut', () => {
    const h = pagina(`pecas/${ESGOTADA}/`);
    certo(!h.includes('data-peca='), 'ainda tem o formulário «Juntar ao pedido»');
    certo(h.includes('esgotada__rotulo') && />Esgotada</.test(h), 'sem o rótulo «Esgotada»');
    const m = h.match(/href="(mailto:[^"]+)"[^>]*>[\s\S]{0,400}?Perguntar se volto a fazer/);
    certo(m, 'sem «Perguntar se volto a fazer»');
    const u = new URL(m[1].replace(/&amp;/g, '&'));
    certo(u.searchParams.get('subject') === `Volta a fazer: ${pecasNaCopia[ESGOTADA].nome}?`, `assunto: ${u.searchParams.get('subject')}`);
    const corpo = u.searchParams.get('body');
    certo(corpo.startsWith('Olá Clarisa,\n\nA peça ') && corpo.includes(`está esgotada. Volta a fazê-la?\n\nhttps://limascrafts.pt/pecas/${ESGOTADA}/\n\nObrigado/a!`), `corpo: ${corpo}`);
    certo(h.includes('https://schema.org/SoldOut') && !h.includes('https://schema.org/InStock'), 'o ld não diz SoldOut');
    certo(/class="ficha__medidas"[^>]*>[\s\S]*?Medidas:[\s\S]*?Ø 22 cm/.test(h), 'sem a linha das medidas');
  });
  prova('a ficha da esgotada em inglês', () => {
    const h = pagina(`en/pieces/${slugEn(ESGOTADA)}/`);
    certo(!h.includes('data-peca=') && />Sold out</.test(h), 'sem «Sold out» ou ainda com o formulário');
    const m = h.match(/href="(mailto:[^"]+)"[^>]*>[\s\S]{0,400}?Ask if I’ll make it again/);
    certo(m, 'sem «Ask if I’ll make it again»');
    const u = new URL(m[1].replace(/&amp;/g, '&'));
    certo(u.searchParams.get('subject') === `Will you make it again: ${pecasNaCopia[ESGOTADA].nome_en}?`, `subject: ${u.searchParams.get('subject')}`);
    certo(u.searchParams.get('body').includes(` is sold out. Will you make it again?\n\nhttps://limascrafts.pt/en/pieces/${slugEn(ESGOTADA)}/\n\nThank you!`), 'o corpo do email');
    certo(/class="ficha__medidas"[^>]*>[\s\S]*?Size:[\s\S]*?Ø 22 cm/.test(h), 'sem «Size:»');
  });
  prova('as medidas sem o inglês só aparecem em português', () => {
    certo(/class="ficha__medidas"[^>]*>[\s\S]*?20 × 20 cm/.test(pagina(`pecas/${MEDIDAS_PT}/`)), 'sem as medidas em pt');
    certo(!pagina(`en/pieces/${slugEn(MEDIDAS_PT)}/`).includes('ficha__medidas'), 'as medidas aparecem em inglês sem medidas_en');
    certo(!pagina(`pecas/${SEM_MEDIDAS}/`).includes('ficha__medidas'), 'uma peça sem medidas tem a linha');
  });
  prova('uma à venda continua com o formulário', () => certo(pagina(`pecas/${SEM_MEDIDAS}/`).includes(`data-peca="${SEM_MEDIDAS}"`), 'sem formulário'));

  prova('a escondida não tem página: o endereço reencaminha para a categoria (pt e en)', () => {
    certo(ehStubPara(pagina(`pecas/${ESCONDIDA}/`), `/loja/${P}/`), `/pecas/${ESCONDIDA}/ não é um reencaminhamento para /loja/${P}/`);
    certo(ehStubPara(pagina(`en/pieces/${slugEn(ESCONDIDA)}/`), `/en/shop/${slugCat(P)}/`), `/en/pieces/${slugEn(ESCONDIDA)}/ não é um reencaminhamento para /en/shop/${slugCat(P)}/`);
    certo(ehStubPara(pagina(`pecas/${JARRA}/`), daCategoria(JARRA)), `a escondida ${JARRA} não vai para ${daCategoria(JARRA)}`);
    certo(ehStubPara(pagina(`propostas/c/pecas/${ESCONDIDA}/`), `/loja/${P}/`), 'o link antigo da proposta não vai para a categoria');
  });

  prova('o pecas.json não tem as escondidas e marca as esgotadas (pt e en)', () => {
    for (const c of ['pecas.json', 'en/pecas.json']) {
      const l = JSON.parse(pagina(c));
      certo(!l.some((p) => p.id === ESCONDIDA), `${c}: tem a escondida`);
      certo(l.find((p) => p.id === ESGOTADA)?.esgotada === true, `${c}: ${ESGOTADA} não está esgotada: true`);
      certo(l.find((p) => p.id === SEM_MEDIDAS)?.esgotada === false, `${c}: ${SEM_MEDIDAS} devia ter esgotada: false`);
    }
  });

  prova('«As preferidas»: 5, só à venda, as destaque primeiro e depois as mais novas', () => {
    const h = pagina('');
    const sec = h.match(/<section class="seccao preferidas"[\s\S]*?<\/section>/)[0];
    const ids = cartoes(sec).map((c) => c.slug);
    certo(ids.length === 5, `${ids.length} peças`);
    const ler = (id) => JSON.parse(readFileSync(ficheiro(id), 'utf8'));
    const todas = execFileSync('ls', [join(copia, 'content/pecas')], { encoding: 'utf8' }).trim().split('\n').map((n) => ler(n.replace(/\.json$/, '')));
    for (const id of ids) certo(ler(id).estado === 'a-venda', `${id} não está à venda`);
    certo(!ids.includes(NATAL_ESGOTADA), 'a esgotada está nas preferidas');
    const dest = ids.map((id) => Boolean(ler(id).destaque));
    certo(dest.indexOf(false) === -1 || !dest.slice(dest.indexOf(false)).includes(true), `as destaque não vêm primeiro: ${ids.join(', ')}`);
    const resto = ids.filter((id) => !ler(id).destaque);
    if (resto.length) {
      const ultima = ler(resto.at(-1)).data;
      const maisNova = todas.filter((p) => p.estado === 'a-venda' && !p.destaque && !ids.includes(p.id) && p.data > ultima);
      certo(!maisNova.length, `ficou de fora uma mais nova: ${maisNova.map((p) => p.id).join(', ')}`);
    }
    // todas as destaque à venda entram (até 5); o resto são as mais novas
    const destaques = Math.min(5, todas.filter((p) => p.estado === 'a-venda' && p.destaque).length);
    certo(ids.length - resto.length === destaques, `deviam ser ${destaques} destaque e ${5 - destaques} das mais novas: ${ids.join(', ')}`);
  });

  const descricao = (h) => (h.match(/<meta name="description" content="([^"]*)">/) || [])[1] ?? '';
  const h1 = (h) => (h.match(/<h1[^>]*>([^<]*)<\/h1>/) || [])[1] ?? '';
  const desescapar = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  prova('uma descrição curta (menos de 20 letras) leva antes o nome e a marca, nas duas línguas; uma comprida fica igual', () => {
    const c = peca(CURTA);
    certo(desescapar(descricao(pagina(`pecas/${CURTA}/`))) === `${c.nome} da Limas’Crafts. Pintado à mão.`, `pt: «${descricao(pagina(`pecas/${CURTA}/`))}»`);
    certo(desescapar(descricao(pagina(`en/pieces/${slugEn(CURTA)}/`))) === `${c.nome_en} by Limas’Crafts. Hand painted.`, `en: «${descricao(pagina(`en/pieces/${slugEn(CURTA)}/`))}»`);
    const frase = peca(SEM_MEDIDAS).frase;
    certo(desescapar(descricao(pagina(`pecas/${SEM_MEDIDAS}/`))) === frase, `a de ${SEM_MEDIDAS} mudou: «${descricao(pagina(`pecas/${SEM_MEDIDAS}/`))}»`);
  });

  prova('o inglês «por fazer» (a cópia do português) e um nome próprio português no inglês vão para o site sem parar o testar.mjs', () => {
    certo(!testar.includes('português na página inglesa'), `o testar.mjs queixa-se do português:\n${testar.split('\n').filter((l) => l.includes('português na página inglesa')).slice(0, 12).join('\n')}`);
    const g = pagina(`en/pieces/${slugEn(GATOS_ID)}/`);
    certo(h1(g) === GATOS.nome, `o título da ficha inglesa: «${h1(g)}»`);
    certo(g.includes('Três gatos de barro com um coração.') && g.includes('Pintados à mão, para pendurar à janela.'), 'a descrição copiada não está na ficha inglesa');
    certo(/class="ficha__medidas"[^>]*>[\s\S]*?Size:[\s\S]*?3 peças de 10 cm/.test(g), 'sem as medidas copiadas');
    certo(h1(pagina(`en/pieces/${slugEn(CORACOES)}/`)) === '“Corações” hearts', `o nome inglês com «Corações»: «${h1(pagina(`en/pieces/${slugEn(CORACOES)}/`))}»`);
  });

  prova('as palavras de todos os dias numa peça («basta dizer», «undefined», «gerado por IA») vão para o site sem parar o testar.mjs', () => {
    for (const q of ['frase que empurra a desistir', 'texto estragado', 'menção a imagens de IA']) {
      certo(!testar.includes(q), `o testar.mjs queixa-se de um texto da peça («${q}»):\n${testar.split('\n').filter((l) => l.includes(q)).slice(0, 6).join('\n')}`);
    }
    certo(pagina(`pecas/${LIVRE_ID}/`).includes(LIVRE.frase), 'a descrição não está na ficha portuguesa');
    certo(pagina(`en/pieces/${slugEn(LIVRE_ID)}/`).includes(LIVRE.frase_en), 'a descrição não está na ficha inglesa');
  });
  prova('um telefone ou uma frase que a lei proíbe escondem só essa peça: o endereço leva à categoria e o texto não chega ao site', () => {
    certo(ehStubPara(pagina(`pecas/${TELEFONE}/`), daCategoria(TELEFONE)), 'a peça com o telefone não ficou escondida');
    certo(ehStubPara(pagina(`pecas/${ILUSTRATIVAS}/`), daCategoria(ILUSTRATIVAS)), 'a peça com «fotografias meramente ilustrativas» não ficou escondida');
    certo(pagina(`en/pieces/${slugEn(TELEFONE)}/`).includes('content="redirect-stub"'), 'a ficha inglesa da peça com o telefone não é um reencaminhamento');
    const ficheiros = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
      ? (e.name === 'assets' ? [] : ficheiros(join(d, e.name))) : /\.(html|json|xml|txt)$/.test(e.name) ? [join(d, e.name)] : []));
    const tudo = ficheiros(join(copia, '_site')).map((f) => readFileSync(f, 'utf8')).join('\n');
    certo(!tudo.includes('900 000 000'), 'o número de telefone está numa página do site');
    certo(!/meramente ilustrativas|illustration only/i.test(tudo), 'a frase proibida está numa página do site');
  });
  prova('as frases proibidas das regras (que escondem a peça) são as do legal-comum (que o testar.mjs procura)', () => {
    certo(JSON.stringify(R.FRASES_PROIBIDAS) === JSON.stringify(frasesProibidas), `regras: ${JSON.stringify(R.FRASES_PROIBIDAS)}\nlegal-comum: ${JSON.stringify(frasesProibidas)}`);
  });

  prova('uma peça em duas categorias aparece nas duas (pt e en), e a ficha leva à primeira', () => {
    certo(cartoes(pagina(`loja/${P}/`)).some((c) => c.slug === DUAS), `não está em ${P}`);
    certo(cartoes(pagina(`loja/${Q}/`)).some((c) => c.slug === DUAS), `não está em ${Q}`);
    certo(cartoes(pagina(`en/shop/${slugCat(Q)}/`)).some((c) => c.slug === slugEn(DUAS)), `não está em ${slugCat(Q)} (en)`);
    certo(cartoes(pagina(`en/shop/${slugCat(P)}/`)).some((c) => c.slug === slugEn(DUAS)), `não está em ${slugCat(P)} (en)`);
    certo(new RegExp(`class="ficha__categoria" href="/loja/${P}/"`).test(pagina(`pecas/${DUAS}/`)), 'a ficha não leva à primeira categoria');
  });
  prova('uma categoria sem peças no site não aparece; com uma, aparece', () => {
    // desde as categorias escondidas/vazias, o endereço de uma sem peças não é uma página: reencaminha para a loja
    certo(ehStubPara(pagina(`loja/${PROMOCOES}/`), '/loja/'), 'a categoria vazia tem página');
    certo(ehStubPara(pagina(`en/shop/${slugCat(PROMOCOES)}/`), '/en/shop/'), 'a categoria vazia tem página em inglês');
    for (const c of ['', 'loja/', `pecas/${CAVALINHO}/`]) certo(!pagina(c).includes(`/loja/${PROMOCOES}/`), `«/${c}» liga à categoria vazia`);
    certo(cartoes(pagina(`loja/${PRENDINHAS}/`)).some((c) => c.slug === PRENDINHAS_ID), 'a Prendinhas não tem a peça');
    certo(pagina('loja/').includes(`href="/loja/${PRENDINHAS}/"`), 'a loja não liga à Prendinhas');
  });
  prova('uma escondida cuja categoria não está no site leva à loja', () => certo(ehStubPara(pagina(`pecas/${SEM_CATEGORIA}/`), '/loja/'), 'não reencaminha para a loja'));
  prova('a quantidade: pede-se até à quantidade dela; com 1, sem escolha; sem quantidade, até 20', () => {
    const cav = pagina(`pecas/${CAVALINHO}/`);
    certo(/name="quantidade"[^>]*max="3"/.test(cav), 'o cavalinho não vai até 3');
    certo(cav.includes('data-maximo="3"'), 'o formulário do cavalinho não diz o máximo');
    const lag = pagina(`pecas/${LAGARTO}/`);
    certo(!lag.includes('name="quantidade"') && lag.includes('data-maximo="1"'), 'o lagarto (há só 1) tem escolha de quantidade');
    certo(/name="quantidade"[^>]*max="20"/.test(pagina(`pecas/${FOLHA}/`)), 'sem quantidade, não vai até 20');
    for (const c of ['pecas.json', 'en/pecas.json']) {
      const l = JSON.parse(pagina(c));
      const m = (id) => l.find((p) => p.id === id)?.maximo;
      certo(m(CAVALINHO) === 3 && m(LAGARTO) === 1 && m(FOLHA) === 20, `${c}: os máximos ${m(CAVALINHO)}, ${m(LAGARTO)}, ${m(FOLHA)}`);
      certo(l.every((p) => Number.isInteger(p.maximo) && p.maximo >= 1), `${c}: há peças sem «maximo»`);
    }
  });

  // Por último, porque mexe no _site da cópia.
  prova('o testar.mjs continua a apanhar o português esquecido numa página inglesa (também ao lado do inglês de uma peça), e as frases e o telefone num texto do site', () => {
    const meter = (c, html) => { const f = join(copia, '_site', c, 'index.html'); writeFileSync(f, readFileSync(f, 'utf8').replace('</main>', `${html}\n</main>`)); };
    meter(`en/pieces/${slugEn(CURTA)}/`, '<p>Peças pintadas à mão</p>');
    meter(`en/pieces/${slugEn(GATOS_ID)}/`, `<p>${GATOS.nome} — ver mais</p>`);
    meter('termos/', '<p>Para desistir, basta dizer.</p>');
    meter('contactos/', '<p>Liga-me: 900 000 000</p>');
    let r = '';
    try { r = correr('node', ['scripts/testar.mjs', '_site']); } catch (e) { r = saidaDe(e); }
    certo(r.includes(`/en/pieces/${slugEn(CURTA)}/index.html: português na página inglesa: «Peças pintadas à mão»`), `não apanhou o português na ficha da peça de descrição curta:\n${r.slice(0, 1500)}`);
    certo(r.includes(`/en/pieces/${slugEn(GATOS_ID)}/index.html: português na página inglesa: «${GATOS.nome} — ver mais»`), `não apanhou o «ver mais» ao lado do nome por fazer:\n${r.slice(0, 1500)}`);
    certo(r.includes('/termos/index.html: frase que empurra a desistir: «basta dizer»'), `não apanhou o «basta dizer» num texto do site:\n${r.slice(0, 1500)}`);
    certo(r.includes('/contactos/index.html: número de telefone escrito à vista'), `não apanhou o telefone num texto do site:\n${r.slice(0, 1500)}`);
    certo(r.startsWith('4 problema(s)'), `devia ter só estes 4 problemas:\n${r.slice(0, 1500)}`);
  });
}

for (const f of falhas) console.error(f);
if (process.argv.includes('--guardar')) console.log(`a cópia ficou em ${copia}`);
else rmSync(pasta, { recursive: true, force: true });
console.log(`${falhas.length ? '✗' : 'ok:'} ${passou} provas passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
