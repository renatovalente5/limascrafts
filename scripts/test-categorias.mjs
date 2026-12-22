// As categorias que saem do site, e as peças que vão com elas, numa CÓPIA do repositório (um clone APFS numa pasta
// temporária: o repositório não muda). Cada cenário muda o content/ da cópia, constrói as duas línguas e confere.
//   node scripts/test-categorias.mjs            (--guardar deixa a cópia para ver à mão)
//   node scripts/test-categorias.mjs --parte=1/3   só uma parte dos cenários: as três ao mesmo tempo, cada uma na sua cópia
// As categorias contam-se no content/ da cópia (nenhum número fixo): a Clarisa cria, esconde e apaga categorias no painel.
// Cenários:
//   · natal escondido: sem círculo, sem pastilha, sem página; /loja/natal/ e /en/shop/christmas/ reencaminham para a loja
//     (noindex) e ficam fora do sitemap;
//   · peças só no natal: sem página (o endereço reencaminha para a loja), fora do pecas.json, do loja.json e do sitemap;
//   · peça em natal e parede: fica no site, na «Decorações de parede» (migalha e cartão) e no pecas.json;
//   · natal escondido e reposto: as páginas voltam, sem reencaminhamento;
//   · apagada: uma categoria nova e depois só { id, slug_en, apagada }: os dois endereços reencaminham para a loja;
//   · vazia: uma categoria nova sem peças não aparece e os endereços reencaminham para a loja;
//   · o ficheiro de hoje: as categorias à vista com página nas duas línguas; só reencaminham as que não estão à vista;
//   · em todos, o scripts/testar.mjs passa na cópia.
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const pasta = mkdtempSync(join(tmpdir(), 'limascrafts-categorias-'));
const copia = join(pasta, 'site');
try { execFileSync('cp', ['-c', '-R', raiz, copia]); } catch { execFileSync('cp', ['-R', raiz, copia]); }
const original = join(pasta, 'content-original');
cpSync(join(copia, 'content'), original, { recursive: true });

const correr = (cmd, args) => execFileSync(cmd, args, { cwd: copia, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const saidaDe = (e) => `${String(e.stdout || '')}${String(e.stderr || '')}`;
const fCategorias = join(copia, 'content/categorias.json');
const lerCategorias = () => JSON.parse(readFileSync(fCategorias, 'utf8'));
const gravarCategorias = (l) => writeFileSync(fCategorias, JSON.stringify(l, null, 2) + '\n');
const fPeca = (id) => join(copia, 'content/pecas', `${id}.json`);
const lerPeca = (id) => JSON.parse(readFileSync(fPeca(id), 'utf8'));
const gravarPeca = (id, p) => writeFileSync(fPeca(id), JSON.stringify(p, null, 2) + '\n');
const categoriasDe = (p) => (Array.isArray(p.categorias) ? p.categorias : [p.categoria]).filter(Boolean);
const idsDasPecas = () => readdirSync(join(copia, 'content/pecas')).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5));
/** Uma peça à venda escolhida no content/ da cópia (ela apaga peças no painel: nenhum id fixo); sem ela, falha com uma mensagem clara. */
const escolher = (descricao, serve) => {
  const id = idsDasPecas().sort().find((x) => { const p = lerPeca(x); return p.estado === 'a-venda' && Array.isArray(p.fotos) && p.fotos.length && serve(categoriasDe(p)); });
  if (!id) throw new Error(`não há nenhuma peça à venda ${descricao} no content/: o cenário não se pode montar`);
  return id;
};
const SO_NO_NATAL = () => idsDasPecas().filter((id) => { const c = categoriasDe(lerPeca(id)); return c.length === 1 && c[0] === 'natal'; });
/** As categorias à vista: nem apagadas nem escondidas, e com pelo menos uma peça que esteja no site. */
const aVista = () => {
  const comPecas = new Set(idsDasPecas().map(lerPeca).filter((p) => p.estado !== 'escondida').flatMap(categoriasDe));
  return lerCategorias().filter((c) => !c.apagada && !c.escondida && comPecas.has(c.id));
};
const enquadrada = (c) => Boolean((c.foco && c.foco !== '50% 50%') || (c.zoom && c.zoom !== 1));
const umaFoto = () => lerPeca(escolher('(com fotografia)', () => true)).fotos[0];

function reporConteudo() {
  rmSync(join(copia, 'content'), { recursive: true, force: true });
  cpSync(original, join(copia, 'content'), { recursive: true });
}
function construir() {
  const comuns = ['--base=', '--site=https://limascrafts.pt', '--saida=_site', '--versao=1'];
  const pt = correr('node', ['src/build.mjs', '--lingua=pt', '--limpar', ...comuns]);
  const en = correr('node', ['src/build.mjs', '--lingua=en', ...comuns]);
  return pt + en;
}
/** O que o util.mjs da cópia diz (corre num processo à parte: o util lê o content/ ao carregar). */
function doUtil(expressao) {
  const url = pathToFileURL(join(copia, 'src/util.mjs')).href;
  return JSON.parse(correr('node', ['--input-type=module', '-e', `const U = await import(${JSON.stringify(url)}); console.log(JSON.stringify(${expressao}));`]));
}

const [PARTE, PARTES] = (process.argv.find((a) => a.startsWith('--parte='))?.slice(8) ?? '1/1').split('/').map(Number);
if (!(PARTE >= 1 && PARTE <= PARTES)) throw new Error('--parte=<qual>/<quantas>, por exemplo --parte=1/3');
let cenarios = 0;
let passou = 0;
const falhas = [];
const certo = (cond, msg) => { if (!cond) throw new Error(msg); };
const prova = (nome, f) => { try { f(); passou++; } catch (e) { falhas.push(`✗ ${nome}\n    ${String(e.message).split('\n').join('\n    ')}`); } };
const existe = (c) => existsSync(join(copia, '_site', c, c.endsWith('.json') || c.endsWith('.xml') ? '' : 'index.html'));
const pagina = (c) => { const f = join(copia, '_site', c, c.endsWith('.json') || c.endsWith('.xml') ? '' : 'index.html'); certo(existsSync(f), `falta ${c}`); return readFileSync(f, 'utf8'); };
const ehStubPara = (h, destino) => h.includes('content="redirect-stub"') && h.includes(`<a id="go" href="${destino}">`) && h.includes('name="robots" content="noindex"') && h.includes(`url=${destino}`);
const ePagina = (c) => existe(c) && !pagina(c).includes('content="redirect-stub"');
const stubPara = (c, destino) => certo(existe(c) && ehStubPara(pagina(c), destino), `${c} não é um reencaminhamento (noindex) para ${destino}`);
const naoNoSitemap = (...partes) => { const s = pagina('sitemap.xml'); for (const p of partes) certo(!s.includes(p), `o sitemap ainda tem ${p}`); };
const testarNaCopia = () => { try { return correr('node', ['scripts/testar.mjs', '_site']); } catch (e) { return saidaDe(e); } };
/** Os círculos do início e as pastilhas da loja (os endereços das categorias à vista). */
const nosCirculos = (id, lingua) => pagina(lingua === 'en' ? 'en' : '').includes(lingua === 'en' ? `/en/shop/${id}/` : `href="/loja/${id}/"`);
const SLUG_EN = (id) => lerCategorias().find((c) => c.id === id)?.slug_en;

function cenario(nome, preparar, conferir) {
  if (cenarios++ % PARTES !== PARTE - 1) return;
  reporConteudo();
  let preparado;
  try { preparado = preparar(); construir(); } catch (e) { falhas.push(`✗ ${nome}: a construção falhou\n    ${saidaDe(e).slice(0, 2500).split('\n').join('\n    ')}${e.stdout ? '' : e.message}`); return; }
  conferir(preparado);
  prova(`${nome}: o testar.mjs passa na cópia`, () => { const r = testarNaCopia(); certo(r.startsWith('ok:'), r.slice(0, 2500)); });
}
const escondidaNoNatal = (v) => { const l = lerCategorias(); l.find((c) => c.id === 'natal').escondida = v; gravarCategorias(l); };

// ——— o ficheiro de hoje: o site fica igual ———
cenario('o ficheiro de hoje', () => aVista().map((c) => c.id), (ids) => {
  prova('o ficheiro de hoje: as categorias à vista, no início, na loja e com página nas duas línguas', () => {
    certo(ids.length > 0, 'o ficheiro de hoje não tem nenhuma categoria à vista');
    for (const id of ids) {
      certo(nosCirculos(id, 'pt') && pagina('loja').includes(`href="/loja/${id}/"`), `/${id}/ não está no início ou na loja`);
      certo(ePagina(`loja/${id}`), `/loja/${id}/ não é uma página`);
      certo(ePagina(`en/shop/${SLUG_EN(id)}`), `/en/shop/${SLUG_EN(id)}/ não é uma página`);
    }
  });
  prova('o ficheiro de hoje: só reencaminham as categorias que não estão à vista; os das peças são só os das escondidas', () => {
    const semPagina = lerCategorias().filter((c) => !ids.includes(c.id));
    for (const lingua of ['pt', 'en']) {
      const r = doUtil(`U.reencaminhamentosDasCategorias('${lingua}').map((x) => x.id)`);
      certo(JSON.stringify(r) === JSON.stringify(semPagina.map((c) => c.id)), `reencaminhamentos de categorias em ${lingua}: ${r.join(', ') || 'nenhum'}`);
    }
    for (const c of semPagina) { stubPara(`loja/${c.id}`, '/loja/'); stubPara(`en/shop/${c.slug_en || c.id}`, '/en/shop/'); }
    const fora = doUtil('U.foraDoSite().map((p) => p.id)').sort();
    const escondidas = doUtil('U.escondidas().map((p) => p.id)').sort();
    certo(JSON.stringify(fora) === JSON.stringify(escondidas), `fora do site: ${fora.length}; escondidas: ${escondidas.length}`);
    certo(doUtil('U.categorias.length') === ids.length, `categorias ≠ ${ids.length}`);
  });
});

// ——— natal escondido ———
cenario('natal escondido', () => { escondidaNoNatal(true); return SLUG_EN('natal'); }, (en) => {
  prova('natal escondido: sem círculo nem pastilha; as páginas viram reencaminhamentos para a loja', () => {
    certo(en === 'christmas', `slug_en do natal: ${en}`);
    certo(!pagina('').includes('href="/loja/natal/"'), 'ainda há círculo do natal no início');
    certo(!pagina('loja').includes('/loja/natal/'), 'ainda há pastilha do natal na loja');
    certo(!pagina('en').includes('/en/shop/christmas/') && !pagina('en/shop').includes('/en/shop/christmas/'), 'ainda há ligação em inglês');
    stubPara('loja/natal', '/loja/');
    stubPara('en/shop/christmas', '/en/shop/');
    certo(!ePagina('loja/natal') && !ePagina('en/shop/christmas'), 'ainda é uma página');
  });
  prova('natal escondido: fora do sitemap', () => naoNoSitemap('/loja/natal/', '/en/shop/christmas/'));
});

// ——— peças só no natal ———
cenario('peças só no natal', () => { escolher('só no natal', (c) => c.length === 1 && c[0] === 'natal'); escondidaNoNatal(true); return SO_NO_NATAL(); }, (ids) => {
  prova('peças só no natal: sem página, o endereço reencaminha para a loja (pt e en)', () => {
    certo(ids.length >= 5, `devia haver peças só no natal, há ${ids.length}`);
    for (const id of ids) {
      const p = lerPeca(id);
      stubPara(`pecas/${id}`, '/loja/');
      stubPara(`en/pieces/${p.slug_en || id}`, '/en/shop/');
    }
  });
  prova('peças só no natal: fora do pecas.json (pt e en), do loja.json e do sitemap', () => {
    const s = pagina('sitemap.xml');
    for (const c of ['pecas.json', 'en/pecas.json']) {
      const txt = pagina(c);
      for (const id of ids) certo(!txt.includes(`"${id}"`), `${c} tem ${id}`);
    }
    const loja = JSON.parse(pagina('loja.json'));
    for (const id of ids) {
      certo(!(loja.fotos && id in loja.fotos), `o loja.json tem a foto de ${id}`);
      certo(!s.includes(`/pecas/${id}/`) && !s.includes(`/${lerPeca(id).slug_en || id}/`), `o sitemap tem ${id}`);
    }
  });
});

// ——— uma peça em natal e parede fica ———
cenario('peça em natal e parede', () => {
  escondidaNoNatal(true);
  const id = escolher('em «parede»', (c) => c.includes('parede'));
  const p = lerPeca(id); delete p.categoria; p.categorias = ['natal', 'parede'];
  p.estado = 'a-venda';
  gravarPeca(id, p);
  return { id, slugEn: p.slug_en || id };
}, ({ id, slugEn }) => {
  prova('peça em natal e parede: no site, na «Decorações de parede» (migalha, cartão e pecas.json)', () => {
    certo(ePagina(`pecas/${id}`), 'a peça não tem página');
    certo(ePagina(`en/pieces/${slugEn}`), 'a peça não tem página em inglês');
    const h = pagina(`pecas/${id}`);
    certo(h.includes('href="/loja/parede/"'), 'a ficha não liga a /loja/parede/');
    certo(!h.includes('/loja/natal/'), 'a ficha liga ao natal escondido');
    certo(h.includes('"name":"Decorações de parede"') || h.includes('>Decorações de parede<'), 'a migalha não diz «Decorações de parede»');
    const cat = pagina('loja/parede');
    certo(cat.includes(`/pecas/${id}/`), 'o cartão não está em /loja/parede/');
    const j = JSON.parse(pagina('pecas.json'));
    const lista = Array.isArray(j) ? j : (j.pecas || Object.values(j));
    const e = Array.isArray(lista) ? lista.find((x) => x.id === id) : lista[id];
    certo(e, 'a peça não está no pecas.json');
    certo(JSON.stringify(e).includes('Decorações de parede'), 'o pecas.json não tem a categoria «Decorações de parede»');
  });
});

// ——— escondido e reposto ———
cenario('natal escondido e reposto', () => { escondidaNoNatal(true); const l = lerCategorias(); delete l.find((c) => c.id === 'natal').escondida; gravarCategorias(l); }, () => {
  prova('natal reposto: as duas páginas voltam, sem reencaminhamento', () => {
    certo(ePagina('loja/natal'), '/loja/natal/ não é uma página');
    certo(ePagina('en/shop/christmas'), '/en/shop/christmas/ não é uma página');
    certo(pagina('').includes('href="/loja/natal/"'), 'sem círculo do natal');
    certo(doUtil("U.reencaminhamentosDasCategorias('pt')").every((r) => r.id !== 'natal'), 'o natal ainda reencaminha');
  });
});

// ——— apagada ———
const NOVA = { id: 'ensaio', nome: 'Ensaio', curto: 'Ensaio', frase: 'Peças de ensaio.', foto: '', nome_en: 'Trial', curto_en: 'Trial', frase_en: 'Trial pieces.', slug_en: 'trial' };
cenario('apagada', () => {
  const l = lerCategorias();
  NOVA.foto = umaFoto();
  l.push({ ...NOVA });
  gravarCategorias(l);
  l[l.length - 1] = { id: NOVA.id, slug_en: NOVA.slug_en, apagada: true };
  gravarCategorias(l);
}, () => {
  prova('apagada: os dois endereços reencaminham para a loja, fora do início e do sitemap', () => {
    stubPara('loja/ensaio', '/loja/');
    stubPara('en/shop/trial', '/en/shop/');
    certo(!pagina('').includes('/loja/ensaio/'), 'aparece no início');
    naoNoSitemap('/loja/ensaio/', '/en/shop/trial/');
  });
});

// ——— vazia ———
cenario('vazia', () => { const l = lerCategorias(); NOVA.foto = umaFoto(); l.push({ ...NOVA }); gravarCategorias(l); }, () => {
  prova('vazia: sem círculo nem página; os dois endereços reencaminham para a loja', () => {
    certo(!pagina('').includes('/loja/ensaio/') && !pagina('loja').includes('/loja/ensaio/'), 'aparece no início ou na loja');
    stubPara('loja/ensaio', '/loja/');
    stubPara('en/shop/trial', '/en/shop/');
    naoNoSitemap('/loja/ensaio/', '/en/shop/trial/');
  });
});

// ——— o enquadramento nos círculos, o círculo sem fotografia e as colunas do início ———
/** O <a> do círculo de uma categoria no início (.cat) ou na loja (.tipo), em PT. */
const circulo = (html, classe, id) => { const m = html.match(new RegExp(`<a class="${classe}" href="/loja/${id}/"[^>]*>[\\s\\S]*?</a>`)); certo(m, `sem círculo ${classe} de ${id}`); return m[0]; };
const imgDe = (a) => a.match(/<img\b[^>]*>/)?.[0] || '';
const estiloDe = (img) => img.match(/\sstyle="([^"]*)"/)?.[1];
const sizesDe = (img) => img.match(/\ssizes="([^"]*)"/)?.[1];
const colunasDe = (h) => h.match(/<ul class="cats"[^>]*>/)?.[0];
const enquadrar = (id, extra) => { const l = lerCategorias(); Object.assign(l.find((c) => c.id === id), extra); gravarCategorias(l); };

cenario('enquadramento', () => enquadrar('parede', { foco: '50% 38%', zoom: 1.25 }), () => {
  prova('enquadramento: o círculo da parede leva foco e zoom (início e loja) e o sizes cresce com o zoom', () => {
    const E = 'object-position: 50% 38%; transform: scale(1.25); transform-origin: 50% 38%';
    const ini = imgDe(circulo(pagina(''), 'cat', 'parede')), loja = imgDe(circulo(pagina('loja'), 'tipo', 'parede'));
    certo(estiloDe(ini) === E, `início: style=${estiloDe(ini)}`);
    certo(estiloDe(loja) === E, `loja: style=${estiloDe(loja)}`);
    certo(sizesDe(ini) === '150px', `início: sizes=${sizesDe(ini)}`);
    certo(sizesDe(loja) === '70px', `loja: sizes=${sizesDe(loja)}`);
    certo(circulo(pagina(''), 'cat', 'parede').includes('<span class="circulo">'), 'a imagem não está dentro de .circulo');
    for (const c of aVista().filter((x) => x.id !== 'parede' && !enquadrada(x))) {
      certo(estiloDe(imgDe(circulo(pagina(''), 'cat', c.id))) === undefined, `${c.id} tem style no início`);
      certo(estiloDe(imgDe(circulo(pagina('loja'), 'tipo', c.id))) === undefined, `${c.id} tem style na loja`);
    }
  });
});

cenario('foco nos cantos', () => enquadrar('parede', { foco: '0% 100%', zoom: 3 }), () => {
  prova('foco nos cantos: object-position 0% 100% e scale(3)', () => {
    const E = 'object-position: 0% 100%; transform: scale(3); transform-origin: 0% 100%';
    certo(estiloDe(imgDe(circulo(pagina(''), 'cat', 'parede'))) === E, 'início');
    certo(estiloDe(imgDe(circulo(pagina('loja'), 'tipo', 'parede'))) === E, 'loja');
    certo(sizesDe(imgDe(circulo(pagina(''), 'cat', 'parede'))) === '360px', 'sizes do início');
  });
});

cenario('só o foco, sem zoom', () => enquadrar('parede', { foco: '20% 70%' }), () => {
  prova('só o foco: só object-position, sem transform', () => {
    certo(estiloDe(imgDe(circulo(pagina(''), 'cat', 'parede'))) === 'object-position: 20% 70%', 'início');
    certo(sizesDe(imgDe(circulo(pagina(''), 'cat', 'parede'))) === '120px', 'sizes');
  });
});

cenario('sem fotografia', () => enquadrar('pratos', { foto: 'nao-existe-nenhuma-foto' }), () => {
  prova('sem fotografia: a construção não pára e o círculo dos pratos está lá, vazio', () => {
    for (const [pg, classe] of [['', 'cat'], ['loja', 'tipo']]) {
      const a = circulo(pagina(pg), classe, 'pratos');
      certo(/<span class="circulo"><\/span>/.test(a), `${pg || 'início'}: o círculo não está vazio: ${a.slice(0, 200)}`);
      certo(!a.includes('<img'), `${pg || 'início'}: tem <img>`);
    }
    certo(imgDe(circulo(pagina(''), 'cat', 'parede')) !== '', 'as outras perderam a imagem');
  });
});

/** Junta uma categoria nova, com uma peça à venda. */
function juntar(nova) {
  const l = lerCategorias(); l.push({ ...nova, foto: umaFoto() }); gravarCategorias(l);
  const id = escolher('(para a categoria nova)', () => true);
  const p = lerPeca(id); p.categorias = [...categoriasDe(p), nova.id]; delete p.categoria; gravarPeca(id, p);
}
/** Deixa n categorias à vista: junta as que faltam ou esconde as que sobram (nunca a NOVA). */
function deixarAVista(n) {
  for (let i = 1; aVista().length < n; i++) juntar({ ...NOVA, id: `ensaio-${i}`, slug_en: `trial-${i}` });
  const sobram = aVista().length - n;
  for (const c of aVista().filter((x) => x.id !== NOVA.id).slice(0, sobram)) enquadrar(c.id, { escondida: true });
}
cenario('colunas: 8', () => deixarAVista(8), () => {
  prova('colunas: com 8 categorias à vista, --colunas: 8', () => certo(colunasDe(pagina('')) === '<ul class="cats" style="--colunas: 8">', colunasDe(pagina(''))));
});
cenario('colunas: 10', () => { juntar(NOVA); deixarAVista(10); }, () => {
  prova('colunas: com 10 categorias à vista, --colunas: 5', () => {
    certo(colunasDe(pagina('')) === '<ul class="cats" style="--colunas: 5">', colunasDe(pagina('')));
    certo(pagina('').includes('href="/loja/ensaio/"'), 'a nova não está à vista');
  });
});
cenario('o ficheiro de hoje (círculos)', () => 0, () => {
  prova('o ficheiro de hoje: style só nos círculos com enquadramento, e as colunas pelo número de categorias (até 9; depois, duas linhas)', () => {
    const hoje = aVista(), n = hoje.length;
    certo(colunasDe(pagina('')) === `<ul class="cats" style="--colunas: ${n <= 9 ? n : Math.ceil(n / 2)}">`, colunasDe(pagina('')));
    for (const c of hoje) {
      certo((estiloDe(imgDe(circulo(pagina(''), 'cat', c.id))) !== undefined) === enquadrada(c), `${c.id} início`);
      certo((estiloDe(imgDe(circulo(pagina('loja'), 'tipo', c.id))) !== undefined) === enquadrada(c), `${c.id} loja`);
    }
  });
});

for (const f of falhas) console.error(f);
if (process.argv.includes('--guardar')) console.log(`a cópia ficou em ${copia}`);
else rmSync(pasta, { recursive: true, force: true });
console.log(`${falhas.length ? '✗' : 'ok:'} ${passou} provas passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
