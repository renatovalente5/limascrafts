// Proposta C «Marafada»: o lado brincalhão da Clarisa — as caras «marafadas», as meninas sonhadoras e os gatos
// ajudantes. Branco, azul-petróleo fundo na letra, turquesa nos botões e pormenores de coral, gengibre e sol.
// Logótipo: o prato com a menina a sonhar e o nome em Shantell Sans. Letras: Shantell Sans (títulos, preços e
// rótulos) + Signika (texto). Cabeçalho numa cápsula que flutua; na capa, uma parede de pratos redondos.
import {
  MARCA, ANO, esc, url, foto, preco, icone, logotipo, categorias, pecasDe, destaques, urlCategoria, urlPeca, peca, altPeca,
} from './util.mjs';
import {
  INICIO, ENCOMENDAR, POR_ENCOMENDA, SOBRE, CONTACTOS, ERRO, canalHtml, redesHtml, livro, identificacao, mailEncomendaLoja,
} from './conteudo.mjs';
import { cartaoPeca, formularioPeca, miolosDoPedido, formularioEncomenda, etiquetaUnica } from './partes.mjs';

const MENU = [
  ['loja', 'Loja', '/loja/'],
  ['por-encomenda', 'Por encomenda', '/por-encomenda/'],
  ['sobre', 'Sobre', '/sobre/'],
  ['contactos', 'Contactos', '/contactos/'],
];
const atual = (pg, id) => (pg.id === id || (id === 'loja' && pg.id === 'peca') ? ' aria-current="page"' : '');

/** A fotografia redonda de cada categoria (nas pastilhas do início e da loja). */
const FOTO_CATEGORIA = {
  pratos: 'prato-mocho-1',
  parede: 'mascara-asdrubal-1',
  'espanta-espiritos': 'ee-cao-1',
  casa: 'casinha-laranja',
  natal: 'presepio-medalhao-1',
};

/** A parede de pratos da capa: cada prato leva à sua peça. */
const PAREDE = [
  { id: 'prato-menina-sonhadora', foto: 'menina-ruiva', alt: 'Prato «Menina sonhadora», ruiva' },
  { id: 'prato-gato', foto: 'prato-gato-1', alt: 'Prato «Eu ❤ o meu gato», com o gato ao lado' },
  { id: 'prato-boa-sorte', foto: 'prato-boa-sorte-1', alt: 'Prato «Boa sorte», com duas andorinhas' },
  { id: 'prato-limoes', foto: 'prato-limoes-1', alt: 'Prato com limões' },
  { id: 'folha-figueira', foto: 'folha-figueira-1', alt: 'Folha de figueira amarela e turquesa' },
];

const contaPecas = (n) => `${n} ${n === 1 ? 'peça' : 'peças'}`;

// ——— cabeçalho: a cápsula (o mesmo em todas as páginas) ———
function cabecalho(pg) {
  const itens = (classe) => MENU.map(([id, t, h]) => `<li><a class="${classe}" href="${url(h)}"${atual(pg, id)}>${t}</a></li>`).join('');
  return `<header class="topo">
  <div class="capsula">
    <a class="capsula__marca" href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('logo', { classe: 'capsula__logo', alt: '' })}</a>
    <nav class="capsula__menu" aria-label="Principal"><ul>${itens('capsula__ligacao')}</ul></nav>
    <a class="capsula__pedido" href="${url('/pedido/')}" data-pedido-ligacao aria-label="O pedido"${pg.id === 'pedido' ? ' aria-current="page"' : ''}>${icone('saco')}<span class="capsula__pedido-texto">Pedido</span><span class="contador" data-pedido-contador hidden>0</span></a>
  </div>
</header>
<nav class="pilulas" aria-label="Principal"><ul>${itens('pilula')}</ul></nav>`;
}

// ——— rodapé: céu com a borda recortada como a aba de um prato ———
function rodape() {
  return `<footer class="rodape">
  <div class="rodape__dentro">
    <div class="rodape__marca">
      ${logotipo('logo', { classe: 'rodape__logo' })}
      <p class="rodape__lema">${esc(MARCA.lema)}</p>
      ${redesHtml('redes')}
    </div>
    <div class="rodape__colunas">
      <nav class="rodape__coluna" aria-label="Loja">
        <h2>Loja</h2>
        <ul>${categorias.map((c) => `<li><a href="${urlCategoria(c)}">${esc(c.nome)}</a></li>`).join('')}</ul>
      </nav>
      <nav class="rodape__coluna" aria-label="Ajuda">
        <h2>Ajuda</h2>
        <ul>
          <li><a href="${url('/como-encomendar/')}">Como encomendar</a></li>
          <li><a href="${url('/por-encomenda/')}">Por encomenda</a></li>
          <li><a href="${url('/sobre/')}">Sobre</a></li>
          <li><a href="${url('/contactos/')}">Contactos</a></li>
        </ul>
      </nav>
      <div class="rodape__coluna">
        <h2>Encomendas</h2>
        <ul class="rodape__linhas">
          <li>${icone('email')}<span>Pedidos por email ou Instagram</span></li>
          <li>${icone('carrinha')}<span>Envios para Portugal e Europa</span></li>
          <li>${icone('local')}<span>Atelier em Paderne</span></li>
        </ul>
      </div>
    </div>
    <div class="rodape__base" data-ultima-linha>
      <span class="rodape__copy">© ${ANO} ${esc(MARCA.nome)}</span>
      <span class="rodape__legais"><a href="${url('/termos/')}">Termos</a><a href="${url('/privacidade/')}">Privacidade</a>${livro()}</span>
    </div>
  </div>
</footer>`;
}

const cabeca = (titulo, frase = '') => `<header class="cabeca">
  <h1>${titulo}</h1>
  ${frase ? `<p>${frase}</p>` : ''}
</header>`;

/** As pastilhas redondas das categorias (fotografia + nome). Na loja levam data-separadores e o «Tudo». */
function pastilhasCategorias(atualCat, { loja = false } = {}) {
  const item = (href, nome, fotoHtml, ativo) => `<li><a class="tipo" href="${href}"${ativo ? ' aria-current="page"' : ''}><span class="tipo__foto">${fotoHtml}</span><span class="tipo__nome">${esc(nome)}</span></a></li>`;
  const fotoCat = (c) => foto(FOTO_CATEGORIA[c.id] || c.foto, { alt: '', sizes: '56px', atributos: 'loading="eager"' });
  const tudo = loja ? item(url('/loja/'), 'Tudo', logotipo('simbolo', { classe: 'tipo__simbolo', alt: '' }), !atualCat) : '';
  return `<nav class="tipos${loja ? ' tipos--loja' : ''}" aria-label="${loja ? 'Categorias da loja' : 'Categorias'}"${loja ? ' data-separadores' : ''}>
  <ul class="tipos__fila">
    ${tudo}
    ${categorias.map((c) => item(urlCategoria(c), loja ? c.curto : c.nome, fotoCat(c), atualCat?.id === c.id)).join('\n    ')}
  </ul>
</nav>`;
}

/** Uma fila de cartões que desliza de lado (no computador, com uma barrinha de deslizar). */
const fila = (lista, sizes, classe = '') => `<div class="faixa${classe ? ' ' + classe : ''}">
    ${lista.map((p) => cartaoPeca(p, { sizes })).join('\n    ')}
  </div>`;

// ——— início ———
function inicio() {
  const naParede = PAREDE.map((x) => x.id);
  const preferidas = destaques().filter((p) => !naParede.includes(p.id)).slice(0, 5);
  return `
<section class="capa" aria-labelledby="t-capa">
  <div class="capa__texto">
    <h1 id="t-capa">Peças com <span class="realce">cara</span>, feitas à mão.</h1>
    <p class="capa__frase">${esc(INICIO.frase)}</p>
    <div class="botoes">
      <a class="botao botao--principal" href="${url('/loja/')}">Ver as peças</a>
      <a class="botao botao--secundario" href="${url('/por-encomenda/')}">Por encomenda</a>
    </div>
  </div>
  <div class="parede">
    ${PAREDE.map((x, i) => `<a class="prato prato--${i + 1}" href="${urlPeca(peca(x.id))}">${foto(x.foto, { alt: x.alt, sizes: i === 0 ? '(min-width: 901px) 260px, 150px' : '(min-width: 901px) 200px, 104px', prioridade: i === 0, atributos: i ? 'loading="eager"' : '' })}</a>`).join('\n    ')}
  </div>
</section>

${pastilhasCategorias(null)}

<section class="seccao preferidas" aria-labelledby="t-pref">
  <div class="seccao__cabeca">
    <h2 id="t-pref" class="seccao__titulo">As preferidas</h2>
    <a class="ver-tudo" href="${url('/loja/')}">Ver a loja toda ${icone('seta')}</a>
  </div>
  ${fila(preferidas, '(min-width: 1100px) 210px, (min-width: 761px) 19vw, 58vw', 'faixa--cinco')}
</section>

<section class="seccao ola" aria-labelledby="t-ola">
  <figure class="ola__foto">
    ${foto('atelier-gato', { alt: 'Um gatinho laranja a espreitar por cima de uma caixa de peças por vidrar', sizes: '(min-width: 761px) 280px, 220px' })}
    <figcaption>O ajudante de serviço</figcaption>
  </figure>
  <div class="ola__texto">
    <h2 id="t-ola">${esc(SOBRE.titulo)}</h2>
    <p>Vim da Roménia, apaixonei-me pelo barro em 2017 e hoje trabalho em Paderne com os meus gatos, que são os ajudantes de serviço.</p>
    <a class="ver-tudo" href="${url('/sobre/')}">A minha história ${icone('seta')}</a>
  </div>
</section>

<section class="seccao convite" aria-labelledby="t-conv">
  <div class="convite__dentro">
    <span class="convite__foto">${foto('encomenda-coracao', { alt: '', sizes: '96px' })}</span>
    <div class="convite__texto">
      <h2 id="t-conv">Tem uma ideia?</h2>
      <p>Faço presépios com a família, pratos com uma frase e linhas exclusivas <a href="${url('/por-encomenda/#lojas')}">para lojas</a>.</p>
    </div>
    <a class="botao botao--principal" href="${url('/por-encomenda/')}">Contar a minha ideia</a>
  </div>
</section>`;
}

// ——— loja ———
const TAMANHO_PRATELEIRA = '(min-width: 1100px) 230px, (min-width: 761px) 21vw, 44vw';
const TAMANHO_GRELHA = '(min-width: 1100px) 270px, (min-width: 761px) 23vw, 46vw';

function painelLoja(c) {
  if (c) {
    const l = pecasDe(c.id);
    return `<div class="painel" data-painel-loja>
  <div class="painel__cabeca"><h2>${esc(c.nome)}</h2><p>${esc(c.frase)}</p></div>
  <div class="grelha">${l.map((p) => cartaoPeca(p, { sizes: TAMANHO_GRELHA })).join('\n')}</div>
</div>`;
  }
  return `<div class="painel" data-painel-loja>
  ${categorias.map((k) => {
    const l = pecasDe(k.id);
    return `<section class="prateleira" aria-labelledby="g-${k.id}">
    <div class="prateleira__cabeca">
      <h2 id="g-${k.id}"><a href="${urlCategoria(k)}">${esc(k.nome)}</a></h2>
      <span class="prateleira__conta">${contaPecas(l.length)}</span>
      <a class="ver-tudo" href="${urlCategoria(k)}">Ver tudo<span class="vh">: ${esc(k.nome)}</span> ${icone('seta')}</a>
    </div>
    ${fila(l, TAMANHO_PRATELEIRA)}
  </section>`;
  }).join('\n  ')}
</div>`;
}
function loja(c) {
  return `
<div class="pagina pagina--loja">
  ${cabeca('Loja', 'Junte ao pedido as peças de que gostar e eu respondo com o total e os portes.')}
  ${pastilhasCategorias(c, { loja: true })}
  ${painelLoja(c)}
</div>`;
}

// ——— ficha da peça ———
function pecaPg(p) {
  const c = categorias.find((k) => k.id === p.categoria);
  const n = p.fotos.length;
  const grande = '(min-width: 861px) 52vw, 76vw';
  const pequena = '(min-width: 861px) 27vw, 76vw';
  const outras = pecasDe(p.categoria).filter((x) => x.id !== p.id);
  return `
<div class="pagina pagina--peca">
  <div class="ficha">
    <div class="ficha__fotos ficha__fotos--${n}" data-galeria data-galeria-grelha>
      ${p.fotos.map((f, i) => `<figure class="ficha__foto" data-foto-nome="${esc(f)}">${foto(f, { alt: altPeca(p, i), sizes: n === 1 || (n === 3 && i === 0) ? grande : pequena, prioridade: i === 0 })}</figure>`).join('\n      ')}
    </div>
    <div class="ficha__info">
      <div class="ficha__rotulos"><a class="ficha__categoria" href="${urlCategoria(c)}">${esc(c.nome)}</a>${etiquetaUnica(p, 'etiqueta')}</div>
      <h1>${esc(p.nome)}</h1>
      <p class="ficha__preco">${preco(p)}</p>
      <p class="ficha__frase">${esc(p.frase)}</p>
      ${formularioPeca(p)}
    </div>
  </div>
  ${outras.length ? `<section class="seccao mais" aria-labelledby="t-mais">
    <div class="seccao__cabeca">
      <h2 id="t-mais" class="seccao__titulo">Na mesma prateleira</h2>
      <a class="ver-tudo" href="${urlCategoria(c)}">${esc(c.nome)} ${icone('seta')}</a>
    </div>
    ${fila(outras, TAMANHO_PRATELEIRA)}
  </section>` : ''}
</div>`;
}

// ——— pedido ———
const pedido = () => `
<div class="pagina pagina--estreita">
  ${cabeca('O seu pedido', 'Confirme as peças e envie-mo por email ou pelo Instagram; respondo com o total e os portes.')}
  ${miolosDoPedido()}
</div>`;

// ——— por encomenda ———
const porEncomenda = () => `
<div class="pagina">
  ${cabeca(esc(POR_ENCOMENDA.titulo), esc(POR_ENCOMENDA.frase))}
  <ul class="exemplos">
    ${POR_ENCOMENDA.exemplos.map((x) => `<li><figure>${foto(x.foto, { alt: x.t, sizes: '(min-width: 761px) 22vw, 44vw' })}<figcaption>${esc(x.t)}</figcaption></figure></li>`).join('\n    ')}
  </ul>
  <section class="ideia" aria-labelledby="t-ideia">
    <h2 id="t-ideia">Conte-me a sua ideia</h2>
    ${formularioEncomenda()}
  </section>
  <section class="lojas" id="lojas" aria-labelledby="t-lojas">
    <span class="lojas__foto">${foto(POR_ENCOMENDA.lojas.foto, { alt: 'Três casinhas de cerâmica num pau de madeira do mar, feitas para uma loja', sizes: '(min-width: 761px) 220px, 160px' })}</span>
    <div class="lojas__texto">
      <h2 id="t-lojas">${esc(POR_ENCOMENDA.lojas.titulo)}</h2>
      <p>${esc(POR_ENCOMENDA.lojas.frase)}</p>
      <a class="botao botao--secundario" href="${esc(mailEncomendaLoja())}">${icone('loja')}<span>Pedir as condições de revenda</span></a>
    </div>
  </section>
</div>`;

// ——— sobre ———
const sobre = () => `
<div class="pagina">
  <div class="sobre">
    <figure class="sobre__foto">${foto('pintar-caras', { alt: 'Um prato com uma cara, a ser pintado em cima de jornais', sizes: '(min-width: 861px) 380px, 240px', prioridade: true })}</figure>
    <div class="sobre__texto">
      <h1>${esc(SOBRE.titulo)}</h1>
      <p class="sobre__entrada">${esc(SOBRE.texto[0])}</p>
      ${SOBRE.texto.slice(1).map((t) => `<p>${esc(t)}</p>`).join('\n      ')}
      <a class="botao botao--principal" href="${url('/loja/')}">Ver as peças</a>
    </div>
  </div>
</div>`;

// ——— como encomendar ———
const encomendar = () => `
<div class="pagina pagina--estreita">
  ${cabeca(esc(ENCOMENDAR.titulo), esc(ENCOMENDAR.frase))}
  <ol class="passos">
    ${ENCOMENDAR.passos.map((x, i) => `<li><span class="passos__n" aria-hidden="true">${i + 1}</span><div><strong>${esc(x.t)}</strong><p>${esc(x.d)}</p></div></li>`).join('\n    ')}
  </ol>
  <dl class="condicoes">
    ${ENCOMENDAR.envios().map((x) => `<div><dt>${esc(x.t)}</dt><dd>${x.d}</dd></div>`).join('\n    ')}
  </dl>
  <p class="nota">As condições completas, a livre resolução e a garantia estão nos <a href="${url('/termos/')}">termos e condições</a>.</p>
  <a class="botao botao--principal" href="${url('/loja/')}">Ver as peças</a>
</div>`;

// ——— contactos ———
const contactos = () => `
<div class="pagina pagina--estreita">
  ${cabeca(esc(CONTACTOS.titulo), esc(CONTACTOS.frase))}
  <div class="canais">${CONTACTOS.canais.map((c) => canalHtml(c, 'canal')).join('\n')}</div>
  <p class="atelier">${icone('local')}<span>${esc(CONTACTOS.atelier)}</span></p>
  <details class="quem">
    <summary>Quem vende</summary>
    ${identificacao()}
  </details>
</div>`;

const legal = (L) => `
<div class="pagina pagina--estreita">
  ${cabeca(esc(L.titulo), esc(L.frase))}
  <div class="legal-texto">${L.html()}</div>
</div>`;

const erro = () => `
<div class="pagina pagina--estreita pagina--erro">
  <div class="erro__cara">${logotipo('simbolo', { classe: 'erro__simbolo', alt: '' })}<span class="erro__zzz" aria-hidden="true">zzz</span></div>
  ${cabeca(esc(ERRO.titulo), esc(ERRO.frase))}
  <a class="botao botao--principal" href="${url('/loja/')}">Ir para a loja</a>
</div>`;

export const variante = {
  nome: 'Marafada',
  tema: '#ffffff',
  fontes: ['shantell-sans.woff2', 'signika.woff2'],
  cabecalho, rodape, inicio, loja, peca: pecaPg, pedido, porEncomenda, sobre, encomendar, contactos, legal, erro,
};
export { peca, urlPeca };
