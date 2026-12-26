// Peças pequenas que o site usa: caminhos (nas duas línguas), escapar texto, traduzir, imagens, ícones, preços, o
// pedido por email e o logótipo dela.
//
// LÍNGUAS: o português fica na raiz e o inglês em /en/, com os endereços traduzidos (/en/shop/, /en/pieces/<slug>/…).
// Os modelos escrevem SEMPRE os caminhos em português (url('/loja/')); o url() traduz para a língua da construção.
// Os textos: t('frase em português') → o dicionário de src/textos-en.mjs; nos JSON, os campos «_en» (tx(o, 'nome')).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { EN } from './textos-en.mjs';
import * as R from './lib/regras.mjs';
import { FICHEIRO_PORTES, problemasDosPortes } from './lib/portes.mjs';

const raiz = new URL('..', import.meta.url);
const ler = (f) => JSON.parse(readFileSync(new URL(f, raiz), 'utf8'));

export const MARCA = ler('content/marca.json');
// As versões web das fotografias: scripts/imagens.py → .cache/imagens/ (com o manifesto), que o build.mjs copia para
// assets/img/. Cada ficheiro leva no nome um resumo do original: uma fotografia trocada tem endereços novos.
const MANIFESTO = new URL('.cache/imagens/manifesto.json', raiz);
if (!existsSync(MANIFESTO)) throw new Error('Faltam as versões web das fotografias: correr scripts/imagens.py antes do src/build.mjs');
/** { nome: { w, h, larguras, grande, resumo } } de cada fotografia de media/fotos/ (`grande`: a largura da versão da
 *  capa, maior do que as `larguras`; null quando o original não passa da maior delas). */
export const IMAGENS = Object.fromEntries(Object.entries(JSON.parse(readFileSync(MANIFESTO, 'utf8')).fotos)
  .map(([nome, d]) => [nome, { w: d.largura, h: d.altura, larguras: d.larguras, grande: d.grande || null, resumo: d.resumo, ficheiros: d.ficheiros }]));

// ——— as peças: uma por ficheiro (content/pecas/<id>.json) e as categorias (content/categorias.json) ———
// As regras são as de src/lib/regras.mjs (as mesmas do painel): o build.mjs pára num problema «bloqueia»; os
// «neutraliza» aplicam-se a uma CÓPIA (uma peça sem nome inglês fica escondida, uma fotografia que falta não aparece).
const lerTexto = (f) => { try { return readFileSync(new URL(f, raiz), 'utf8'); } catch { return null; } };
const nomesEm = (pasta, ext) => readdirSync(new URL(pasta + '/', raiz)).filter((n) => n.endsWith(ext)).map((n) => n.slice(0, -ext.length)).sort();
const DADOS = {
  categorias: lerTexto(R.FICHEIROS.categorias),
  pecas: Object.fromEntries(nomesEm(R.PASTAS.pecas, '.json').map((id) => [id, lerTexto(R.ficheiroDaPeca(id))])),
  ficheirosFotos: nomesEm(R.PASTAS.fotos, '.jpg'),
};
const PROBLEMAS_PECAS = R.problemas(DADOS);
// ——— os portes por peso (content/portes.json; a conta e a forma em src/lib/portes.mjs) ———
const TEXTO_PORTES = lerTexto(FICHEIRO_PORTES);
const PROBLEMAS_PORTES = problemasDosPortes(TEXTO_PORTES);
/** A tabela dos portes (zonas e escalões), já conferida; null se tem problemas (e aí o build.mjs pára). */
export const PORTES = PROBLEMAS_PORTES.length ? null : JSON.parse(TEXTO_PORTES);
/** Os problemas do conteúdo (o build.mjs mostra-os e pára nos «bloqueia»). */
export const PROBLEMAS = [...PROBLEMAS_PECAS, ...PROBLEMAS_PORTES];
const NEUTRO = R.neutralizar(DADOS, PROBLEMAS_PECAS);
/** Todas as peças (as escondidas também), já com o que as regras neutralizam. */
export const TODAS = Object.entries(NEUTRO.pecas).map(([id, p]) => ({ ...p, id }));
/** O que as regras mudam no site (peças escondidas, fotografias que não aparecem). */
export const EFEITOS = NEUTRO.efeitos;
export const ANO = 2026;

// A configuração da construção (src/build.mjs preenche-a a partir da linha de comandos). `api` é o endereço do Worker das
// encomendas (vazio = as encomendas continuam a ser pedidos por email).
export const CFG = { lingua: 'pt', base: '', site: 'http://127.0.0.1:8981', previa: true, versao: '1', api: '' };

export const LINGUAS = ['pt', 'en'];
export const PREFIXO = { pt: '', en: '/en' };
export const HTML_LANG = { pt: 'pt-PT', en: 'en-GB' };
/** A língua no hreflang, a que o Google lê: o inglês é para quem o fala, seja de que país for. Com «en-GB», as páginas em
 *  inglês diziam-se para o Reino Unido, para onde a loja não envia, e o Merchant Center mostrava-as em libras (26 dez 2026). */
export const HREFLANG = { pt: 'pt-PT', en: 'en' };
export const OG_LOCALE = { pt: 'pt_PT', en: 'en_GB' };
export const emIngles = () => CFG.lingua === 'en';

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** O que ficou por traduzir nesta construção (o testar.mjs não deixa passar nada). */
export const FALTA = new Set();
/** Traduz uma frase do site (em português no código) para a língua da construção. */
export const t = (s) => {
  if (!emIngles()) return s;
  if (EN[s] == null) { FALTA.add(s); return s; }
  return EN[s];
};
/** O campo traduzido de um objeto do conteúdo: tx(peca, 'nome') → peca.nome_en em inglês. */
export const tx = (o, campo) => {
  if (!emIngles()) return o[campo];
  const v = o[campo + '_en'];
  if (v == null) { FALTA.add(`${o.id || ''}.${campo}`); return o[campo]; }
  return v;
};

// ——— catálogo ———
const cats = R.lerJson(DADOS.categorias).obj;
/** Todas as categorias do catálogo (content/categorias.json), mesmo as que não têm peças no site. */
export const todasAsCategorias = Array.isArray(cats) ? cats : [];
const ATIVAS = R.categoriasAtivas(todasAsCategorias);
/** As peças do site (à venda e esgotadas) que estão em pelo menos uma categoria ativa (nem escondida nem apagada), pela
 * ordem do site: as à venda primeiro, as mais novas primeiro. Uma peça só em categorias escondidas sai com elas. */
export const pecas = TODAS.filter((p) => R.noSite(p) && R.pecaNumaCategoriaAtiva(p, ATIVAS)).sort(R.ordemDoSite);
/** As peças que não estão no site: as escondidas e as que saíram com a categoria (os endereços delas reencaminham). */
export const foraDoSite = () => TODAS.filter((p) => !pecas.includes(p));
/** Uma peça pelo id, mesmo escondida (o endereço dela reencaminha para a categoria). */
export const peca = (id) => TODAS.find((p) => p.id === id);
export const categoria = (id) => todasAsCategorias.find((c) => c.id === id);
/** As peças do site numa categoria (desde 7 dez 2026 uma peça pode estar em várias). */
export const pecasDe = (cat) => pecas.filter((p) => R.categoriasDe(p).includes(cat));
/** As categorias do site: as ativas (nem escondidas nem apagadas) com pelo menos uma peça no site. Uma sem peças (as
 * «Promoções» quando não há nenhuma) não tem página nem aparece nas ligações. */
export const categorias = todasAsCategorias.filter((c) => R.categoriaAtiva(c) && pecasDe(c.id).length > 0);
/** A categoria de uma peça (a da ficha, das migalhas, do cartão e do reencaminhamento de uma escondida): a primeira
 * das dela que está no site; undefined se nenhuma está. */
export const categoriaDa = (p) => categorias.find((c) => c.id === R.categoriasDe(p).find((id) => categorias.some((k) => k.id === id)));
/** Quantas se podem pedir de uma peça: 1 numa peça única, a quantidade que ela diz ter, ou 20 sem quantidade. */
export const maximoDe = R.maximoDe;
export const escondidas = () => TODAS.filter((p) => R.estadoDe(p) === 'escondida');
export const { noSite, aVenda } = R;
export const esgotada = (p) => R.estadoDe(p) === 'esgotada';
const porData = (a, b) => String(b.data ?? '').localeCompare(String(a.data ?? '')) || String(a.nome ?? '').localeCompare(String(b.nome ?? ''), 'pt');
/** As mais recentes primeiro (a data da publicação de cada peça). */
export const novidades = (n = 8) => [...pecas].sort(porData).slice(0, n);
export const destaques = () => pecas.filter((p) => p.destaque).sort(porData);
/** «As preferidas» da página inicial: as destaque à venda, completadas com as mais novas à venda (sem as `excluir`). */
export function preferidas(n = 5, excluir = []) {
  const fora = new Set(excluir);
  const boas = pecas.filter((p) => R.aVenda(p) && !fora.has(p.id));
  return [...boas.filter((p) => p.destaque).sort(porData), ...boas.filter((p) => !p.destaque).sort(porData)].slice(0, n);
}

// ——— endereços nas duas línguas ———
export const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const ROTAS_EN = { loja: 'shop', pecas: 'pieces', pedido: 'order', encomenda: 'order-status', 'por-encomenda': 'custom-orders', sobre: 'about', 'como-encomendar': 'how-to-order', contactos: 'contact', termos: 'terms', privacidade: 'privacy' };
/** O slug inglês de uma peça (o slug_en que nasceu com ela) e de uma categoria (o slug_en do catálogo). */
export const slugPecaEn = R.slugEnDe;
const slugCategoriaEn = (c) => c.slug_en || c.id;
/** '/loja/pratos/' em português → '/en/shop/plates/' em inglês (o «#…» passa). */
export function traduzCaminho(caminho, lingua = CFG.lingua) {
  if (lingua === 'pt' || caminho === '/404.html') return caminho;
  const [sem, hash] = caminho.split('#');
  const [a, b] = sem.split('/').filter(Boolean);
  let out;
  if (!a) out = '/';
  else if (a === 'loja' && b) out = `/shop/${slugCategoriaEn(categoria(b))}/`;
  else if (a === 'pecas' && b) out = `/pieces/${slugPecaEn(peca(b))}/`;
  else if (ROTAS_EN[a]) out = `/${ROTAS_EN[a]}/`;
  else throw new Error(`Caminho sem tradução: ${caminho}`);
  return PREFIXO[lingua] + out + (hash ? `#${hash}` : '');
}
/** Os reencaminhamentos das peças fora do site (escondidas, ou só em categorias que saíram), numa língua: o endereço da
 * ficha → a categoria dela (ou a loja). Fica de fora um endereço que já é a página de outra peça (um slug_en repetido)
 * ou que não é válido. */
export function reencaminhamentosDasEscondidas(lingua = CFG.lingua) {
  const vistos = new Set(pecas.map((p) => traduzCaminho(`/pecas/${p.id}/`, lingua)));
  const out = [];
  for (const p of foraDoSite()) {
    if (!R.slugValido(p.id) || (lingua === 'en' && !R.slugValido(R.slugEnDe(p)))) continue;
    const endereco = traduzCaminho(`/pecas/${p.id}/`, lingua);
    if (vistos.has(endereco)) continue;
    vistos.add(endereco);
    const c = categoriaDa(p);
    out.push({ id: p.id, endereco, para: c ? `/loja/${c.id}/` : '/loja/' });
  }
  return out;
}
/** Os reencaminhamentos das categorias que não estão no site (escondidas, apagadas ou sem peças), numa língua: a
 * página que teriam → a loja. Fica de fora um id inválido e um endereço que já é uma página. */
export function reencaminhamentosDasCategorias(lingua = CFG.lingua) {
  const vistos = new Set(categorias.map((c) => traduzCaminho(`/loja/${c.id}/`, lingua)));
  const out = [];
  for (const c of todasAsCategorias) {
    if (categorias.includes(c) || !R.slugValido(c.id)) continue;
    if (lingua === 'en' && !R.slugValido(slugCategoriaEn(c))) continue;
    const endereco = traduzCaminho(`/loja/${c.id}/`, lingua);
    if (vistos.has(endereco)) continue;
    vistos.add(endereco);
    out.push({ id: c.id, endereco, para: '/loja/' });
  }
  return out;
}
/** Ligação dentro do site, na língua da construção: url('/loja/') → '/limascrafts/en/shop/'. */
export const url = (caminho = '/') => `${CFG.base}${traduzCaminho(caminho)}`;
export const urlNaLingua = (caminho, lingua) => `${CFG.base}${traduzCaminho(caminho, lingua)}`;
/** Ficheiro do site (letras, imagens, CSS, JS): sempre na raiz, igual nas duas línguas. */
export const asset = (caminho) => `${CFG.base}${caminho}`;
export const absoluto = (caminho, lingua = CFG.lingua) => `${CFG.site}${CFG.base}${traduzCaminho(caminho, lingua)}`;
export const absolutoAsset = (caminho) => `${CFG.site}${CFG.base}${caminho}`;
export const urlPeca = (p) => url(`/pecas/${p.id}/`);
export const urlCategoria = (c) => url(`/loja/${c.id}/`);

/** O que a marca ainda não disse: aparece assim na pré-visualização (e o teste --final impede que vá para o ar). */
export const porConfirmar = (o) => `<span class="por-confirmar">[${emIngles() ? 'to be confirmed' : 'por confirmar'}: ${esc(o)}]</span>`;

export const euros = (n) => (emIngles()
  ? `€${Number.isInteger(n) ? n : n.toFixed(2)}`
  : `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')} €`);
/** O preço: «25 €» (em inglês «€25»), ou o aviso enquanto a Clarisa não o confirmar. Numa esgotada, o preço apagado
 * (e nada, se não tinha preço). */
export function preco(p, { curto = false } = {}) {
  if (esgotada(p)) return typeof p.preco === 'number' ? `<span class="preco preco--esgotada">${euros(p.preco)}</span>` : '';
  if (typeof p.preco === 'number') return `<span class="preco">${euros(p.preco)}</span>`;
  return `<span class="preco preco--falta">${curto ? `<span class="por-confirmar">[${t('preço por confirmar')}]</span>` : porConfirmar(t('preço'))}</span>`;
}
export const precoTexto = (p) => (typeof p.preco === 'number' ? euros(p.preco) : '');

// ——— contactos: email (pedidos), Instagram e Facebook ———
export const EMAIL = MARCA.email;
/** O telefone da loja (content/marca.json) para as ligações de chamada e os dados estruturados; vazio se ela o tirar. */
export const TELEFONE_INT = MARCA.telefone ? `+351${MARCA.telefone.replace(/\s/g, '')}` : '';
export const mailto = (assunto, corpo = '') => `mailto:${EMAIL}?subject=${encodeURIComponent(assunto)}${corpo ? `&body=${encodeURIComponent(corpo)}` : ''}`;
export const instagramUrl = () => `https://www.instagram.com/${MARCA.instagram}/`;
export const instagramDm = () => `https://ig.me/m/${MARCA.instagram}`;
export const facebookUrl = () => `https://www.facebook.com/${MARCA.facebook}/`;
export const MAIL_GERAL = () => mailto(emIngles() ? `Hello, ${MARCA.nome}!` : `Olá, ${MARCA.nome}!`);
/** Um nome entre aspas, sem as dobrar quando já as tem («Prato «Eu ❤ o meu gato»» fica como está). */
const aspas = (nome) => (/[«“]/.test(nome) ? nome : emIngles() ? `“${nome}”` : `«${nome}»`);
/** O email de uma esgotada: «Volta a fazer: <nome>?». */
export const mailVoltaAFazer = (p) => (emIngles()
  ? mailto(`Will you make it again: ${tx(p, 'nome')}?`, `Hello Clarisa,\n\n${aspas(tx(p, 'nome'))} is sold out. Will you make it again?\n\n${absoluto(`/pecas/${p.id}/`)}\n\nThank you!`)
  : mailto(`Volta a fazer: ${p.nome}?`, `Olá Clarisa,\n\nA peça ${aspas(p.nome)} está esgotada. Volta a fazê-la?\n\n${absoluto(`/pecas/${p.id}/`)}\n\nObrigado/a!`));
export const mailPeca = (p) => (emIngles()
  ? mailto(`Question about: ${tx(p, 'nome')}`, `Hello Clarisa,\n\nI'd like to know more about “${tx(p, 'nome')}” (${absoluto(`/pecas/${p.id}/`)}).\n\nThank you!`)
  : mailto(`Pergunta sobre: ${p.nome}`, `Olá Clarisa,\n\nGostava de saber mais sobre «${p.nome}» (${absoluto(`/pecas/${p.id}/`)}).\n\nObrigado/a!`));

// ——— imagens ———
const versao = (nome) => {
  const m = IMAGENS[nome];
  if (!m) throw new Error(`Imagem desconhecida: ${nome} (correr scripts/imagens.py)`);
  return m;
};
const ficheiroImg = (nome, w, ext = 'webp') => `/assets/img/${nome}-${versao(nome).resumo}-${w}.${ext}`;
/** <img> responsivo de uma imagem de media/fotos (webp nas larguras que ela aguenta). `grande`: junta ao srcset a
 *  versão grande (só a capa, a ecrã inteiro no computador). */
export function foto(nome, { alt = '', sizes = '100vw', classe = '', prioridade = false, atributos = '', grande = false } = {}) {
  const m = versao(nome);
  const media = m.larguras.find((w) => w >= 700) || m.larguras.at(-1);
  const preguica = prioridade ? ' fetchpriority="high"' : /loading=|data-sem-preguica/.test(atributos) ? '' : ' loading="lazy"';
  const srcset = srcsetDe(nome) + (grande && m.grande ? `, ${asset(ficheiroImg(nome, m.grande))} ${m.grande}w` : '');
  return `<img${classe ? ` class="${classe}"` : ''} src="${asset(ficheiroImg(nome, media))}" srcset="${srcset}" sizes="${sizes}" width="${m.w}" height="${m.h}" alt="${esc(alt)}"${preguica} decoding="async"${atributos ? ' ' + atributos.replace('data-sem-preguica', '').trim() : ''}>`;
}
/** O enquadramento de uma categoria no <img> do círculo (o mesmo CSS do painel): '' com o de sempre; senão
 * object-position e, com zoom > 1, transform: scale + transform-origin no mesmo ponto. */
export function estiloDoCirculo(c) {
  const { foco, zoom } = R.enquadramentoDe(c);
  if (foco === '50% 50%' && zoom === 1) return '';
  return `object-position: ${foco}${zoom > 1 ? `; transform: scale(${zoom}); transform-origin: ${foco}` : ''}`;
}
/** As colunas da página inicial no computador: uma por categoria até 9; depois, duas linhas. */
export const colunasDoInicio = (n) => (n <= 9 ? n : Math.ceil(n / 2));
export const fotoUrl = (nome, w) => {
  const m = versao(nome);
  return asset(ficheiroImg(nome, m.larguras.find((x) => x >= w) || m.larguras.at(-1)));
};
export const srcsetDe = (nome) => versao(nome).larguras.map((w) => `${asset(ficheiroImg(nome, w))} ${w}w`).join(', ');
/** Largura ÷ altura do original (a galeria do Sobre mostra cada fotografia inteira, na proporção dela). */
export const proporcao = (nome) => { const m = versao(nome); return Math.round((m.w / m.h) * 1e4) / 1e4; };
export const jpgDe = (nome) => absolutoAsset(ficheiroImg(nome, versao(nome).larguras.at(-1), 'jpg'));
export const altPeca = (p, i = 0) => (i === 0 ? tx(p, 'nome') : `${tx(p, 'nome')}, ${t('fotografia')} ${i + 1}`);

// ——— o logótipo dela (o das etiquetas, melhorado: _cliente/ferramentas/logo-dela.py → marca-site.mjs) ———
/** As medidas verdadeiras dos SVG (o viewBox), lidas dos ficheiros. */
const MEDIDAS_LOGO = Object.fromEntries(['logo', 'logo-branco', 'logo-vertical', 'simbolo'].map((n) => {
  const s = readFileSync(new URL(`assets/marca/${n}.svg`, raiz), 'utf8');
  const vb = s.match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/);
  return [n, [Number(vb[3]), Number(vb[4])]];
}));
export function logotipo(tipo = 'logo', { classe = 'logotipo', alt = "Limas' Crafts" } = {}) {
  const [w, h] = MEDIDAS_LOGO[tipo];
  return `<img class="${classe}" src="${asset(`/assets/marca/${tipo}.svg`)}" width="${Math.round(w)}" height="${Math.round(h)}" alt="${esc(alt)}">`;
}

// ——— ícones (traço 1,6; caixa 24) ———
const T = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
const ICONES = {
  saco: `<path d="M5.5 8.5h13l-1 10.6a1.6 1.6 0 0 1-1.6 1.4H8.1a1.6 1.6 0 0 1-1.6-1.4z" ${T}/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" ${T}/>`,
  menu: `<path d="M4 8h16M4 16h16" ${T}/>`,
  fechar: `<path d="M6 6l12 12M18 6L6 18" ${T}/>`,
  seta: `<path d="M5 12h14M13 6l6 6-6 6" ${T}/>`,
  setaEsq: `<path d="M19 12H5M11 6l-6 6 6 6" ${T}/>`,
  direita: `<path d="M9 6l6 6-6 6" ${T}/>`,
  baixo: `<path d="M6 9.5l6 6 6-6" ${T}/>`,
  globo: `<circle cx="12" cy="12" r="8.5" ${T}/><path d="M3.5 12h17M12 3.5c2.2 2.3 3.4 5.2 3.4 8.5s-1.2 6.2-3.4 8.5c-2.2-2.3-3.4-5.2-3.4-8.5s1.2-6.2 3.4-8.5z" ${T}/>`,
  esquerda: `<path d="M15 6l-6 6 6 6" ${T}/>`,
  mais: `<path d="M12 5v14M5 12h14" ${T}/>`,
  menos: `<path d="M5 12h14" ${T}/>`,
  certo: `<path d="M5 12.5l4.5 4.5L19 7.5" ${T}/>`,
  lixo: `<path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7" ${T}/>`,
  email: `<rect x="3.5" y="5.5" width="17" height="13" rx="2.5" ${T}/><path d="M4.5 7l7.5 6 7.5-6" ${T}/>`,
  telefone: `<path d="M7.6 4.5 9.8 4l1.6 3.8-1.9 1.3a10 10 0 0 0 5.4 5.4l1.3-1.9 3.8 1.6-.5 2.2A2 2 0 0 1 17.6 18 13.6 13.6 0 0 1 6 6.4a2 2 0 0 1 1.6-1.9Z" ${T}/>`,
  instagram: `<rect x="3.5" y="3.5" width="17" height="17" rx="5" ${T}/><circle cx="12" cy="12" r="4" ${T}/><circle cx="17.2" cy="6.8" r="1" fill="currentColor"/>`,
  facebook: `<path d="M14.5 8.5h2V5.2c-.4 0-1.5-.2-2.8-.2-2.8 0-4.2 1.7-4.2 4.5v2H7v3.4h2.5V21h3.4v-6.1h2.7l.4-3.4h-3.1V9.8c0-.8.4-1.3 1.6-1.3z" fill="currentColor"/>`,
  carrinha: `<path d="M3 7.5h10.5v8.5H3zM13.5 10.5h4l3 3v2.5h-7z" ${T}/><circle cx="7" cy="17.5" r="1.7" ${T}/><circle cx="17" cy="17.5" r="1.7" ${T}/>`,
  mao: `<path d="M12 20.5s-7-4.3-7-9.6A4.1 4.1 0 0 1 12 8.2a4.1 4.1 0 0 1 7 2.7c0 5.3-7 9.6-7 9.6z" ${T}/>`,
  local: `<path d="M12 20.5s6-5.6 6-10.5a6 6 0 0 0-12 0c0 4.9 6 10.5 6 10.5z" ${T}/><circle cx="12" cy="10" r="2.2" ${T}/>`,
  pincel: `<path d="M14.5 4.5l5 5-7.8 7.8-5-5z" ${T}/><path d="M6.7 12.3c-2 0-3.2 1.6-3.2 3.6 0 1.6-.6 2.6-1 3.1 3.4.6 7.2-.4 7.2-4z" ${T}/>`,
  loja: `<path d="M4 9.5l1.5-5h13L20 9.5" ${T}/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" ${T}/><path d="M5.5 12v7.5h13V12M10 19.5v-4h4v4" ${T}/>`,
  estrela: `<path d="M12 3.5l1.7 5.1 5.3.4-4.1 3.3 1.3 5.2L12 14.6l-4.2 2.9 1.3-5.2L5 9l5.3-.4z" ${T}/>`,
  copiar: `<rect x="8.5" y="8.5" width="11" height="11" rx="2" ${T}/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" ${T}/>`,
};
export const icone = (nome, classe = 'icone') => `<svg class="${classe}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${ICONES[nome]}</svg>`;
