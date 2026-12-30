// Confere o site construído (_site/: o português na raiz, o inglês em /en/ e os reencaminhamentos das propostas
// antigas): as páginas que existem, comparadas com a lista nos dois sentidos; ligações e ficheiros que existem; um só
// <h1>, título, descrição e partilha em cada página; noindex na pré-visualização; a língua de cada página e as ligações
// para a mesma página na outra língua (hreflang e a escolha da língua: a lista do cabeçalho e o menu do telemóvel, que
// só abre com o botão), sem misturar as línguas; nada de «undefined»; as
// peças do pedido de cada língua; os portes por peso (a conta do browser é a do gerador); o Livro de Reclamações no
// rodapé; nenhuma das frases que a lei proíbe (legal-comum); nenhum telefone à vista que não seja o da loja, e esse sempre
// com o custo da chamada logo a seguir. Os textos das peças são os que a
// Clarisa escreve: as regras (src/lib/regras.mjs) escondem a que tenha um telefone ou uma frase que a lei proíbe; o
// resto é dela e não conta como texto do site.
// Corre depois de construir:  node scripts/testar.mjs [_site] [/base]   (--final: falha também com «[por confirmar]»)
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { procurarFrasesProibidas, BOTAO_ENCOMENDA } from '../legal-comum/index.mjs';
import { conferirAssinatura } from '../src/assinatura-r-digital.mjs';
import {
  traduzCaminho, HTML_LANG, PREFIXO, MARCA, pecas, pecasDe, aVenda, categorias, IMAGENS, esgotada, reencaminhamentosDasEscondidas, reencaminhamentosDasCategorias, todasAsCategorias, PORTES, esc,
} from '../src/util.mjs';
import * as Portes from '../src/lib/portes.mjs';
import { PAISES_UE } from '../src/lib/paises.mjs';
import * as R from '../src/lib/regras.mjs';
import { PREFIXOS_ANTIGOS, CAMINHOS_ANTIGOS } from '../src/reencaminhar.mjs';
import { VERIFICACOES, INDEXNOW, FORA_DO_GOOGLE, OUTROS_NOMES, FICHA_NO_GOOGLE, PINTEREST, tituloDaCategoria, tituloNoGoogle } from '../src/seo.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
// --api=<url>: o endereço do Worker das encomendas com que o site foi construído (sem ele, o do content/marca.json, se houver)
const apiArg = process.argv.find((a) => a.startsWith('--api='));
const apiEsperada = (apiArg ? apiArg.slice('--api='.length) : MARCA.encomendas || '').replace(/\/$/, '');
const final = process.argv.includes('--final');
const site = join(raiz, args[0] || '_site');
const base = (args[1] || '').replace(/\/$/, '');
const erros = [];
const falha = (f, m) => erros.push(`${f.replace(site, '')}: ${m}`);
// o telefone da loja (content/marca.json) e o custo da chamada, que a lei manda pôr junto de cada número (DL 59/2021, art. 3.º)
const TELEFONE = MARCA.telefone || '';
const TEL_DA_LOJA = TELEFONE ? `+351${TELEFONE.replace(/\s/g, '')}` : '';
// o hreflang (a língua que o Google lê): o inglês é para quem o fala, seja de que país for. Com «en-GB» as páginas em inglês
// diziam-se para o Reino Unido, para onde a loja não envia (26 dez 2026)
const HREFLANG = { pt: 'pt-PT', en: 'en' };
const CUSTO_DA_CHAMADA = { pt: 'Chamada para rede móvel nacional', en: 'Call to a Portuguese mobile' };
if (TELEFONE && !/^9\d{2} \d{3} \d{3}$/.test(TELEFONE)) falha('content/marca.json', 'o telefone devia ser um telemóvel, escrito «9xx xxx xxx» (num fixo, o custo da chamada diz-se de outra maneira)');

const BORDAS = `<header class="topo">\n  ${['saida', 'cima', 'baixo'].map((x) => `<i class="topo__borda topo__borda--${x}" aria-hidden="true"></i>`).join('')}\n`;

// ——— que páginas devem existir (o caminho português de cada uma, e o seu endereço em cada língua) ———
const CAMINHOS = ['/', '/loja/', ...categorias.map((c) => `/loja/${c.id}/`), ...pecas.map((p) => `/pecas/${p.id}/`),
  '/pedido/', ...(apiEsperada ? ['/encomenda/'] : []), '/por-encomenda/', '/sobre/', '/como-encomendar/', '/contactos/', '/termos/', '/privacidade/'];
const esperadas = new Map(); // endereço → { lingua, caminho }
for (const c of CAMINHOS) for (const l of ['pt', 'en']) esperadas.set(traduzCaminho(c, l), { lingua: l, caminho: c });
esperadas.set('/404.html', { lingua: 'pt', caminho: '/404.html' });
const stubsEsperados = new Set(PREFIXOS_ANTIGOS.flatMap((p) => CAMINHOS_ANTIGOS.map((c) => `${p}${c}`)));
// as peças escondidas: o endereço da ficha (nas duas línguas) leva à categoria
const dasEscondidas = new Map(['pt', 'en'].flatMap((l) => reencaminhamentosDasEscondidas(l).map((r) => [r.endereco, traduzCaminho(r.para, l)])));
for (const e of dasEscondidas.keys()) stubsEsperados.add(e);
// as categorias fora do site (escondidas, apagadas ou sem peças): o endereço leva à loja
for (const l of ['pt', 'en']) for (const r of reencaminhamentosDasCategorias(l)) stubsEsperados.add(r.endereco);
for (const e of esperadas.keys()) if (!/^\/(en\/)?([a-z0-9-]+\/)*$|^\/404\.html$/.test(e)) falha(e, 'endereço com letras fora de a-z, 0-9 e «-»');

// ——— o que há na pasta ———
const ficheiros = [];
(function andar(d) {
  for (const n of readdirSync(d)) {
    const f = join(d, n);
    if (statSync(f).isDirectory()) { if (n !== 'assets') andar(f); } else if (n.endsWith('.html')) ficheiros.push(f);
  }
})(site);
// as notas de trabalho (o LEIA.md dos logótipos dos pagamentos e afins) ficam no repositório, nunca no site publicado
(function semNotas(d) {
  for (const n of readdirSync(d)) {
    const f = join(d, n);
    if (statSync(f).isDirectory()) semNotas(f); else if (n.toLowerCase().endsWith('.md')) falha(f, 'nota de trabalho (.md) publicada no site');
  }
})(site);
const endereco = (f) => { const r = f.slice(site.length); return r.endsWith('/index.html') ? r.slice(0, -'index.html'.length) : r; };
const ehStub = (h) => h.includes('<meta name="generator" content="redirect-stub">');
const paginas = new Map(); const stubs = new Map();
for (const f of ficheiros) { const h = readFileSync(f, 'utf8'); (ehStub(h) ? stubs : paginas).set(endereco(f), { f, h }); }
for (const e of esperadas.keys()) if (!paginas.has(e)) falha(e, stubs.has(e) ? 'é um reencaminhamento no lugar de uma página' : 'falta esta página');
for (const e of paginas.keys()) if (!esperadas.has(e)) falha(e, 'página que não está na lista');
for (const e of stubsEsperados) if (!stubs.has(e)) falha(e, 'falta o reencaminhamento (link de uma proposta antiga)');
for (const e of stubs.keys()) if (!stubsEsperados.has(e)) falha(e, 'reencaminhamento que não está na lista');

const semBase = (href) => (base && href.startsWith(base) ? href.slice(base.length) : href);
const existe = (href) => {
  let c = decodeURIComponent(href.split('#')[0].split('?')[0]);
  c = semBase(c);
  if (c === '') return true;
  if (!c.startsWith('/')) return true;
  const f = join(site, c);
  return existsSync(f) && (statSync(f).isFile() || existsSync(join(f, 'index.html')));
};
const ehPagina = (href) => paginas.has(semBase(href.split('#')[0]));
const semOrigem = (u) => u.replace(/^https?:\/\/[^/]+/, '');

// ——— cada página ———
const PALAVRAS_PT = /\b(peças?|encomendas?|pedido|loja|ver|não|preço|fotografias?|morada|portes|envios?|obrigad[oa])\b|ção\b|ções\b/i;
// O inglês das peças é o que o painel grava: traduzido ao gravar, corrigido pela Clarisa, ou a cópia do português
// quando a tradução falhou («por fazer» no painel). Pode ter português (a cópia, ou um nome próprio como «Corações») e
// vai assim para o site: esses textos não contam como português esquecido; o resto de cada pedaço conta.
// Os textos das categorias (os campos de PARES_CATEGORIA, nas duas línguas, das que não estão apagadas) são dela como os
// das peças: no painel, o inglês pode ser a cópia do português («por fazer»).
const TEXTOS_DAS_CATEGORIAS = todasAsCategorias.filter((c) => !R.categoriaApagada(c)).flatMap((c) => R.PARES_CATEGORIA.flat().map((k) => c[k]));
const TEXTOS_EN_DAS_CATEGORIAS = todasAsCategorias.filter((c) => !R.categoriaApagada(c)).flatMap((c) => R.PARES_CATEGORIA.map(([, en]) => c[en]));
const DAS_PECAS = [...new Set([...pecas.flatMap((p) => [p.nome_en, p.frase_en, p.medidas_en]), ...TEXTOS_EN_DAS_CATEGORIAS]
  .filter((x) => typeof x === 'string')
  .flatMap((x) => [x, esc(x)])
  .flatMap((x) => x.split('\n'))
  .map((x) => x.trim())
  .filter(Boolean))]
  .sort((a, b) => b.length - a.length);
const semOsDasPecas = (p) => DAS_PECAS.reduce((r, x) => (r.includes(x) ? r.split(x).join(' ') : r), p);
// Os textos das peças (as duas línguas) saem antes de conferir as frases, o «undefined» e a menção à IA nos textos do
// site: uma descrição como «Faço noutras cores, basta dizer.» é dela e não pára a publicação. Inteiros e linha a linha,
// como ficam na página (escapados ou não, com os espaços juntos); só os de 3 letras ou mais, para um texto curto não
// apagar o que o site escreve. O telefone e as frases proibidas conferem-se em tudo (as regras escondem a peça).
const colapsar = (x) => x.replace(/\s+/g, ' ').trim();
const protegidos = (textos) => [...new Set(textos
  .filter((x) => typeof x === 'string')
  .flatMap((x) => [x, esc(x)])
  .flatMap((x) => [x, ...x.split('\n')])
  .map(colapsar)
  .filter((x) => x.length >= 3))]
  .sort((a, b) => b.length - a.length);
const TEXTOS_DAS_PECAS = protegidos(pecas.flatMap((p) => R.CAMPOS_DE_TEXTO.map((k) => p[k])));
// os das peças e os das categorias (também dela): é o que as verificações dos textos do site deixam de fora
const TEXTOS_DELA = protegidos([...pecas.flatMap((p) => R.CAMPOS_DE_TEXTO.map((k) => p[k])), ...TEXTOS_DAS_CATEGORIAS]);
// o prazo de envio da Clarisa (8 dez 2026: «1 ou 2 dias»; nas encomendas personalizadas diz o prazo na resposta)
for (const c of ['/termos/', '/como-encomendar/']) {
  for (const [l, frase] of [['pt', '1 a 2 dias úteis'], ['en', '1 to 2 working days']]) {
    const e = traduzCaminho(c, l);
    if (!(paginas.get(e)?.h || '').includes(frase)) falha(e, `falta o prazo de envio («${frase}»)`);
  }
}
// os textos que a Clarisa reescreveu a 8 dez 2026 («1 a página.docx»): a capa, o Por encomenda e o Sobre
for (const [c, l, frases] of [
  ['/', 'pt', ['Peças com <span class="realce">alma</span>', 'Peixes, andorinhas, pratos, corações, espanta-espíritos', 'uma aldeia algarvia soalheira, cada peça é moldada à mão e pintada com cuidado e amor']],
  ['/', 'en', ['Pieces with <span class="realce">soul</span>', 'Fish, swallows, plates, hearts, wind chimes', 'a sunny village in the Algarve, every piece is shaped by hand and painted with care and love']],
  ['/por-encomenda/', 'pt', ['um cavalinho com o nome de um bebé', 'o céu da criatividade é o limite, desde que o processo seja divertido!']],
  ['/por-encomenda/', 'en', ['a little horse with a baby’s name', 'the sky’s the limit for creativity, as long as the process is fun!']],
  ['/sobre/', 'pt', ['Olá, sou Clarisa.', 'dois romances de José Luís Peixoto', 'para aprendermos uns com os outros.']],
  ['/sobre/', 'en', ['Hi, I’m Clarisa.', 'two novels by José Luís Peixoto', 'to learn from one another.']],
]) {
  const e = traduzCaminho(c, l);
  const html = paginas.get(e)?.h || '';
  const texto = html.replace(/<[^>]+>/g, ''); // a lista da capa tem «espanta-espíritos» num <span> que não o deixa partir
  for (const x of frases) if (!html.includes(x) && !texto.includes(x)) falha(e, `falta o texto da Clarisa («${x}»)`);
}
for (const l of ['pt', 'en']) { // o presépio que foi para França saiu dos exemplos e entraram as fotografias que ela mandou (8 dez)
  const e = traduzCaminho('/por-encomenda/', l);
  const h = paginas.get(e)?.h || '';
  if (/encomenda-presepio|voou para França|flew to France/.test(h)) falha(e, 'ainda mostra o presépio que foi para França');
  for (const f of ['encomenda-cavalinho', 'encomenda-azulejos', 'encomenda-coracoes', 'encomenda-90-anos']) if (!h.includes(f + '-')) falha(e, `falta o exemplo ${f}`);
}
// os Termos e a Privacidade tratam o cliente por «você» e ela fala por si (é ela sozinha): sem «tu» nem «nós»
for (const c of ['/termos/', '/privacidade/']) {
  const tuNos = (paginas.get(c)?.h || '').replace(/<pre>[\s\S]*?<\/pre>/g, '') // o formulário da lei fica como está
    .match(/Diz-nos|\bvê o resumo|enviamos|Guardamos|pedir-nos|diga-nos|nós reembolsamos|que nos (envia|deu)|Respondemos|nosso interesse/);
  if (tuNos) falha(c, `ainda trata o cliente por tu ou fala por «nós» («${tuNos[0]}»)`);
}
const semOs = (lista) => (s) => lista.reduce((r, x) => (r.includes(x) ? r.split(x).join(' ') : r), colapsar(s));
const semOsTextosDasPecas = semOs(TEXTOS_DAS_PECAS); // só as peças: o «Prendinhas» tem de ver os nomes das categorias
const semOsTextosDela = semOs(TEXTOS_DELA);
// as categorias: na loja, a pastilha de cada categoria que tem peças no site; na página de cada uma, as peças dessa
// categoria e só essas. A expectativa sai do content/ desta construção, pela regra do gerador (pecasDe), e não nomeia
// peças: a Clarisa esconde, apaga e muda as peças de categoria no painel, e a versão de 8 dez 2026, com nomes de peças,
// parava TODAS as publicações do site à primeira dessas mudanças (corrigido a 9 dez).
for (const l of ['pt', 'en']) {
  const loja = traduzCaminho('/loja/', l);
  const hLoja = paginas.get(loja)?.h || '';
  const campo = (c, k) => (l === 'en' && c[`${k}_en`] != null ? c[`${k}_en`] : c[k]); // o tx() do gerador
  for (const c of categorias) {
    if (!hLoja.includes(`<span class="tipo__nome">${esc(campo(c, 'curto'))}</span>`)) falha(loja, `falta a pastilha da categoria «${campo(c, 'curto')}»`);
    const e = traduzCaminho(`/loja/${c.id}/`, l);
    const h = paginas.get(e)?.h || '';
    const dela = new Set(pecasDe(c.id).map((p) => p.id));
    for (const p of pecas) {
      const tem = h.includes(traduzCaminho(`/pecas/${p.id}/`, l));
      if (dela.has(p.id) && !tem) falha(e, `falta a peça ${p.id}, que é desta categoria`);
      if (!dela.has(p.id) && tem) falha(e, `mostra a peça ${p.id}, que não é desta categoria`);
    }
  }
}
// o nome antigo da categoria «prendinhas» (até 8 dez 2026) não volta, fora dos textos que a Clarisa escreve nas peças
for (const [e, { h }] of paginas) {
  const antigo = e.startsWith('/en/') ? 'Little gifts' : 'Prendinhas';
  if (semOsTextosDasPecas(h).includes(`>${antigo}<`)) falha(e, `ainda mostra «${antigo}»`);
}
for (const [e, { f, h }] of paginas) {
  const { lingua, caminho } = esperadas.get(e) || { lingua: e.startsWith('/en/') ? 'en' : 'pt', caminho: null };
  if (!/<title>[^<]{5,}<\/title>/.test(h)) falha(f, 'sem <title>');
  if (!/<meta name="description" content="[^"]{20,}">/.test(h)) falha(f, 'sem descrição');
  // aberto ao Google (--final, desde 11 dez 2026): só o pedido, a encomenda, os legais e a 404 ficam com noindex; as
  // outras têm o canonical (o próprio endereço) e nenhuma meta robots
  const fora = !caminho || FORA_DO_GOOGLE.includes(caminho);
  if (!final || fora) {
    if (!h.includes('name="robots" content="noindex')) falha(f, final ? 'fica fora do Google: tem de ter noindex' : 'a pré-visualização tem de ser noindex');
  } else {
    if (/<meta name="robots"/.test(h)) falha(f, 'aberta ao Google: não pode ter meta robots');
    const canon = h.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
    const og = h.match(/<meta property="og:url" content="([^"]+)">/)?.[1];
    if (!canon || canon !== og) falha(f, `o canonical (${canon}) devia ser o endereço da página (${og})`);
  }
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) falha(f, `tem ${(h.match(/<h1[\s>]/g) || []).length} <h1>`);
  if (/undefined|NaN|\[object /.test(semOsTextosDela(h.replace(/<script[\s\S]*?<\/script>/g, '')))) falha(f, 'texto estragado (undefined/NaN/[object])');
  // a Clarisa deixou de querer vender a lojas (8 dez 2026: «já tenho muitas lojas, não quero mais, queria apostar mais
  // na venda direta»): nenhuma página fala em revenda (os textos das peças, que são dela, não contam)
  const revenda = semOsTextosDela(h.replace(/<script[\s\S]*?<\/script>/g, '')).match(/revenda|para lojas|a lojas|#lojas|wholesale|for shops|to shops/i);
  if (revenda) falha(f, `ainda fala em vender a lojas («${revenda[0]}»)`);
  if (/por confirmar: prazo de envio|to be confirmed: delivery time/.test(h)) falha(f, 'o prazo de envio ainda diz «por confirmar»');
  if (!h.includes(`<html lang="${HTML_LANG[lingua]}"`)) falha(f, `devia ter lang="${HTML_LANG[lingua]}"`);
  if (!h.includes(`data-base="${base}${PREFIXO[lingua]}"`)) falha(f, `data-base devia ser «${base}${PREFIXO[lingua]}» (o pedido lê o pecas.json daí)`);
  for (const [, href] of h.matchAll(/(?:href|src|poster|data-src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|tel:|data:|#)/.test(href)) continue;
    if (!existe(href)) falha(f, `ligação partida: ${href}`);
  }
  for (const [, lista] of h.matchAll(/(?:srcset|data-srcset)="([^"]+)"/g)) {
    for (const parte of lista.split(',')) { const u = parte.trim().split(/\s+/)[0]; if (u && !existe(u)) falha(f, `imagem em falta: ${u}`); }
  }
  for (const [, href] of h.matchAll(/href="mailto:([^"?]+)/g)) if (href !== 'limascrafts@gmail.com') falha(f, `email que não é o da marca: ${href}`);
  const og = h.match(/property="og:image" content="([^"]+)"/);
  if (!og) falha(f, 'sem og:image');
  else if (!existe(semOrigem(og[1]))) falha(f, `og:image em falta: ${og[1]}`);
  // as ligações dentro do site ficam na mesma língua (menos a escolha da língua, as alternativas e a linha inglesa da 404)
  const corpo = h.replace(/<link rel="alternate"[^>]*>/g, '').replace(/<a [^>]*data-lingua="[a-z]+"[^>]*>[\s\S]*?<\/a>/g, '').replace(/<p class="erro__outra"[\s\S]*?<\/p>/, '');
  for (const [, href] of corpo.matchAll(/<a [^>]*href="([^"]+)"/g)) {
    const c = semBase(href);
    if (!c.startsWith('/') || c.startsWith('/assets/')) continue;
    const ehEn = c === '/en/' || c.startsWith('/en/');
    if (ehEn !== (lingua === 'en')) falha(f, `ligação para a outra língua: ${href}`);
  }
  // a mesma página na outra língua: hreflang (com a própria) e o botão PT/EN
  if (caminho && caminho !== '/404.html') {
    for (const l of ['pt', 'en']) {
      const m = h.match(new RegExp(`<link rel="alternate" hreflang="${HREFLANG[l]}" href="([^"]+)">`));
      if (!m) { falha(f, `sem hreflang ${HREFLANG[l]}`); continue; }
      const alvo = semOrigem(m[1]);
      if (semBase(alvo) !== traduzCaminho(caminho, l)) falha(f, `hreflang ${HREFLANG[l]} aponta para ${alvo}`);
      if (!ehPagina(alvo)) falha(f, `hreflang ${HREFLANG[l]} para uma página que não existe: ${alvo}`);
    }
    const xd = h.match(/<link rel="alternate" hreflang="x-default" href="([^"]+)">/);
    if (!xd || semBase(semOrigem(xd[1])) !== caminho) falha(f, 'hreflang x-default devia ser a página em português');
  }
  if (/hreflang="en-GB"/.test(h)) falha(f, 'hreflang="en-GB" diz ao Google que a página é para o Reino Unido, e a loja não envia para lá');
  // a escolha da língua (o pedido do Renato a 7 dez 2026): no computador, um botão com a língua de agora que abre a
  // lista; no telemóvel, dentro do menu, que só abre com o botão (as pílulas debaixo da cápsula saíram). Nas duas, as
  // duas línguas, cada uma para a mesma página nessa língua e só a de agora marcada.
  if (/class="pilulas?"/.test(h)) falha(f, 'ainda tem as pílulas do menu debaixo da cápsula');
  const listaL = h.match(/<details class="lingua">\s*<summary class="lingua__botao">([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/);
  const menuM = h.match(/<details class="menu-movel">\s*<summary class="menu-movel__botao" aria-label="([^"]*)">[\s\S]*?<\/summary>([\s\S]*?)<\/details>/);
  const nomeL = lingua === 'en' ? 'Language' : 'Linguagem';
  if (!listaL) falha(f, 'sem a lista das línguas no cabeçalho (details.lingua com o botão)');
  else if (!listaL[1].includes(`>${lingua.toUpperCase()}<`) || !listaL[1].includes(nomeL)) falha(f, `o botão das línguas devia mostrar ${lingua.toUpperCase()} e dizer «${nomeL}» aos leitores de ecrã`);
  if (!h.includes(BORDAS)) falha(f, 'faltam ao cabeçalho as três peças que, com o menu do telemóvel aberto, escurecem as pontas do ecrã no Safari do iPhone');
  if (!menuM) falha(f, 'sem o menu do telemóvel (details.menu-movel com o botão)');
  else {
    if (menuM[1] !== 'Menu') falha(f, `o botão do menu devia chamar-se «Menu» (chama-se «${menuM[1]}»)`);
    const paginasM = [...menuM[2].matchAll(/<a class="menu-movel__ligacao" href="([^"]+)"/g)].map((m) => semBase(m[1]));
    const devia = ['/loja/', '/por-encomenda/', '/sobre/', '/contactos/'].map((c) => traduzCaminho(c, lingua));
    if (paginasM.join() !== devia.join()) falha(f, `o menu do telemóvel devia ter ${devia.join(', ')} (tem ${paginasM.join(', ') || 'nada'})`);
    if (!menuM[2].includes(`>${nomeL}<`)) falha(f, `o menu do telemóvel devia ter o título «${nomeL}» por cima das línguas`);
  }
  const escolhas = (bloco) => [...(bloco || '').matchAll(/<a ([^>]*data-lingua="(pt|en)"[^>]*)>/g)].map(([, a, l]) => ({
    l, href: (a.match(/href="([^"]+)"/) || [])[1] || '', hreflang: (a.match(/hreflang="([^"]+)"/) || [])[1], lang: (a.match(/ lang="([^"]+)"/) || [])[1], atual: /aria-current="true"/.test(a),
  }));
  for (const [onde, bloco] of [['a lista das línguas', listaL && listaL[2]], ['o menu do telemóvel', menuM && menuM[2]]]) {
    if (!bloco) continue;
    const ls = escolhas(bloco);
    if (ls.map((x) => x.l).join() !== 'pt,en') { falha(f, `${onde}: devia ter o português e o inglês (tem ${ls.map((x) => x.l).join() || 'nada'})`); continue; }
    for (const x of ls) {
      const alvo = caminho && caminho !== '/404.html' ? traduzCaminho(caminho, x.l) : traduzCaminho('/', x.l);
      if (semBase(x.href) !== alvo) falha(f, `${onde}: ${x.l.toUpperCase()} aponta para ${x.href} (devia ser ${alvo})`);
      if (x.hreflang !== HREFLANG[x.l] || x.lang !== HTML_LANG[x.l]) falha(f, `${onde}: ${x.l.toUpperCase()} devia ter hreflang e lang dessa língua`);
      if (x.atual !== (x.l === lingua)) falha(f, `${onde}: só a língua da página (${lingua.toUpperCase()}) fica marcada com aria-current="true"`);
    }
  }
  const texto = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const p of procurarFrasesProibidas(texto)) falha(f, `frase proibida: «${p.frase}»`);
  const doSite = semOsTextosDela(texto);
  for (const fr of ['mudar de ideias', 'sem dar justificação', 'sem indicar o motivo', 'basta dizer', 'Como desistir', 'sem complicações', 'para se arrepender',
    'change your mind', 'no questions asked', 'without giving a reason', 'how to cancel']) if (doSite.toLowerCase().includes(fr.toLowerCase())) falha(f, `frase que empurra a desistir: «${fr}»`);
  const semTelefone = TELEFONE ? texto.split(TELEFONE) : [texto];
  if (semTelefone.slice(1).some((depois) => !depois.trimStart().startsWith(CUSTO_DA_CHAMADA[lingua]))) falha(f, 'o telefone da loja sem o custo da chamada logo a seguir');
  if (TELEFONE && ['/contactos/', '/termos/', '/privacidade/'].includes(caminho) && semTelefone.length === 1) falha(f, 'falta o telefone da loja');
  if (R.RE_TELEFONE.test(semTelefone.join(' '))) falha(f, 'número de telefone escrito à vista que não é o da loja');
  for (const [, href] of h.matchAll(/href="tel:([^"]*)"/g)) if (!TEL_DA_LOJA || href !== TEL_DA_LOJA) falha(f, 'ligação de chamada que não é para o telefone da loja');
  if (!/href="https:\/\/www\.livroreclamacoes\.pt\//.test(h)) falha(f, 'sem a ligação ao Livro de Reclamações no rodapé');
  for (const e of conferirAssinatura(h)) falha(f, e);
  if (!/data-pedido-contador/.test(h)) falha(f, 'o cabeçalho não tem o contador do pedido');
  if (/(gerad[oa]s? (por|com) (IA|inteligência artificial)|AI[- ]generated)/i.test(doSite)) falha(f, 'menção a imagens de IA');
  if (final && /por-confirmar/.test(h)) falha(f, 'ainda tem «[por confirmar]» (não pode ir para o ar assim)');
  // português esquecido nas páginas inglesas (fora das legais, que nomeiam as leis e as entidades em português)
  if (lingua === 'en' && !/class="[^"]*pg-legal/.test(h)) {
    const visivel = corpo.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<head>[\s\S]*?<\/head>/g, ' ');
    const pedacos = [...visivel.matchAll(/(?:alt|aria-label|placeholder|title)="([^"]*)"/g)].map((m) => m[1])
      .concat(visivel.replace(/<[^>]+>/g, '\n').split('\n'));
    for (const p of pedacos.map((x) => x.trim()).filter(Boolean)) {
      if (/Livro de Reclamações/.test(p)) continue;
      const resto = semOsDasPecas(p);
      if (PALAVRAS_PT.test(resto) || /[ãõç]/.test(resto.replace(/Buçaco/g, ''))) falha(f, `português na página inglesa: «${p.slice(0, 80)}»`);
    }
  }
}

// ——— a capa do início: as fotografias dela passam por trás, no ecrã todo (o pedido da Clarisa a 6 dez 2026). A
// primeira já vem à vista e com prioridade; as outras vêm num <template>, que o site.js põe na página uma de cada vez.
// São fundo: sem texto alternativo e escondidas dos leitores de ecrã. ———
for (const l of ['pt', 'en']) {
  const pg = paginas.get(traduzCaminho('/', l));
  if (!pg) continue;
  const { f, h } = pg;
  const caixa = h.match(/<div class="capa__fotos" data-capa-fotos aria-hidden="true">([\s\S]*?)<\/div>/);
  if (!caixa) { falha(f, 'a capa não tem as fotografias de fundo (div.capa__fotos com data-capa-fotos e aria-hidden)'); continue; }
  const [vista, molde = ''] = caixa[1].split('<template data-capa-mais>');
  const imgs = (s) => [...s.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  const primeiras = imgs(vista);
  const outras = imgs(molde);
  if (primeiras.length !== 1) falha(f, `a capa devia mostrar 1 fotografia logo (tem ${primeiras.length})`);
  else if (!/class="capa__foto is-vista"/.test(primeiras[0]) || !/fetchpriority="high"/.test(primeiras[0]) || /loading="lazy"/.test(primeiras[0])) {
    falha(f, 'a 1.ª fotografia da capa tem de vir à vista (is-vista), com fetchpriority="high" e sem loading="lazy"');
  }
  // pelo menos 3 ao todo (a 1.ª e 2 a passar)
  if (outras.length < 2) falha(f, `a capa devia ter pelo menos 2 fotografias a passar no <template data-capa-mais> (tem ${outras.length})`);
  for (const i of outras) if (!/class="capa__foto"/.test(i) || /loading="lazy"/.test(i)) falha(f, 'as fotografias que passam na capa: class="capa__foto" e sem loading="lazy"');
  for (const i of [...primeiras, ...outras]) if (!/ alt=""/.test(i)) falha(f, 'as fotografias da capa são fundo: alt=""');
  // no computador a fotografia é o ecrã todo: além das larguras de sempre (até 1080 px), a capa leva a maior que o
  // original deixa (a «grande» do scripts/imagens.py)
  const maior = (i) => Math.max(0, ...[...((i.match(/srcset="([^"]*)"/) || [])[1] || '').matchAll(/ (\d+)w/g)].map((m) => Number(m[1])));
  for (const i of [...primeiras, ...outras]) {
    if (maior(i) <= 1080) falha(f, `uma fotografia da capa só vai até ${maior(i)} px: no ecrã todo do computador fica desfocada (${(i.match(/assets\/img\/([a-z0-9-]+?)-[0-9a-f]{10}-/) || [])[1]})`);
  }
  if (/class="parede"/.test(h)) falha(f, 'a parede de pratos saiu da capa');
}

// ——— a galeria do Sobre (o pedido da Clarisa a 8 dez 2026): as fotografias dela inteiras, cada uma com a proporção
// (--r) do original, um texto alternativo na língua da página, e preguiçosas (estão depois do texto) ———
for (const l of ['pt', 'en']) {
  const pg = paginas.get(traduzCaminho('/sobre/', l));
  if (!pg) continue;
  const { f, h } = pg;
  const lista = h.match(/<section class="seccao galeria" aria-labelledby="t-galeria">[\s\S]*?<ul class="galeria__fotos">([\s\S]*?)<\/ul>/);
  if (!lista) { falha(f, 'o Sobre não tem a galeria (section.galeria com ul.galeria__fotos)'); continue; }
  const itens = [...lista[1].matchAll(/<li style="--r: ([\d.]+)"><img\b([^>]*)><\/li>/g)];
  const lis = (lista[1].match(/<li\b/g) || []).length;
  if (itens.length < 6 || itens.length !== lis) falha(f, `a galeria tem ${lis} fotografias, ${itens.length} certas (<li style="--r: …"><img …></li>), e devia ter pelo menos 6`);
  for (const [, r, a] of itens) {
    const alt = (a.match(/ alt="([^"]*)"/) || [])[1] || '';
    const w = Number((a.match(/ width="(\d+)"/) || [])[1]); const hh = Number((a.match(/ height="(\d+)"/) || [])[1]);
    const src = (a.match(/ src="([^"]+)"/) || [])[1] || '';
    if (!alt.trim()) falha(f, `uma fotografia da galeria sem texto alternativo (${src})`);
    else if (l === 'en' && PALAVRAS_PT.test(alt)) falha(f, `um texto alternativo da galeria ficou em português: ${alt}`);
    if (!w || !hh || Math.abs(Number(r) - w / hh) > 0.001) falha(f, `a proporção da galeria (--r: ${r}) não é a da fotografia (${w}×${hh})`);
    if (!/ loading="lazy"/.test(a)) falha(f, `a galeria vem depois do texto: loading="lazy" (${src})`);
    if (!existe(src)) falha(f, `fotografia da galeria em falta: ${src}`);
  }
}

// ——— os reencaminhamentos das propostas antigas ———
for (const [e, { f, h }] of stubs) {
  const refresh = h.match(/<meta http-equiv="refresh" content="0; url=([^"]+)">/);
  const go = h.match(/<a id="go" href="([^"]+)">/);
  const canon = h.match(/<link rel="canonical" href="([^"]+)">/);
  if (!refresh || !go || !canon) { falha(f, 'reencaminhamento sem refresh, #go ou canonical'); continue; }
  if (refresh[1] !== go[1]) falha(f, `o refresh (${refresh[1]}) e o #go (${go[1]}) não são o mesmo endereço`);
  if (!h.includes("location.replace(document.getElementById('go').href + location.hash)")) falha(f, 'sem o location.replace que guarda o #');
  if (semBase(semOrigem(canon[1])) !== semBase(go[1])) falha(f, 'o canonical não é o destino');
  if (!ehPagina(go[1])) falha(f, `leva a ${go[1]}, que não é uma página do site`);
  const antigo = e.replace(/^\/propostas\/[bc]/, '');
  if (semBase(go[1]) !== antigo && paginas.has(antigo)) falha(f, `devia levar a ${antigo} (a mesma página)`);
  if (dasEscondidas.has(e) && semBase(go[1]) !== dasEscondidas.get(e)) falha(f, `peça escondida: devia levar a ${dasEscondidas.get(e)}`);
  if (!h.includes('<meta name="robots" content="noindex">')) falha(f, 'reencaminhamento sem noindex');
}

// ——— as peças do pedido, em cada língua: uma por peça, com fotografia e ligação que existem ———
for (const l of ['pt', 'en']) {
  const j = join(site, PREFIXO[l], 'pecas.json');
  if (!existsSync(j)) { falha(j, 'falta o pecas.json do pedido'); continue; }
  const lista = JSON.parse(readFileSync(j, 'utf8'));
  if (lista.length !== pecas.length) falha(j, `${lista.length} peças em vez de ${pecas.length}`);
  for (const p of lista) {
    const original = pecas.find((x) => x.id === p.id);
    if (!original) { falha(j, `${p.id}: peça que não está no catálogo`); continue; }
    if (semBase(p.url) !== traduzCaminho(`/pecas/${p.id}/`, l)) falha(j, `${p.id}: ligação ${p.url} não é a da ficha em ${l}`);
    if (!ehPagina(p.url)) falha(j, `${p.id}: ligação partida ${p.url}`);
    if (!existe(p.foto)) falha(j, `${p.id}: fotografia em falta ${p.foto}`);
    if (p.nome !== (l === 'en' ? original.nome_en : original.nome)) falha(j, `${p.id}: o nome não está em ${l}`);
    if (p.esgotada !== esgotada(original)) falha(j, `${p.id}: «esgotada» devia ser ${esgotada(original)}`);
    for (const o of p.opcoes?.valores || []) if (o.foto && !existe(o.foto)) falha(j, `${p.id}/${o.id}: fotografia em falta`);
    const peso = Number.isInteger(original.peso) && original.peso > 0 ? original.peso : null;
    if (!('peso' in p) || p.peso !== peso) falha(j, `${p.id}: o peso devia ser ${peso} (os portes contam com ele)`);
  }
}

// ——— numa página que ficou aberta, o site.js confere se as peças se venderam: cada cartão e cada ficha dizem que peça
// são e se está esgotada (data-id-peca e data-esgotada), igual ao catálogo; é o pecas.json que ele vai buscar ———
for (const [f, { h }] of paginas) {
  const marcados = [...h.matchAll(/<(a|form|div)\b[^>]*\bclass="([^"]*)"[^>]*>/g)]
    .filter((m) => /(^|\s)(cartao|compra|esgotada)(\s|$)/.test(m[2]));
  for (const m of marcados) {
    const id = m[0].match(/\bdata-id-peca="([^"]+)"/)?.[1];
    const est = m[0].match(/\bdata-esgotada="([01])"/)?.[1];
    if (!id || !est) { falha(f, `«${m[2]}» sem data-id-peca/data-esgotada: o site.js não a confere`); continue; }
    const original = pecas.find((x) => x.id === id);
    if (!original) falha(f, `data-id-peca="${id}": peça que não está no catálogo`);
    else if (est !== (esgotada(original) ? '1' : '0')) falha(f, `${id}: data-esgotada="${est}" não é o do catálogo`);
  }
}

// ——— os portes por peso: a conta do browser (assets/js/portes.js, gerada pelo build.mjs) dá o mesmo que a do gerador
// (src/lib/portes.mjs); só a página do pedido a carrega, antes do site.js, com a tabela (data-portes) e a escolha da
// zona na língua da página (no inglês vem marcada a UE) ———
{
  const js = join(site, 'assets', 'js', 'portes.js');
  const janela = {};
  try { vm.runInNewContext(readFileSync(js, 'utf8'), { window: janela }); } catch (e) { falha(js, `a conta dos portes não corre: ${e.message}`); }
  const C = janela.LimasPortes;
  if (!C) falha(js, 'não põe a conta em window.LimasPortes');
  else {
    for (const [n, v] of Object.entries(Portes)) if (typeof v === 'function' && typeof C[n] !== 'function') falha(js, `falta ${n}`);
    const t = { embalagem: 100, zonas: [{ id: 'pt', gratis_a_partir: 60, escaloes: [{ ate: 1000, preco: 4.5 }, { ate: 2000, preco: null }] }] };
    for (const itens of [[{ peso: 400, qtd: 2 }], [{ peso: 400, qtd: 3 }], [{ peso: 2000, qtd: 1 }], [{ peso: null, qtd: 1 }], [],
      [{ peso: 400, qtd: 2, preco: 30 }], [{ peso: 400, qtd: 1, preco: 59.99 }], [{ peso: null, qtd: 1, preco: 80 }]]) {
      for (const z of ['pt', 'ue']) {
        const a = JSON.stringify(C.calcularPortes(t, itens, z)), b = JSON.stringify(Portes.calcularPortes(t, itens, z));
        if (a !== b) falha(js, `a conta do browser dá ${a} e a do gerador ${b}`);
      }
    }
  }
  const desescapar = (s) => s.replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  // A contagem das visitas (o contador próprio, 14 dez 2026): no site a sério (--final) com o Worker das encomendas, o
  // <body> de todas as páginas leva data-contar com o /visita do Worker (o site.js manda-lhe o beacon); na
  // pré-visualização, nenhuma (não conta as visitas de ensaio). Nenhuma página carrega a contagem da Cloudflare.
  const contarEsperado = final && apiEsperada ? `${apiEsperada}/visita` : '';
  for (const [, { f, h }] of paginas) {
    if (/cloudflareinsights/i.test(h)) falha(f, 'tem a contagem da Cloudflare (cloudflareinsights): as visitas contam-se no Worker das encomendas');
    const n = (h.match(/\sdata-contar=/g) || []).length;
    const noBody = h.match(/<body\b[^>]*?\sdata-contar="([^"]*)"/);
    if (!contarEsperado) { if (n) falha(f, final ? 'sem o Worker das encomendas não se contam visitas (data-contar)' : 'a pré-visualização não pode contar visitas (data-contar)'); continue; }
    if (n !== 1 || !noBody || desescapar(noBody[1]) !== contarEsperado) falha(f, `o <body> tem de levar data-contar="${contarEsperado}", uma vez`);
  }
  const SCRIPTS = /<script src="[^"]*\/assets\/js\/portes\.js\?v=[^"]*" defer><\/script>\n<script src="[^"]*\/assets\/js\/site\.js\?v=[^"]*" defer><\/script>/;
  for (const [e, { f, h }] of paginas) {
    const doPedido = esperadas.get(e)?.caminho === '/pedido/';
    if (!doPedido) { if (h.includes('/assets/js/portes.js')) falha(f, 'só a página do pedido carrega a conta dos portes'); continue; }
    const lingua = esperadas.get(e).lingua;
    if (!SCRIPTS.test(h)) falha(f, 'a conta dos portes tem de vir antes do site.js');
    const m = h.match(/data-portes="([^"]+)"/);
    let tabela = null;
    try { tabela = m && JSON.parse(desescapar(m[1])); } catch { /* falha já a seguir */ }
    if (!tabela) { falha(f, 'o formulário do pedido não traz a tabela dos portes (data-portes)'); continue; }
    if (tabela.embalagem !== PORTES.embalagem) falha(f, 'a embalagem do data-portes não é a de content/portes.json');
    const zonasDe = (zs) => JSON.stringify(zs.map((z) => [z.id, z.escaloes, z.gratis_a_partir ?? null]));
    if (zonasDe(tabela.zonas) !== zonasDe(PORTES.zonas)) falha(f, 'as zonas, os escalões e os portes grátis do data-portes não são os de content/portes.json');
    for (const z of tabela.zonas) {
      const o = PORTES.zonas.find((x) => x.id === z.id) || {};
      const [nome, para] = lingua === 'en' ? [o.nome_en, o.para_en] : [o.nome, o.para];
      if (z.nome !== nome || z.para !== para) falha(f, `a zona «${z.id}» não está em ${lingua}`);
    }
    const radios = [...h.matchAll(/<input type="radio" name="zona" value="([^"]+)"( checked)?>/g)];
    if (radios.map((r) => r[1]).join() !== PORTES.zonas.map((z) => z.id).join()) falha(f, 'a escolha da zona não tem as zonas de content/portes.json');
    const marcadas = radios.filter((r) => r[2]).map((r) => r[1]);
    const devia = lingua === 'en' ? 'ue' : 'pt';
    if (marcadas.join() !== devia) falha(f, `devia vir marcada só a zona «${devia}» (está: ${marcadas.join() || 'nenhuma'})`);
    if (!/<fieldset\b[^>]*\bdata-pedido-zonas\b/.test(h)) falha(f, 'sem o fieldset da zona (o site.js esconde-o quando se levanta no atelier)');
  }
}
// ——— o pedido que paga no site (só com o Worker das encomendas): o formulário com os campos do pagamento e o botão da
// lei (BOTAO_ENCOMENDA, na língua da página), e a página da encomenda (/encomenda/ e /en/order-status/), que não entra no
// menu. Sem o Worker, o pedido é o de sempre (email e Instagram) e não há página da encomenda. ———
{
  const BOTAO = { pt: BOTAO_ENCOMENDA, en: 'Order and pay' };
  const CAMPOS = ['email', 'telefone', 'morada', 'cp', 'localidade', 'pais', 'nif', 'termos'];
  for (const l of ['pt', 'en']) {
    const e = traduzCaminho('/pedido/', l);
    const h = paginas.get(e)?.h || '';
    const temForm = /<form class="pedido__envio" data-pedido-form data-pagamento\b/.test(h);
    const campos = CAMPOS.filter((c) => new RegExp(`<(input|select)\\b[^>]*\\bname="${c}"`).test(h));
    const botao = h.match(/<button [^>]*data-pagar>[\s\S]*?<span>([^<]*)<\/span>/);
    if (!apiEsperada) {
      if (temForm || campos.length || botao || /name="pagamento"|data-so=/.test(h)) falha(e, 'sem o Worker das encomendas o pedido devia ser o de sempre (email e Instagram)');
      if (!/<input name="local"/.test(h)) falha(e, 'sem o Worker, o formulário devia ter a «Localidade e país»');
      continue;
    }
    if (!temForm) falha(e, 'com o Worker, o formulário do pedido devia ter o data-pagamento');
    if (campos.join() !== CAMPOS.join()) falha(e, `faltam campos do pagamento (tem: ${campos.join()})`);
    if (!botao) falha(e, 'sem o botão de pagar (data-pagar)');
    else if (botao[1] !== BOTAO[l]) falha(e, `o botão de pagar devia dizer «${BOTAO[l]}» (diz «${botao[1]}»)`);
    const meios = [...h.matchAll(/<input type="radio" name="pagamento" value="([^"]+)"/g)].map((m) => m[1]).join();
    if (meios !== 'cartao,mbway,multibanco') falha(e, `os meios de pagamento são ${meios}`);
    const paises = [...h.matchAll(/<option value="([A-Z]{2})">/g)].map((m) => m[1]);
    if (paises.length !== PAISES_UE.length || paises.includes('PT')) falha(e, 'a lista de países devia ser a da UE, sem Portugal');
    if (!/<button [^>]*data-enviar="email"/.test(h) || !/<button [^>]*data-enviar="instagram"/.test(h)) falha(e, 'os botões do email e do Instagram ficam (para quando o pedido não se paga no site)');
  }
  for (const l of ['pt', 'en']) {
    const e = traduzCaminho('/encomenda/', l);
    if (!apiEsperada) { if (paginas.has(e) || stubs.has(e)) falha(e, 'sem o Worker não há página da encomenda'); continue; }
    const h = paginas.get(e)?.h || '';
    if (!/<section class="estado-encomenda" data-encomenda\b/.test(h)) falha(e, 'sem a secção da encomenda (data-encomenda)');
    if (l === 'en' && e !== '/en/order-status/') falha(e, 'o endereço inglês devia ser /en/order-status/');
    // fora do menu (o menu tem 4 páginas) e fora do Google
    const menu = (h.match(/<nav class="capsula__menu"[\s\S]*?<\/nav>/) || [''])[0];
    if (/href="[^"]*\/(encomenda|order-status)\/"/.test(menu)) falha(e, 'a página da encomenda não entra no menu');
  }
}
// ——— 27 dez 2026: cada ficha à venda diz os 14 dias, quem faz a peça (com a morada e o email) e, nas que levam chama ou
// incenso, o aviso; e as páginas legais só o que acontece (sem «10 anos» de encomendas guardadas, com todos os que recebem os
// dados, e o inglês igual ao português). Na ficha, lê-se só o que o código escreve (compra__letra e compra__linhas): o que a
// Clarisa grave no painel não pára aqui a publicação. ———
{
  const limpo = (h) => h.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const le = (c, l) => { const e = traduzCaminho(c, l); return [e, limpo(paginas.get(e)?.h || '')]; };
  const T = {
    pt: { dias: 'Tem 14 dias para desistir da compra.', quem: 'Peça feita por:', aviso: /Atenção: .*nunca sem ninguém a ver\./, diferente: /pode ter pequenas diferenças da fotografia/ },
    en: { dias: 'You have 14 days to withdraw from the purchase.', quem: 'Made by:', aviso: /Warning: .*never unattended\./, diferente: /may differ slightly from the photo/ },
  };
  const { avisosDaPeca } = await import('../src/conteudo.mjs');
  const quemFaz = limpo([MARCA.nome, MARCA.empresa.morada, MARCA.email].map((v) => esc(String(v ?? '').trim())).join(' · ')).trim();
  for (const p of pecas) for (const l of ['pt', 'en']) {
    if (esgotada(p)) continue;
    const e = traduzCaminho(`/pecas/${p.id}/`, l), h = paginas.get(e)?.h || '';
    const letra = limpo(h.match(/<div class="compra__letra">([\s\S]*?)<\/div>/)?.[1] || ''), linhas = limpo(h.match(/<ul class="compra__linhas">([\s\S]*?)<\/ul>/)?.[1] || '');
    if (!letra.includes(T[l].dias)) falha(e, 'a ficha não diz os 14 dias para desistir');
    if (!letra.includes(`${T[l].quem} ${quemFaz}`)) falha(e, 'a ficha não diz quem faz a peça, com a morada e o email');
    if (T[l].diferente.test(linhas) !== !p.unica) falha(e, 'só uma peça que se volta a fazer pode ser diferente da fotografia');
    if (avisosDaPeca(p).some((a) => a !== 'decoracao-infantil') && !T[l].aviso.test(letra)) falha(e, 'leva chama ou incenso, e a ficha não traz o aviso');
  }
  const [et, termos] = le('/termos/', 'pt'); const [eti, terms] = le('/termos/', 'en');
  const [ep, priv] = le('/privacidade/', 'pt'); const [epi, privacy] = le('/privacidade/', 'en');
  for (const [e, x] of [[et, termos], [eti, terms]]) if (/durante 10 anos|for 10 years|incluem IVA|include VAT/.test(x)) falha(e, 'ainda diz o que o site não cumpre («10 anos») ou o que pode não ser verdade («IVA»)');
  if (!/O contrato é feito em português ou inglês\./.test(termos)) falha(et, 'a língua do contrato não é a mesma da versão inglesa');
  if (/Portuguese version prevails/.test(terms + privacy) || !/more favourable to you applies/.test(terms)) falha(eti, 'entre as duas línguas, vale a mais favorável ao cliente');
  if (!/a size or a model/.test(terms)) falha(eti, 'falta o tamanho no que não é personalização');
  for (const f of ['Autoridade Tributária', 'manutenção do site e dos painéis', 'as faturas, 10 anos']) if (!priv.includes(f)) falha(ep, `falta «${f}»`);
  for (const f of ['Autoridade Tributária', 'maintenance of the site and the back office', 'invoices, for 10 years']) if (!privacy.includes(f)) falha(epi, `falta «${f}»`);
  for (const l of ['en']) { const [e, x] = le('/', l); if (/abre numa nova janela/.test(x)) falha(e, 'o rodapé inglês ainda tem português'); }
}
// ——— os textos da compra no site (Tarefa 15): com o Worker das encomendas, os Termos, a Privacidade, o rodapé, a descrição
// da loja e o «Como encomendar» dizem que se compra e paga no site; sem ele, são os de sempre (o canal «email»). ———
{
  const prova = (nome, corre) => { const antes = erros.length; corre(); for (let i = antes; i < erros.length; i++) erros[i] = `[${nome}] ${erros[i]}`; };
  const textoDe = (h) => colapsar(h.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  const secao = (h, titulo) => { const m = h.match(new RegExp(`<h2[^>]*>\\s*(?:\\d+\\. )?${titulo}\\s*</h2>([\\s\\S]*?)(?=<h2|</article|</main|$)`)); return m ? m[1] : ''; };
  const quer = (e, h, frases) => { const x = textoDe(h); for (const f of frases) if (!x.includes(f)) falha(e, `falta «${f}»`); };
  const nao = (e, h, frases) => { const x = textoDe(h); for (const f of frases) if (x.includes(f)) falha(e, `não devia ter «${f}»`); };
  const MEIOS = { pt: 'cartão (com Apple Pay e Google Pay), MB WAY ou Multibanco', en: 'card (with Apple Pay and Google Pay), MB WAY or Multibanco' };
  const R49 = { pt: 'Quando um pedido não se pode pagar no site (por exemplo, uma peça ainda sem peso) ou é uma encomenda personalizada, segue por email ou pelo Instagram: respondo com o total, os portes e a forma de pagamento, e a encomenda só fica feita quando a confirmar.',
    en: 'When an order can’t be paid on the site (for example, a piece that has no weight yet) or is a personalised order, it goes by email or Instagram: I reply with the total, the shipping and how to pay, and the order is only made once I confirm it.' };
  const CTT = { pt: 'Para as entregas, o nome e a morada seguem para a transportadora ou para os CTT — Correios de Portugal.', en: 'For deliveries, your name and address go to the carrier or to CTT — Correios de Portugal.' };
  const html = (c, l) => [traduzCaminho(c, l), paginas.get(traduzCaminho(c, l))?.h || ''];
  if (apiEsperada) {
    prova('/termos/: «Encomendar e pagar», os três meios, a Stripe, o contrato feito quando o pagamento é confirmado, os 14 dias da livre resolução, e a exclusão do personalizado em «Por encomenda»', () => {
      const [e, h] = html('/termos/', 'pt');
      quer(e, h, ['Escolha as peças e junte-as ao pedido.', `A encomenda fica feita quando carrega em «Encomendar e pagar» e o pagamento é confirmado. Pode pagar por ${MEIOS.pt}.`, 'Stripe', R49.pt,
        'o prazo de desistência', 'o contrato fica feito quando o pagamento é confirmado', 'a confirmação chega-lhe por email', 'Tem 14 dias para desistir',
        'As peças da loja não são personalizadas, por isso tem os 14 dias.', 'Não há livre resolução nos artigos feitos segundo as suas especificações']);
      if (!/<a href="[^"]*\/por-encomenda\/">Por encomenda<\/a>/.test(secao(h, 'Devoluções: direito de livre resolução'))) falha(e, 'a livre resolução devia ligar a «Por encomenda»');
      if (!textoDe(secao(h, 'Preços e pagamento')).includes(`Formas de pagamento: ${MEIOS.pt}.`)) falha(e, 'o «Preços e pagamento» devia dizer os três meios');
      if (!textoDe(secao(h, 'Preços e pagamento')).includes('No site, o total, com os portes, aparece no pedido antes de pagar')) falha(e, 'o «Preços e pagamento» devia dizer que, no site, o total se vê antes de pagar');
      if (textoDe(secao(h, 'Preços e pagamento')).includes(R49.pt)) falha(e, 'a frase dos pedidos por mensagem é do §2, não do §3');
      nao(e, h, ['carrinho', 'Escolhe os artigos', 'Diga-me por email os artigos', 'resumo que lhe envio', 'em anexo', 'pedir-nos', 'Guardamos', 'condições de desistência', 'têm os 14 dias']);
    });
    prova('/privacidade/: a Stripe nos destinatários, e os dados da encomenda (morada, email, telefone)', () => {
      const [e, h] = html('/privacidade/', 'pt');
      quer(e, h, ['Stripe Payments Europe, Ltd. (Irlanda) e Stripe, LLC (EUA)', 'pagamentos online', 'Cloudflare, Inc.', 'guardar as encomendas feitas no site e enviar os emails delas',
        'nome, email, telefone, morada de entrega e NIF (se o der), guardados para a encomenda', 'Mensagens e pedidos']);
      nao(e, h, ['telemóvel']);
      nao(e, h, ['não me chega nada até o enviar']);
      quer(e, h, [CTT.pt]);
    });
    prova('/en/terms/ e /en/privacy/: o mesmo em inglês', () => {
      const [e, h] = html('/termos/', 'en');
      quer(e, h, ['Choose the pieces and add them to your order.', 'when you click “Order and pay”', `You can pay by ${MEIOS.en}.`, 'Stripe',
        `The order is placed when you click “Order and pay” and the payment is confirmed. You can pay by ${MEIOS.en}.`, R49.en,
        'you receive the order confirmation by email, with the summary, the withdrawal period and a link', 'the contract is concluded when the payment is confirmed', 'the confirmation reaches you by email', 'You have 14 days to withdraw',
        'The pieces in the shop aren’t personalised, so the 14 days apply to them.', 'made from your own ideas', 'There is no right of withdrawal for items made to your specifications']);
      if (!/<a href="[^"]*\/en\/custom-orders\/">Custom orders<\/a>/.test(secao(h, 'Returns: right of withdrawal'))) falha(e, 'o direito de livre resolução devia ligar a «Custom orders»');
      if (!textoDe(secao(h, 'Prices and payment')).includes(`Payment methods: ${MEIOS.en}.`)) falha(e, 'o «Prices and payment» devia dizer os três meios');
      if (!textoDe(secao(h, 'Prices and payment')).includes('On the site, the total, with the delivery costs, appears in your order before you pay')) falha(e, 'o «Prices and payment» devia dizer que, no site, o total se vê antes de pagar');
      if (textoDe(secao(h, 'Prices and payment')).includes(R49.en)) falha(e, 'a frase dos pedidos por mensagem é do §2, não do §3');
      if (/\b(basket|cart)\b/i.test(textoDe(h))) falha(e, 'não devia falar de cesto nem carrinho');
      nao(e, h, ['Tell me by email the items', 'summary I send you', 'attached', 'withdrawal conditions', 'they have the 14 days', 'made to your own ideas']);
      const [ep, hp] = html('/privacidade/', 'en');
      quer(ep, hp, ['Stripe Payments Europe, Ltd. (Ireland) and Stripe, LLC (USA)', 'online payments', 'Cloudflare, Inc.', 'storing the orders made on the site and sending their emails',
        'name, email, phone number, delivery address and tax number (NIF, if you give it), kept for the order', 'Messages and orders']);
      nao(ep, hp, ['nothing reaches me until you send it']);
      quer(ep, hp, [CTT.en]);
    });
    prova('R44: com api, o rodapé, a descrição da loja e o «Como encomendar» dizem que se paga no site', () => {
      for (const l of ['pt', 'en']) {
        const rod = l === 'pt' ? 'Pagamento no site: cartão, MB WAY ou Multibanco' : 'Payment on the site: card, MB WAY or Multibanco';
        const velho = l === 'pt' ? 'Pedidos por email ou Instagram' : 'Orders by email or Instagram';
        const desc = l === 'pt' ? 'Encomende e pague no site.' : 'Order and pay on the site.';
        const frase = l === 'pt' ? 'Escolha as peças, junte-as ao pedido e pague no site. Depois embalo com cuidado e envio.'
          : 'Choose the pieces, add them to your order and pay on the site. Then I pack it carefully and send it.';
        const passos = l === 'pt'
          ? [['Escolha as peças', 'Junte ao pedido as peças que quer. As peças únicas só existem uma vez.'], ['Pague no site', 'Com cartão, MB WAY ou Multibanco. Mando-lhe logo um email com o resumo.'],
            ['Embalo e envio', 'Embalo com cuidado e envio. Se escolher levantar no atelier, combino consigo o dia.']]
          : [['Choose the pieces', 'Add the pieces you want to your order. One-of-a-kind pieces exist only once.'], ['Pay on the site', 'By card, MB WAY or Multibanco. I’ll email you a summary straight away.'],
            ['I pack and ship', 'I pack it carefully and send it. If you choose to collect it at the studio, I’ll arrange the day with you.']];
        const [eh, hh] = html('/', l);
        const rodape = (hh.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];
        if (!rodape.includes(`<span>${rod}</span>`)) falha(eh, `o rodapé devia ter «${rod}»`);
        if (rodape.includes(velho)) falha(eh, `o rodapé ainda diz «${velho}»`);
        if (!new RegExp(`<li>[^\\n]*M5\\.5 8\\.5h13[^\\n]*<span>${rod.replace(/[()]/g, '\\$&')}</span></li>`).test(rodape)) falha(eh, 'o rodapé devia ter o ícone do saco');
        const [el, hl] = html('/loja/', l);
        const d = (hl.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
        if (!d.endsWith(desc)) falha(el, `a descrição devia acabar em «${desc}» (acaba: «${d.slice(-50)}»)`);
        if (d.includes('email')) falha(el, 'a descrição ainda fala do email');
        const [ec, hc] = html('/como-encomendar/', l);
        const lista = hc.match(/<ol class="passos">[\s\S]*?<\/ol>/)?.[0] || '';
        const feitos = [...lista.matchAll(/<strong>([^<]*)<\/strong><p>([^<]*)<\/p>/g)].map((m) => [m[1], m[2]]);
        if (JSON.stringify(feitos) !== JSON.stringify(passos)) falha(ec, `os passos não são os de R44: ${JSON.stringify(feitos)}`);
        if (!hc.includes(esc(frase))) falha(ec, `falta a frase «${frase}»`);
        nao(ec, hc, ['por email ou pelo Instagram', 'by email or on Instagram']);
        const linhaPag = `<dt>${l === 'pt' ? 'Pagamento' : 'Payment'}</dt><dd>${MEIOS[l][0].toUpperCase()}${MEIOS[l].slice(1)}</dd>`;
        if (!hc.includes(linhaPag)) falha(ec, `a linha do pagamento devia ser ${linhaPag}`);
      }
    });
  } else {
    prova('sem api: os termos de hoje, pelo canal email', () => {
      const [e, h] = html('/termos/', 'pt');
      quer(e, h, ['Diga-me por email os artigos que quer', 'confirma, por email, o resumo que lhe envio', 'O total, com os portes, vem no resumo que lhe envio antes de confirmar', 'Tem 14 dias para desistir']);
      nao(e, h, ['Encomendar e pagar', 'Stripe', 'Cloudflare', 'As peças da loja não são personalizadas', 'o pagamento é confirmado']);
      const [en, hn] = html('/termos/', 'en');
      quer(en, hn, ['Tell me by email the items you want', 'The order is placed when you confirm, by email, the summary I send you', 'You have 14 days to withdraw']);
      nao(en, hn, ['Order and pay', 'Stripe', 'Cloudflare', 'when the payment is confirmed', 'aren’t personalised']);
      const [ep, hp] = html('/privacidade/', 'pt');
      nao(ep, hp, ['Stripe', 'Cloudflare', 'nome, email, telefone']);
      quer(ep, hp, ['nome, morada de entrega, contacto e NIF (se o der)', 'não me chega nada até o enviar']);
      const [eq, hq] = html('/privacidade/', 'en');
      nao(eq, hq, ['Stripe', 'Cloudflare']);
      for (const l of ['pt', 'en']) {
        const [eh, hh] = html('/', l);
        const rodape = (hh.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];
        if (!rodape.includes(l === 'pt' ? 'Pedidos por email ou Instagram' : 'Orders by email or Instagram')) falha(eh, 'sem api o rodapé devia dizer «email ou Instagram»');
        if (/Pagamento no site|Payment on the site/.test(rodape)) falha(eh, 'sem api o rodapé não devia falar do pagamento no site');
        const [el, hl] = html('/loja/', l);
        if (!/(Pedidos por email ou Instagram|Orders by email or Instagram)\.">/.test(hl)) falha(el, 'sem api a descrição devia acabar em «email ou Instagram»');
        const [ec, hc] = html('/como-encomendar/', l);
        if (!/by email or on Instagram|por email ou pelo Instagram/.test(hc)) falha(ec, 'sem api o «Como encomendar» devia falar do email e do Instagram');
        if (/Pague no site|Pay on the site/.test(hc)) falha(ec, 'sem api o «Como encomendar» não devia ter «Pague no site»');
      }
    });
  }
  prova('/privacidade/ (as duas construções): a voz dela nos direitos e a transportadora', () => {
    const [e, h] = html('/privacidade/', 'pt');
    nao(e, h, ['temos', 'apaguemos', 'deixemos']);
    quer(e, h, ['saber que dados seus tenho', 'pedir que apague os dados', 'pedir que deixe de os usar', CTT.pt]);
    const [ee, he] = html('/privacidade/', 'en');
    quer(ee, he, [CTT.en]);
    nao(ee, he, [' we ', ' our ', ' us ']);
  });
}
// os ficheiros que o CSS chama (url(…)) existem
for (const pasta of ['assets/css', 'assets/fontes']) {
  for (const n of readdirSync(join(site, pasta)).filter((x) => x.endsWith('.css'))) {
    const css = readFileSync(join(site, pasta, n), 'utf8');
    for (const [, u] of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      if (/^(data:|https?:|#)/.test(u)) continue;
      if (!existsSync(join(site, pasta, u.split(/[?#]/)[0]))) falha(`/${pasta}/${n}`, `o CSS chama um ficheiro que não existe: ${u}`);
    }
  }
}
// com o menu do telemóvel aberto, a faixa da hora e a zona por trás da barra do Safari do iPhone escurecem com a página: ele não
// lê o véu (ficavam brancas, até 30 dez 2026), lê a cor de peças que não se veem. Só existem com o menu aberto, e a cor delas é a
// do véu, com a mesma força, por cima do que está ali atrás: a página, o rodapé ou a faixa do fim.
{
  const css = readFileSync(join(site, 'assets/css/site.css'), 'utf8');
  const folha = (m) => falha('/assets/css/site.css', m);
  const regra = (nome) => css.match(new RegExp(`\\n  \\.${nome} \\{([^}]*)\\}`))?.[1] ?? '';
  const veu = css.match(/\.menu-movel\[open\]::before \{[^}]*background: rgba\((\d+), (\d+), (\d+), (0?\.\d+)\)/);
  const cor = regra('topo__borda').match(/background-color: color-mix\(in srgb, rgb\((\d+) (\d+) (\d+)\) (\d+)%, var\(--atras\)\)/);
  if (!veu) folha('não encontro o véu do menu do telemóvel');
  else if (!cor) folha('as peças das pontas do ecrã não têm a cor do véu por cima do que está atrás');
  else if (veu.slice(1, 4).join() !== cor.slice(1, 4).join() || Math.round(veu[4] * 100) !== +cor[4]) folha(`o véu do menu é ${veu.slice(1, 5).join(', ')} e as peças das pontas ${cor.slice(1, 5).join(', ')}%: têm de ser iguais`);
  if (!/display: none/.test(regra('topo__borda')) || !css.includes('\n  .topo:has(.menu-movel[open]) .topo__borda { display: block; }')) folha('as peças das pontas do ecrã só podem existir com o menu aberto');
  if (!/background-clip: text/.test(regra('topo__borda')) || !/pointer-events: none/.test(regra('topo__borda'))) folha('as peças das pontas do ecrã não se podem ver nem tocar');
  if (!/z-index: 2/.test(regra('topo__borda--cima'))) folha('a peça de cima tem de ficar por cima do painel do menu, senão ao abrir a hora fica branca por um instante');
  if (!/background-color: var\(--atras\); transition: display \S+ allow-discrete/.test(regra('topo__borda--saida'))) folha('a peça da saída tem de ficar um instante depois de o menu fechar, da cor da página, senão a hora fica com um resto de cinzento');
  // o que está ali atrás, lido de onde ele tem a cor: o fundo do rodapé e, na faixa do fim, a letra dela a tantos % por cima dele
  const rodape = css.match(/\n\.rodape \{[^}]*background: (var\(--[a-z-]+\));/)?.[1];
  const letra = css.match(/\n\.assinatura-rd \{[^}]*color: (var\(--[a-z-]+\));/)?.[1];
  const forca = readFileSync(join(site, 'assets/css/comum.css'), 'utf8').match(/\n\.assinatura-rd \{[^}]*color-mix\(in srgb, currentColor (\d+%), transparent\)/)?.[1];
  if (!rodape || !letra || !forca) folha('não encontro a cor do rodapé e a da faixa do fim');
  for (const [onde, atras] of [
    ['.topo--no-rodape .topo__borda, .assinatura-rd-rodape .topo__borda--baixo', rodape],
    ['.assinatura-rd-vista .topo__borda--baixo', `color-mix(in srgb, ${letra} ${forca}, ${rodape})`],
  ]) if (!css.includes(`\n  ${onde} { --atras: ${atras}; }`)) folha(`${onde} devia ter por trás ${atras}`);
  if (!readFileSync(join(site, 'assets/js/site.js'), 'utf8').includes("classList.toggle('topo--no-rodape'")) falha('/assets/js/site.js', 'ao abrir o menu do telemóvel, falta dizer se é o rodapé que está por trás da hora');
}
// a fotografia da Clarisa é uma só: a mesma no «Olá, sou Clarisa» do início e no Sobre, nas duas línguas. A 14 e a 26 dez 2026
// ela viu «a foto antiga» e não era a cache: a nova só tinha entrado no Sobre, e o início ficou com a de antes.
const fotosDela = new Map();
for (const l of ['pt', 'en']) {
  for (const [caminho, classe] of [['/', 'ola__foto'], ['/sobre/', 'sobre__foto']]) {
    const onde = traduzCaminho(caminho, l);
    const h = [...paginas].find(([e]) => semBase(e) === onde)?.[1].h ?? '';
    const src = h.match(new RegExp(`<figure class="${classe}">\\s*<img\\b[^>]*?\\ssrc="([^"]+)"`))?.[1];
    if (src) fotosDela.set(src, [...(fotosDela.get(src) ?? []), onde]);
    else falha(onde, 'falta a fotografia da Clarisa');
  }
}
if (fotosDela.size > 1) falha('/', `a Clarisa aparece com fotografias diferentes: ${[...fotosDela].map(([src, onde]) => `${src} em ${onde.join(' e ')}`).join('; ')}`);
// a fotografia redonda de cada categoria (as pastilhas do início e da loja) é a «foto» do content/categorias.json: a
// mesma que o painel mostra (as que a Clarisa escolheu a 9 dez 2026). Uma categoria sem fotografia que exista leva o
// círculo vazio (o painel avisa); aqui só se confere o que se mostra.
let pastilhas = 0;
for (const [, { f, h }] of paginas) {
  for (const [, href, src] of h.matchAll(/<a class="tipo" href="([^"]+)"[^>]*><span class="tipo__foto">(?:<span class="circulo">)?<img\b[^>]*?\ssrc="([^"]+)"/g)) {
    const c = categorias.find((x) => ['pt', 'en'].some((l) => semBase(href) === traduzCaminho(`/loja/${x.id}/`, l)));
    if (!c) continue;
    pastilhas++;
    if (!src.includes(`/assets/img/${c.foto}-`)) falha(f, `a pastilha «${c.id}» mostra ${src} (devia ser a ${c.foto} do content/categorias.json)`);
  }
}
if (!pastilhas) falha('/', 'nenhuma pastilha de categoria com fotografia');
// o círculo de cada categoria à vista (início .cat__foto, loja .tipo__foto): com fotografia que exista leva o <img>;
// sem ela, o .circulo vai vazio
let circulos = 0;
for (const [, { f, h }] of paginas) {
  for (const [, href, dentro] of h.matchAll(/<a class="(?:cat|tipo)" href="([^"]+)"[^>]*><span class="(?:cat|tipo)__foto"><span class="circulo">([\s\S]*?)<\/span>/g)) {
    const c = categorias.find((x) => ['pt', 'en'].some((l) => semBase(href) === traduzCaminho(`/loja/${x.id}/`, l)));
    if (!c) continue;
    circulos++;
    const temImg = /<img\b/.test(dentro);
    const existe = Boolean(c.foto && IMAGENS[c.foto]);
    if (existe && !temImg) falha(f, `o círculo de «${c.id}» está vazio, mas a fotografia ${c.foto} existe`);
    if (!existe && temImg) falha(f, `o círculo de «${c.id}» tem imagem, mas a fotografia ${c.foto || 'nenhuma'} não existe`);
  }
}
if (!circulos) falha('/', 'nenhum círculo de categoria (.circulo) encontrado');
// as fotografias das peças do site existem todas
for (const p of pecas) for (const f of [...p.fotos, ...(p.opcoes?.valores || []).map((o) => o.foto)]) if (f && !IMAGENS[f]) falha(`content/pecas/${p.id}.json`, `fotografia desconhecida ${f}`);

// ——— o /loja.json (para o Worker das encomendas), o data-api e o logótipo dos emails ———
{
  const fLoja = join(site, 'loja.json');
  if (!existsSync(fLoja)) falha('/loja.json', 'falta o loja.json');
  else {
    const loja = JSON.parse(readFileSync(fLoja, 'utf8'));
    if (loja.versao !== 1) falha('/loja.json', `a versão devia ser 1 e é ${loja.versao}`);
    if (!/^\d{9}$/.test(String(loja.empresa?.nif ?? ''))) falha('/loja.json', 'o NIF da empresa devia ter 9 algarismos');
    if (loja.empresa?.email !== 'limascrafts@gmail.com') falha('/loja.json', 'o email da empresa devia ser limascrafts@gmail.com');
    if (!loja.empresa?.nome) falha('/loja.json', 'falta o nome da empresa');
    for (const l of ['pt', 'en']) if (!String(loja.prazo?.[l] ?? '').trim()) falha('/loja.json', `falta o prazo em ${l}`);
    if (Object.keys(loja).sort().join() !== 'empresa,fotos,prazo,versao') falha('/loja.json', `as chaves de topo são ${Object.keys(loja).join(', ')}`);
    // a morada (a mesma dos Termos): o email «Encomenda paga» tem de dizer quem vende e onde (auditoria de 10 dez 2026)
    const morada = String(MARCA.empresa?.morada ?? '').trim();
    if (!morada || loja.empresa?.morada !== morada) falha('/loja.json', 'o loja.json devia ter a morada da empresa (a dos Termos)');
    const ids = pecas.filter(aVenda).map((p) => p.id).sort().join();
    if (Object.keys(loja.fotos || {}).sort().join() !== ids) falha('/loja.json', 'as fotos não são uma por peça à venda');
    for (const [id, u] of Object.entries(loja.fotos || {})) if (!/^https?:\/\/.+\.jpg$/.test(u)) falha('/loja.json', `a foto de ${id} não é um endereço absoluto de uma imagem`);
  }
  if (existsSync(join(site, 'en', 'loja.json'))) falha('/en/loja.json', 'o loja.json só se escreve na passagem portuguesa');
  for (const [, { f, h }] of paginas) {
    const m = h.match(/<html\b[^>]*?\sdata-api="([^"]*)"/);
    if (!apiEsperada) { if (m) falha(f, 'tem data-api e não devia (sem Worker)'); continue; }
    if (!m) falha(f, 'falta o data-api'); else if (m[1] !== apiEsperada) falha(f, `o data-api é ${m[1]} e devia ser ${apiEsperada}`);
  }
  if (apiEsperada && !/^(https:\/\/|http:\/\/127\.0\.0\.1:)/.test(apiEsperada)) falha('data-api', 'o endereço do Worker devia começar por https:// ou http://127.0.0.1:');
  const fLogo = join(site, 'assets', 'marca', 'logo-email.png');
  if (!existsSync(fLogo)) falha('/assets/marca/logo-email.png', 'falta o logótipo dos emails');
  else {
    const png = readFileSync(fLogo);
    if (png.length < 24 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') falha('/assets/marca/logo-email.png', 'não é um PNG');
    else if (png.readUInt32BE(16) > 600) falha('/assets/marca/logo-email.png', `tem ${png.readUInt32BE(16)} px de largura (no máximo 600)`);
  }
}

// a pré-visualização fecha-se aos motores de busca, mas o Instagram e o Facebook (facebookexternalhit) e o WhatsApp
// leem o robots.txt antes de mostrar a imagem de uma ligação partilhada (10 dez 2026: no Direct do Instagram o
// limascrafts.pt saía sem imagem). Esses dois têm um grupo próprio aberto (RFC 9309: quem tem grupo próprio já não lê o
// «*»); o meta-externalagent (o da IA da Meta) não se abre.
{
  const fRobots = join(site, 'robots.txt');
  const grupos = new Map(); // agente (minúsculas) → regras
  let agentes = [], novoGrupo = true;
  for (const linha of (existsSync(fRobots) ? readFileSync(fRobots, 'utf8') : '').split('\n')) {
    const l = linha.replace(/#.*/, '').trim();
    if (!l.includes(':')) continue;
    const chave = l.slice(0, l.indexOf(':')).trim().toLowerCase(), valor = l.slice(l.indexOf(':') + 1).trim();
    if (chave === 'user-agent') {
      if (!novoGrupo) { agentes = []; novoGrupo = true; }
      agentes.push(valor.toLowerCase());
      if (!grupos.has(valor.toLowerCase())) grupos.set(valor.toLowerCase(), []);
    } else { novoGrupo = false; for (const a of agentes) grupos.get(a).push(`${chave}: ${valor}`); }
  }
  if (final) {
    // aberto: o «*» lê tudo e o robots.txt diz onde está o mapa do site
    const r = grupos.get('*') || [];
    if (!r.includes('allow: /') || r.some((x) => x.startsWith('disallow: /'))) falha('/robots.txt', 'aberto ao Google: o «*» tem de ter «Allow: /» e nenhum Disallow');
    const mapa = (existsSync(fRobots) ? readFileSync(fRobots, 'utf8') : '').match(/^Sitemap: (\S+)$/m)?.[1];
    const esperado = `${paginas.get('/')?.h.match(/<meta property="og:url" content="([^"]+)">/)?.[1]}sitemap.xml`;
    if (mapa !== esperado) falha('/robots.txt', `o Sitemap devia ser ${esperado} (é ${mapa})`);
  } else {
    if (!(grupos.get('*') || []).includes('disallow: /')) falha('/robots.txt', 'a pré-visualização tem de fechar o «*» (Disallow: /)');
    for (const a of ['facebookexternalhit', 'whatsapp']) {
      const r = grupos.get(a) || [];
      if (!r.includes('allow: /') || r.includes('disallow: /')) falha('/robots.txt', `o ${a} tem de ter um grupo próprio com «Allow: /» (sem ele, a ligação partilhada sai sem imagem)`);
    }
    if (grupos.has('meta-externalagent')) falha('/robots.txt', 'o meta-externalagent (IA da Meta) não se abre');
  }
}

// ——— o mapa do site, a posse nos motores de busca e o IndexNow (11 dez 2026) ———
// O sitemap.xml tem, nas duas línguas, EXATAMENTE as páginas abertas ao Google (a guarda corre nos dois sentidos: uma
// página aberta que falta no mapa, e um endereço no mapa que não é uma página aberta), cada uma com as alternativas
// (pt-PT, en e x-default) e, se tiver data, uma data ISO com hora.
{
  const fMapa = join(site, 'sitemap.xml');
  const xml = existsSync(fMapa) ? readFileSync(fMapa, 'utf8') : '';
  if (!xml.startsWith('<?xml')) falha('/sitemap.xml', 'falta o sitemap.xml');
  const doMapa = new Map([...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => [m[1].match(/<loc>([^<]+)<\/loc>/)?.[1], m[1]]));
  const abertas = new Set();
  for (const [e, { h }] of paginas) {
    const { caminho } = esperadas.get(e) || {};
    if (!caminho || FORA_DO_GOOGLE.includes(caminho)) continue;
    abertas.add(h.match(/<meta property="og:url" content="([^"]+)">/)?.[1]);
  }
  for (const u of abertas) if (!doMapa.has(u)) falha('/sitemap.xml', `falta ${u}`);
  for (const [u, corpo] of doMapa) {
    if (!abertas.has(u)) falha('/sitemap.xml', `${u} não é uma página aberta ao Google`);
    for (const l of ['pt-PT', 'en', 'x-default']) if (!corpo.includes(`hreflang="${l}"`)) falha('/sitemap.xml', `${u} sem a alternativa ${l}`);
    const d = corpo.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
    if (d && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}([+-]\d{2}:\d{2}|Z)$/.test(d)) falha('/sitemap.xml', `${u}: a data «${d}» não é ISO com hora`);
  }
  const inicio = paginas.get('/')?.h || '';
  for (const c of VERIFICACOES['google-site-verification']) {
    if (!inicio.includes(`<meta name="google-site-verification" content="${c}">`)) falha('/', `falta a verificação do Google ${c.slice(0, 6)}…`);
  }
  const bing = existsSync(join(site, 'BingSiteAuth.xml')) ? readFileSync(join(site, 'BingSiteAuth.xml'), 'utf8') : '';
  if (!bing.includes(`<user>${VERIFICACOES['msvalidate.01']}</user>`)) falha('/BingSiteAuth.xml', 'falta a verificação do Bing');
  const chave = join(site, `${INDEXNOW}.txt`);
  if (!existsSync(chave) || readFileSync(chave, 'utf8').trim() !== INDEXNOW) falha(`/${INDEXNOW}.txt`, 'falta a chave do IndexNow');
}

// ——— os dados estruturados: JSON válido; a loja com a política de devoluções; cada peça com o sku, o estado (nova), quem
// vende e, quando a conta dá, os portes para Portugal continental (o Google mostra-os nos resultados) ———
{
  const lds = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } });
  for (const [e, { h }] of paginas) if (lds(h).some((j) => j === null)) falha(e, 'JSON-LD estragado');
  for (const e of ['/', '/en/']) {
    const loja = lds(paginas.get(e)?.h || '').flat().find((j) => j?.['@type'] === 'OnlineStore');
    if (!loja) { falha(e, 'falta a loja (OnlineStore) nos dados estruturados'); continue; }
    // O NOME DA LOJA (26 dez 2026: com «limas crafts» o Google mostrava o Facebook e o Instagram dela, e não o site): as formas
    // como as pessoas o escrevem, a ficha dela no Google, e o nome no título da página inicial, que antes só estava no rodapé
    const sitio = lds(paginas.get(e)?.h || '').flat().find((j) => j?.['@type'] === 'WebSite');
    for (const [q, j] of [['o site', sitio], ['a loja', loja]]) {
      if (j?.name !== MARCA.nome) falha(e, `${q} devia chamar-se ${MARCA.nome} nos dados estruturados`);
      if (JSON.stringify(j?.alternateName) !== JSON.stringify(OUTROS_NOMES)) falha(e, `${q} devia dizer os outros nomes: ${OUTROS_NOMES.join(', ')}`);
    }
    if (!(loja.sameAs || []).includes(FICHA_NO_GOOGLE)) falha(e, 'a loja devia apontar para a ficha dela no Google');
    if (!(loja.sameAs || []).includes(PINTEREST)) falha(e, 'a loja devia apontar para o Pinterest dela');
    const h1 = (paginas.get(e)?.h.match(/<h1[\s\S]*?<\/h1>/)?.[0] || '').replace(/<[^>]+>/g, '').replace(/&#39;|&#x27;|&apos;/g, "'");
    if (!h1.startsWith(MARCA.nome)) falha(e, `o título da página inicial devia começar pelo nome da loja (é «${h1.slice(0, 60)}»)`);
    if ((loja.telephone || '') !== TEL_DA_LOJA) falha(e, 'a loja devia ter nos dados estruturados o telefone do content/marca.json');
    const d = loja.hasMerchantReturnPolicy;
    if (d?.merchantReturnDays !== 14 || d?.returnPolicyCategory !== 'https://schema.org/MerchantReturnFiniteReturnWindow') falha(e, 'a loja devia ter a devolução em 14 dias');
    // os portes da devolução são do cliente (a Clarisa, 14 dez 2026): os termos dizem-no e o Google também o lê
    if (d?.returnFees !== 'https://schema.org/ReturnFeesCustomerResponsibility') falha(e, 'a loja devia dizer que os portes da devolução são do cliente');
  }
  for (const p of pecas) {
    for (const l of ['pt', 'en']) {
      const e = traduzCaminho(`/pecas/${p.id}/`, l);
      const prod = lds(paginas.get(e)?.h || '').find((j) => j?.['@type'] === 'Product');
      if (!prod) { falha(e, 'falta o Product'); continue; }
      if (prod.sku !== p.id) falha(e, `o sku devia ser ${p.id}`);
      if (typeof p.preco !== 'number') continue;
      const o = prod.offers || {};
      if (o.itemCondition !== 'https://schema.org/NewCondition') falha(e, 'a oferta devia dizer NewCondition');
      if (!o.seller?.['@id']) falha(e, 'a oferta devia dizer quem vende');
      const conta = Portes.calcularPortes(PORTES, [{ peso: p.peso, qtd: 1, preco: p.preco }], 'pt');
      const esperado = conta.estado === 'gratis' ? '0.00' : conta.estado === 'ok' ? conta.preco.toFixed(2) : null;
      const tem = o.shippingDetails?.shippingRate?.value ?? null;
      if (tem !== esperado) falha(e, `os portes para Portugal continental deviam ser ${esperado} (são ${tem})`);
      if (esperado !== null && o.shippingDetails?.shippingDestination?.addressCountry !== 'PT') falha(e, 'os portes deviam ser para PT');
    }
  }
  // O FICHEIRO DAS PEÇAS PARA O GOOGLE (o Merchant Center da Clarisa vai buscá-lo todos os dias, para o Shopping): uma
  // entrada por peça do site com preço, nenhuma de fora, e o endereço, a fotografia, o preço, o estado e os portes iguais
  // aos dados estruturados da ficha portuguesa (o Google compara os dois e recusa a peça quando não batem)
  const fG = '/google-produtos.xml';
  const xml = existsSync(join(site, fG)) ? readFileSync(join(site, fG), 'utf8') : '';
  if (!xml.startsWith('<?xml') || !xml.includes('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">')) falha(fG, 'falta o ficheiro das peças para o Google');
  else {
    if (/&(?!amp;|lt;|gt;|quot;|#39;)/.test(xml)) falha(fG, 'tem um «&» por escapar');
    const itens = new Map([...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => [m[1].match(/<g:id>([^<]*)<\/g:id>/)?.[1], m[1]]));
    const comPreco = pecas.filter((p) => typeof p.preco === 'number');
    if (itens.size !== comPreco.length) falha(fG, `devia ter ${comPreco.length} peças e tem ${itens.size}`);
    for (const p of comPreco) {
      const it = itens.get(p.id);
      if (!it) { falha(fG, `falta a peça ${p.id}`); continue; }
      const prod = lds(paginas.get(`/pecas/${p.id}/`)?.h || '').find((j) => j?.['@type'] === 'Product');
      const o = prod?.offers || {};
      const campo = (n) => it.match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1];
      if (campo('link') !== o.url) falha(fG, `${p.id}: o endereço devia ser ${o.url}`);
      if (campo('g:image_link') !== prod?.image?.[0]) falha(fG, `${p.id}: a fotografia devia ser a da ficha`);
      if (campo('g:price') !== `${o.price} EUR`) falha(fG, `${p.id}: o preço devia ser ${o.price} EUR`);
      const estado = o.availability === 'https://schema.org/SoldOut' ? 'out_of_stock' : 'in_stock';
      if (campo('g:availability') !== estado) falha(fG, `${p.id}: devia estar ${estado}`);
      if (!campo('title') || !campo('description')) falha(fG, `${p.id}: falta o nome ou a descrição`);
      if (campo('g:condition') !== 'new' || campo('g:identifier_exists') !== 'no') falha(fG, `${p.id}: devia dizer nova e sem código de barras`);
      const portes = o.shippingDetails?.shippingRate?.value ?? null;
      const envio = it.match(/<g:shipping><g:country>PT<\/g:country><g:price>([^<]*)<\/g:price><\/g:shipping>/)?.[1] ?? null;
      if (envio !== (portes === null ? null : `${portes} EUR`)) falha(fG, `${p.id}: os portes para Portugal deviam ser ${portes} (são ${envio})`);
    }
  }
}

// o formulário de livre resolução leva os dados dela: o modelo da lei traz o espaço do vendedor por preencher, e o
// português saía assim até 10 dez 2026 (o inglês já ia preenchido)
for (const e of ['/termos/', traduzCaminho('/termos/', 'en')]) {
  const h = paginas.get(e)?.h || '';
  if (/\[nome, endereço geográfico|\[name, geographic address/i.test(h)) falha(e, 'o formulário de livre resolução tem o espaço do vendedor por preencher');
}
// os portes da devolução são do cliente, e os termos têm de o dizer antes da compra (DL 24/2014, art. 13.º: se não o
// disserem, pagam-se pela loja); a frase vai na secção da livre resolução, nas duas línguas
for (const [e, frase] of [['/termos/', 'Os portes para me devolver o bem são por sua conta.'], [traduzCaminho('/termos/', 'en'), 'You pay the cost of sending the goods back to me.']]) {
  const sec = (paginas.get(e)?.h || '').split('id="livre-resolucao"')[1]?.split('<h2')[0] || '';
  if (!sec.includes(frase)) falha(e, `a livre resolução devia dizer «${frase}»`);
}

// O QUE O GOOGLE MERCHANT CONFERE (26 dez 2026, o aviso «Deturpação»): os envios e as devoluções à vista em todas as páginas
// (a ligação do rodapé, que leva à secção certa dos Termos) e os Termos e a Privacidade com a descrição deles e não a da
// loja. Ficam FORA da pesquisa (não tiram o lugar à loja), mas o Google lê-os na mesma: o robots.txt não os fecha (é a prova do robots.txt, lá em cima).
{
  const ROTULO = { pt: 'Envios e devoluções', en: 'Shipping and returns' };
  for (const [e, { h }] of paginas) {
    const l = e.startsWith('/en/') ? 'en' : 'pt';
    const rodape = h.match(/<footer class="rodape">[\s\S]*?<\/footer>/)?.[0] || '';
    const destino = `${base}${traduzCaminho('/termos/', l)}#entregas`;
    if (!rodape.includes(`<a href="${destino}">${ROTULO[l]}</a>`)) falha(e, `o rodapé devia ter «${ROTULO[l]}», a apontar para ${destino}`);
    // e qualquer ligação com # para dentro do site chega a um sítio que existe
    for (const [, href] of h.matchAll(/<a [^>]*href="([^"]*#[^"]+)"/g)) {
      if (/^(https?:|mailto:|tel:)/.test(href)) continue;
      const [onde, id] = href.split('#');
      const alvo = onde ? paginas.get(semBase(onde))?.h : h;
      if (alvo !== undefined && !alvo.includes(`id="${id}"`)) falha(e, `a ligação ${href} aponta para um sítio que não existe`);
    }
  }
  const descricaoDe = (e) => paginas.get(e)?.h.match(/<meta name="description" content="([^"]+)">/)?.[1] || '';
  for (const c of ['/termos/', '/privacidade/']) {
    if (!FORA_DO_GOOGLE.includes(c)) falha(c, 'os legais ficam fora da pesquisa do Google (noindex e fora do sitemap)');
    for (const l of ['pt', 'en']) {
      const e = traduzCaminho(c, l);
      if (descricaoDe(e) === descricaoDe(traduzCaminho('/', l))) falha(e, 'devia ter a sua descrição, e não a da loja');
    }
  }
}

// OS TÍTULOS NO GOOGLE (26 dez 2026, com as palavras-chave da Clarisa): o <title> da loja, das categorias, das peças, do «Por
// encomenda» e do «Sobre» diz que é cerâmica; o nome da partilha e o <h1> continuam a ser os do painel; a descrição de cada
// categoria acaba a dizer de onde é.
{
  const MATERIAL = { pt: /cerâmica|faiança|barro|terracota|azulejo/i, en: /ceramic|clay|pottery|terracotta|tile/i };
  const DE_ONDE = { pt: 'Cerâmica artística feita em Paderne, no Algarve.', en: 'Artistic ceramics made in Paderne, in the Algarve, Portugal.' };
  const meta = (h, p) => h.match(new RegExp(`<meta (?:name|property)="${p}" content="([^"]*)">`))?.[1] || '';
  const conferir = (caminho, nome) => {
    for (const l of ['pt', 'en']) {
      const e = traduzCaminho(caminho, l);
      const h = paginas.get(e)?.h;
      if (!h) continue; // a página em falta já foi dita em cima
      const titulo = h.match(/<title>([^<]*)<\/title>/)?.[1] || '';
      if (!MATERIAL[l].test(titulo)) falha(e, `o título no Google devia dizer que é cerâmica (diz «${titulo}»)`);
      if (!titulo.endsWith(` · ${esc(MARCA.nome)}`)) falha(e, `o título no Google devia acabar no nome da loja (diz «${titulo}»)`);
      if (nome && meta(h, 'og:title') !== esc(nome[l])) falha(e, `na partilha devia ir o nome do painel, «${nome[l]}» (vai «${meta(h, 'og:title')}»)`);
    }
  };
  for (const c of ['/loja/', '/por-encomenda/', '/sobre/']) conferir(c);
  for (const c of categorias) {
    conferir(`/loja/${c.id}/`, { pt: c.nome, en: c.nome_en || c.nome });
    for (const l of ['pt', 'en']) {
      const e = traduzCaminho(`/loja/${c.id}/`, l);
      const d = meta(paginas.get(e)?.h || '', 'description');
      if (!d.endsWith(DE_ONDE[l])) falha(e, `a descrição devia acabar em «${DE_ONDE[l]}» (acaba em «${d.slice(-50)}»)`);
    }
  }
  for (const p of pecas) conferir(`/pecas/${p.id}/`);
  // uma categoria a que ela mude o nome, ou nova, não fica com um título escrito para outra coisa
  const casos = [
    [tituloDaCategoria({ id: 'pratos', nome: 'Travessas' }, 'Travessas', 'pt'), 'Travessas em cerâmica'],
    [tituloDaCategoria({ id: 'pratos', nome: 'Travessas' }, 'Platters', 'en'), 'Platters, handmade ceramics'],
    [tituloDaCategoria({ id: 'mascaras', nome: 'Máscaras' }, 'Máscaras', 'pt'), 'Máscaras em cerâmica'],
    [tituloNoGoogle('Azulejos', 'pt'), 'Azulejos'],
  ];
  for (const [saiu, devia] of casos) if (saiu !== devia) falha('src/seo.mjs', `o título devia ser «${devia}» e saiu «${saiu}»`);
}

// com o pagamento no site, nenhuma página da loja promete «respondo com o total e os portes» (até 10 dez 2026 a frase
// do cabeçalho da Loja ainda era a do pedido por email)
if (apiEsperada) for (const [e, { h }] of paginas) {
  if (/eu respondo com o total e os portes|I’ll reply with the total and the shipping\./.test(semOsTextosDela(h))) falha(e, 'ainda diz que responde com o total e os portes, e o pedido paga-se no site');
}

if (erros.length) { console.error(`${erros.length} problema(s):\n` + erros.slice(0, 80).join('\n')); process.exit(1); }
const nPt = [...paginas.keys()].filter((e) => !e.startsWith('/en/')).length;
console.log(`ok: ${nPt} páginas em português, ${paginas.size - nPt} em inglês e ${stubs.size} reencaminhamentos, iguais à lista; ligações, imagens, partilhas, noindex, um <h1> por página, as línguas (hreflang, a lista do cabeçalho e o menu do telemóvel), o pedido e os textos legais conferidos`);
