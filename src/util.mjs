// Peças pequenas que os três sites usam: caminhos, escapar texto, imagens, ícones, preços, o pedido por email e o
// logótipo de cada proposta.
import { readFileSync } from 'node:fs';

const raiz = new URL('..', import.meta.url);
const ler = (f) => JSON.parse(readFileSync(new URL(f, raiz), 'utf8'));

export const MARCA = ler('content/marca.json');
export const CATALOGO = ler('content/pecas.json');
export const IMAGENS = ler('content/imagens.json');
export const ANO = 2026;

// A configuração da construção (src/build.mjs preenche-a a partir da linha de comandos).
export const CFG = { variante: 'a', base: '', baseImg: '', site: 'http://127.0.0.1:8981', propostas: null, previa: true, versao: '1' };

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Ligação dentro desta proposta: url('/loja/') → '/limascrafts/propostas/b/loja/'. */
export const url = (caminho = '/') => `${CFG.base}${caminho}`;
/** Ficheiro partilhado pelas três propostas (fica na A): asset('/assets/css/a.css'). */
export const asset = (caminho) => `${CFG.baseImg}${caminho}`;
export const absoluto = (caminho) => `${CFG.site}${CFG.base}${caminho}`;
export const absolutoAsset = (caminho) => `${CFG.site}${CFG.baseImg}${caminho}`;

/** O que a marca ainda não disse: aparece assim na pré-visualização (e o teste --final impede que vá para o ar). */
export const porConfirmar = (o) => `<span class="por-confirmar">[por confirmar: ${esc(o)}]</span>`;

// ——— catálogo ———
export const pecas = CATALOGO.pecas;
export const categorias = CATALOGO.categorias;
export const peca = (id) => pecas.find((p) => p.id === id);
export const categoria = (id) => categorias.find((c) => c.id === id);
export const pecasDe = (cat) => pecas.filter((p) => p.categoria === cat);
/** As mais recentes primeiro (a data da publicação de cada peça). */
export const novidades = (n = 8) => [...pecas].sort((a, b) => b.data.localeCompare(a.data)).slice(0, n);
export const destaques = () => pecas.filter((p) => p.destaque).sort((a, b) => b.data.localeCompare(a.data));
export const urlPeca = (p) => url(`/pecas/${p.id}/`);
export const urlCategoria = (c) => url(`/loja/${c.id}/`);

const euros = (n) => `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')} €`;
/** O preço: «25 €», ou o aviso enquanto a Clarisa não o confirmar. */
export function preco(p, { curto = false } = {}) {
  if (typeof p.preco === 'number') return `<span class="preco">${euros(p.preco)}</span>`;
  return `<span class="preco preco--falta">${curto ? '<span class="por-confirmar">[preço por confirmar]</span>' : porConfirmar('preço')}</span>`;
}
export const precoTexto = (p) => (typeof p.preco === 'number' ? euros(p.preco) : '');

// ——— contactos: email (pedidos), Instagram e Facebook ———
export const EMAIL = MARCA.email;
export const mailto = (assunto, corpo = '') => `mailto:${EMAIL}?subject=${encodeURIComponent(assunto)}${corpo ? `&body=${encodeURIComponent(corpo)}` : ''}`;
export const instagramUrl = () => `https://www.instagram.com/${MARCA.instagram}/`;
export const instagramDm = () => `https://ig.me/m/${MARCA.instagram}`;
export const facebookUrl = () => `https://www.facebook.com/${MARCA.facebook}/`;
export const MAIL_GERAL = () => mailto(`Olá, ${MARCA.nome}!`);
export const mailPeca = (p) => mailto(`Pergunta sobre: ${p.nome}`, `Olá Clarisa,\n\nGostava de saber mais sobre «${p.nome}» (${absoluto(`/pecas/${p.id}/`)}).\n\nObrigado/a!`);

// ——— imagens ———
/** <img> responsivo de uma imagem de media/fotos (webp nas larguras de content/imagens.json). */
export function foto(nome, { alt = '', sizes = '100vw', classe = '', prioridade = false, atributos = '' } = {}) {
  const m = IMAGENS[nome];
  if (!m) throw new Error(`Imagem desconhecida: ${nome} (correr scripts/imagens.py)`);
  const srcset = m.larguras.map((w) => `${asset(`/assets/img/${nome}-${w}.webp`)} ${w}w`).join(', ');
  const media = m.larguras.find((w) => w >= 700) || m.larguras.at(-1);
  const preguica = prioridade ? ' fetchpriority="high"' : /loading=|data-sem-preguica/.test(atributos) ? '' : ' loading="lazy"';
  return `<img${classe ? ` class="${classe}"` : ''} src="${asset(`/assets/img/${nome}-${media}.webp`)}" srcset="${srcset}" sizes="${sizes}" width="${m.w}" height="${m.h}" alt="${esc(alt)}"${preguica} decoding="async"${atributos ? ' ' + atributos.replace('data-sem-preguica', '').trim() : ''}>`;
}
export const fotoUrl = (nome, w) => {
  const m = IMAGENS[nome];
  const larg = m.larguras.find((x) => x >= w) || m.larguras.at(-1);
  return asset(`/assets/img/${nome}-${larg}.webp`);
};
export const srcsetDe = (nome) => IMAGENS[nome].larguras.map((w) => `${asset(`/assets/img/${nome}-${w}.webp`)} ${w}w`).join(', ');
export const jpgDe = (nome) => absolutoAsset(`/assets/img/${nome}-${IMAGENS[nome].larguras.at(-1)}.jpg`);
export const altPeca = (p, i = 0) => (i === 0 ? p.nome : `${p.nome}, fotografia ${i + 1}`);

// ——— o logótipo de cada proposta (SVG desenhado para ela: _cliente/ferramentas/marca.py) ———
const LOGOS = {
  a: { logo: [593, 204], 'logo-branco': [593, 204], nome: [0, 0] },
  b: { logo: [617, 174], 'logo-branco': [617, 174], nome: [0, 0], 'nome-branco': [0, 0] },
  c: { logo: [757, 131], 'logo-branco': [757, 131] },
};
export function logotipo(tipo = 'logo', { classe = 'logotipo', alt = MARCA.nome, variante = CFG.variante } = {}) {
  const [w, h] = MEDIDAS_LOGO[`${variante}-${tipo}`] || LOGOS[variante]?.[tipo] || [0, 0];
  return `<img class="${classe}" src="${asset(`/assets/marca/${variante}-${tipo}.svg`)}" width="${Math.round(w)}" height="${Math.round(h)}" alt="${esc(alt)}">`;
}
/** As medidas verdadeiras dos SVG (o viewBox), lidas dos ficheiros. */
const MEDIDAS_LOGO = (() => {
  const m = {};
  for (const v of ['a', 'b', 'c']) {
    for (const t of ['logo', 'logo-branco', 'nome', 'nome-branco', 'simbolo']) {
      try {
        const s = readFileSync(new URL(`assets/marca/${v}-${t}.svg`, raiz), 'utf8');
        const vb = s.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
        if (vb) m[`${v}-${t}`] = [Number(vb[1]), Number(vb[2])];
      } catch { /* não existe nesta proposta */ }
    }
  }
  return m;
})();

// ——— ícones (traço 1,6; caixa 24) ———
const t = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
const ICONES = {
  saco: `<path d="M5.5 8.5h13l-1 10.6a1.6 1.6 0 0 1-1.6 1.4H8.1a1.6 1.6 0 0 1-1.6-1.4z" ${t}/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" ${t}/>`,
  menu: `<path d="M4 8h16M4 16h16" ${t}/>`,
  fechar: `<path d="M6 6l12 12M18 6L6 18" ${t}/>`,
  seta: `<path d="M5 12h14M13 6l6 6-6 6" ${t}/>`,
  setaEsq: `<path d="M19 12H5M11 6l-6 6 6 6" ${t}/>`,
  direita: `<path d="M9 6l6 6-6 6" ${t}/>`,
  esquerda: `<path d="M15 6l-6 6 6 6" ${t}/>`,
  mais: `<path d="M12 5v14M5 12h14" ${t}/>`,
  menos: `<path d="M5 12h14" ${t}/>`,
  certo: `<path d="M5 12.5l4.5 4.5L19 7.5" ${t}/>`,
  lixo: `<path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7" ${t}/>`,
  email: `<rect x="3.5" y="5.5" width="17" height="13" rx="2.5" ${t}/><path d="M4.5 7l7.5 6 7.5-6" ${t}/>`,
  instagram: `<rect x="3.5" y="3.5" width="17" height="17" rx="5" ${t}/><circle cx="12" cy="12" r="4" ${t}/><circle cx="17.2" cy="6.8" r="1" fill="currentColor"/>`,
  facebook: `<path d="M14.5 8.5h2V5.2c-.4 0-1.5-.2-2.8-.2-2.8 0-4.2 1.7-4.2 4.5v2H7v3.4h2.5V21h3.4v-6.1h2.7l.4-3.4h-3.1V9.8c0-.8.4-1.3 1.6-1.3z" fill="currentColor"/>`,
  carrinha: `<path d="M3 7.5h10.5v8.5H3zM13.5 10.5h4l3 3v2.5h-7z" ${t}/><circle cx="7" cy="17.5" r="1.7" ${t}/><circle cx="17" cy="17.5" r="1.7" ${t}/>`,
  mao: `<path d="M12 20.5s-7-4.3-7-9.6A4.1 4.1 0 0 1 12 8.2a4.1 4.1 0 0 1 7 2.7c0 5.3-7 9.6-7 9.6z" ${t}/>`,
  local: `<path d="M12 20.5s6-5.6 6-10.5a6 6 0 0 0-12 0c0 4.9 6 10.5 6 10.5z" ${t}/><circle cx="12" cy="10" r="2.2" ${t}/>`,
  pincel: `<path d="M14.5 4.5l5 5-7.8 7.8-5-5z" ${t}/><path d="M6.7 12.3c-2 0-3.2 1.6-3.2 3.6 0 1.6-.6 2.6-1 3.1 3.4.6 7.2-.4 7.2-4z" ${t}/>`,
  loja: `<path d="M4 9.5l1.5-5h13L20 9.5" ${t}/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" ${t}/><path d="M5.5 12v7.5h13V12M10 19.5v-4h4v4" ${t}/>`,
  estrela: `<path d="M12 3.5l1.7 5.1 5.3.4-4.1 3.3 1.3 5.2L12 14.6l-4.2 2.9 1.3-5.2L5 9l5.3-.4z" ${t}/>`,
  copiar: `<rect x="8.5" y="8.5" width="11" height="11" rx="2" ${t}/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" ${t}/>`,
};
export const icone = (nome, classe = 'icone') => `<svg class="${classe}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${ICONES[nome]}</svg>`;
