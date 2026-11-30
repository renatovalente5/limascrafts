// Proposta A «Azulejo»: branco de barro e azul-cobalto, como os azulejos e a travessa do peixe-esqueleto que ela
// pinta. Logótipo: o nome em Aleo com o peixe-esqueleto por baixo. Letras: Aleo (títulos) + Nunito Sans (texto); antes Atkinson Hyperlegible
// Next (texto). Capa com o vídeo das mãos dela a pintar um prato, num quadro com os cantos dos azulejos.
import {
  MARCA, ANO, esc, url, asset, foto, preco, icone, logotipo, categorias, pecasDe, destaques, urlCategoria, urlPeca, peca,
} from './util.mjs';
import {
  INICIO, ENCOMENDAR, POR_ENCOMENDA, SOBRE, CONTACTOS, ERRO, canalHtml, redesHtml, livro, identificacao, mailEncomendaLoja,
} from './conteudo.mjs';
import { cartaoPeca, separadores, formularioPeca, fotosDaPeca, miolosDoPedido, formularioEncomenda, etiquetaUnica } from './partes.mjs';

const MENU = [
  ['loja', 'Loja', '/loja/'],
  ['por-encomenda', 'Por encomenda', '/por-encomenda/'],
  ['sobre', 'Sobre', '/sobre/'],
  ['contactos', 'Contactos', '/contactos/'],
];
const atual = (pg, id) => (pg.id === id || (id === 'loja' && pg.id === 'peca') ? ' aria-current="page"' : '');

/** Os cantos dos azulejos dela (a cruzinha de quatro pontas), para os quadros. */
const cantos = () => ['tl', 'tr', 'bl', 'br'].map((c) => `<svg class="canto canto--${c}" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1v18M1 10h18M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`).join('');

function cabecalho(pg) {
  return `<header class="topo">
  <div class="topo__dentro">
    <a class="topo__marca" href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('logo', { classe: 'topo__logo', alt: '' })}</a>
    <nav class="topo__menu" id="menu" aria-label="Principal">
      <ul>${MENU.map(([id, t, h]) => `<li><a href="${url(h)}"${atual(pg, id)}>${t}</a></li>`).join('')}</ul>
    </nav>
    <a class="topo__pedido" href="${url('/pedido/')}" data-pedido-ligacao aria-label="O pedido">${icone('saco')}<span class="contador" data-pedido-contador hidden>0</span></a>
    <button class="topo__abrir" type="button" data-menu-abrir aria-controls="menu" aria-expanded="false" aria-label="Menu">${icone('menu', 'icone icone--abrir')}${icone('fechar', 'icone icone--fechar')}</button>
  </div>
</header>`;
}

function rodape() {
  return `<footer class="rodape">
  <div class="rodape__dentro">
    <div class="rodape__marca">
      ${logotipo('logo', { classe: 'rodape__logo' })}
      <p>${esc(MARCA.lema)}</p>
      ${redesHtml('redes')}
    </div>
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
        <li>${icone('local')}<span>Atelier em Paderne, Albufeira</span></li>
      </ul>
    </div>
  </div>
  <div class="rodape__base" data-ultima-linha>
    <span class="rodape__copy">© ${ANO} ${esc(MARCA.nome)}</span>
    <span class="rodape__legais"><a href="${url('/termos/')}">Termos</a><a href="${url('/privacidade/')}">Privacidade</a>${livro()}</span>
  </div>
</footer>`;
}

const tituloPagina = (t, frase, extra = '') => `<header class="cabeca">
  <h1>${t}</h1>
  ${frase ? `<p>${frase}</p>` : ''}
  ${extra}
</header>`;

// ——— início ———
function inicio() {
  const filas = destaques().slice(0, 10);
  return `
<section class="capa">
  <div class="capa__texto">
    <p class="capa__rotulo">${esc(INICIO.sobretitulo)}</p>
    <h1>${esc(INICIO.titulo)}</h1>
    <p class="capa__frase">${esc(INICIO.frase)}</p>
    <div class="capa__botoes">
      <a class="botao botao--principal" href="${url('/loja/')}">Ver as peças ${icone('seta')}</a>
      <a class="botao botao--secundario" href="${url('/por-encomenda/')}">Por encomenda</a>
    </div>
    <ul class="capa__confianca">
      <li>${icone('pincel')}<span>Moldado e pintado à mão</span></li>
      <li>${icone('carrinha')}<span>Envios para Portugal e Europa</span></li>
    </ul>
  </div>
  <figure class="capa__quadro">
    ${cantos()}
    <video data-video data-src="${asset('/assets/video/pintar.mp4')}" poster="${asset('/assets/video/pintar.jpg')}" muted loop playsinline preload="none" width="720" height="900" aria-label="As mãos da Clarisa a pintar um prato com um gato"></video>
    <figcaption>No atelier, a pintar um prato</figcaption>
  </figure>
</section>

<section class="seccao categorias-inicio" aria-labelledby="t-cat">
  <h2 id="t-cat" class="seccao__titulo">As peças</h2>
  <ul class="pratos">
    ${categorias.map((c) => `<li><a href="${urlCategoria(c)}"><span class="pratos__foto">${foto(c.foto, { alt: '', sizes: '160px', atributos: 'loading="eager"' })}</span><span class="pratos__nome">${esc(c.nome)}</span></a></li>`).join('\n    ')}
  </ul>
</section>

<section class="seccao novidades" aria-labelledby="t-nov" data-fila>
  <div class="seccao__cabeca">
    <h2 id="t-nov" class="seccao__titulo">Acabadas de sair do forno</h2>
    <div class="setas"><button type="button" data-fila-seta="esq" aria-label="Anteriores">${icone('esquerda')}</button><button type="button" data-fila-seta="dir" aria-label="Seguintes">${icone('direita')}</button></div>
  </div>
  <div class="fila" data-fila-faixa>
    ${filas.map((p) => cartaoPeca(p, { sizes: '(min-width: 1100px) 260px, 62vw', semPreguica: true })).join('\n    ')}
  </div>
  <a class="ligacao" href="${url('/loja/')}">Ver a loja toda ${icone('seta')}</a>
</section>

<section class="seccao encomenda-inicio" aria-labelledby="t-enc">
  <div class="encomenda-inicio__texto">
    <h2 id="t-enc">As vossas ideias e as minhas mãos.</h2>
    <p>Presépios com a família, pratos com uma frase, peixes para a parede da cozinha: faço peças por encomenda, e também linhas exclusivas para lojas.</p>
    <div class="capa__botoes">
      <a class="botao botao--principal" href="${url('/por-encomenda/')}">Pedir uma peça ${icone('seta')}</a>
      <a class="botao botao--secundario" href="${url('/por-encomenda/#lojas')}">Tenho uma loja</a>
    </div>
  </div>
  <div class="encomenda-inicio__fotos">
    <figure>${foto('encomenda-presepio', { alt: 'Presépio personalizado em barro', sizes: '(min-width: 900px) 22vw, 45vw' })}</figure>
    <figure>${foto('encomenda-coracao', { alt: 'Prato com um coração e uma frase pintada à mão', sizes: '(min-width: 900px) 22vw, 45vw' })}</figure>
  </div>
</section>

<section class="seccao sobre-inicio" aria-labelledby="t-sob">
  <figure class="sobre-inicio__foto">${foto('atelier-gato', { alt: 'Um gato laranja no atelier, entre peças por vidrar', sizes: '(min-width: 900px) 340px, 80vw' })}</figure>
  <div class="sobre-inicio__texto">
    <h2 id="t-sob">${esc(SOBRE.titulo)}</h2>
    <p>${esc(MARCA.historia[0])} Os pratos são todos diferentes e guardam a marca dos meus dedos.</p>
    <a class="ligacao" href="${url('/sobre/')}">Conhecer o atelier ${icone('seta')}</a>
  </div>
</section>`;
}

// ——— loja ———
function painelLoja(c) {
  if (c) {
    return `<div class="painel" data-painel-loja>
  <div class="painel__cabeca"><h2>${esc(c.nome)}</h2><p>${esc(c.frase)}</p></div>
  <div class="grelha">${pecasDe(c.id).map((p) => cartaoPeca(p)).join('\n')}</div>
</div>`;
  }
  return `<div class="painel" data-painel-loja>
  ${categorias.map((k) => `<section class="painel__grupo" aria-labelledby="g-${k.id}">
    <div class="painel__cabeca"><h2 id="g-${k.id}"><a href="${urlCategoria(k)}">${esc(k.nome)}</a></h2><p>${esc(k.frase)}</p></div>
    <div class="grelha">${pecasDe(k.id).map((p) => cartaoPeca(p)).join('\n')}</div>
  </section>`).join('\n  ')}
</div>`;
}
function loja(c) {
  return `
<div class="pagina pagina--loja">
  ${tituloPagina(c ? esc(c.nome) : 'Loja', c ? '' : 'Cada peça é moldada e pintada à mão em Paderne. Junte as que quiser ao pedido e envio-lhe o total com os portes.')}
  ${separadores(c)}
  ${painelLoja(c)}
</div>`;
}

// ——— ficha da peça ———
function pecaPg(p) {
  const c = categorias.find((k) => k.id === p.categoria);
  const fs = fotosDaPeca(p);
  const outras = pecasDe(p.categoria).filter((x) => x.id !== p.id).slice(0, 4);
  return `
<div class="pagina pagina--peca">
  <nav class="migalhas" aria-label="Onde está"><a href="${url('/loja/')}">Loja</a>${icone('direita')}<a href="${urlCategoria(c)}">${esc(c.nome)}</a></nav>
  <div class="ficha">
    <div class="ficha__galeria" data-galeria>
      <div class="ficha__principal">
        ${fs.map((f, i) => `<figure data-foto-nome="${esc(f.nome)}"${i ? ' hidden' : ''}>${f.img}</figure>`).join('\n        ')}
      </div>
      ${fs.length > 1 ? `<div class="ficha__minis">${fs.map((f, i) => `<button type="button" data-mostra="${esc(f.nome)}" aria-current="${i === 0}" aria-label="Fotografia ${i + 1}">${f.mini}</button>`).join('')}</div>` : ''}
    </div>
    <div class="ficha__info">
      <p class="ficha__rotulo">${esc(c.nome)}${etiquetaUnica(p, 'etiqueta')}</p>
      <h1>${esc(p.nome)}</h1>
      <p class="ficha__preco">${preco(p)}</p>
      <p class="ficha__frase">${esc(p.frase)}</p>
      ${formularioPeca(p)}
    </div>
  </div>
  ${outras.length ? `<section class="seccao mais" aria-labelledby="t-mais">
    <h2 id="t-mais" class="seccao__titulo">Também de ${esc(c.nome.toLowerCase())}</h2>
    <div class="grelha grelha--4">${outras.map((x) => cartaoPeca(x)).join('\n')}</div>
  </section>` : ''}
</div>`;
}

// ——— pedido ———
const pedido = () => `
<div class="pagina pagina--estreita">
  ${tituloPagina('O seu pedido', 'Confirme as peças e envie o pedido. Respondo com o total, os portes e a forma de pagamento.')}
  ${miolosDoPedido()}
</div>`;

// ——— por encomenda ———
const porEncomenda = () => `
<div class="pagina">
  ${tituloPagina(esc(POR_ENCOMENDA.titulo), esc(POR_ENCOMENDA.frase))}
  <ul class="exemplos">
    ${POR_ENCOMENDA.exemplos.map((x) => `<li><figure>${foto(x.foto, { alt: x.t, sizes: '(min-width: 900px) 25vw, 46vw' })}<figcaption>${esc(x.t)}</figcaption></figure></li>`).join('\n    ')}
  </ul>
  <section class="bloco bloco--form" aria-labelledby="t-ideia">
    <div class="bloco__texto">
      <h2 id="t-ideia">Conte-me a sua ideia</h2>
      <p>Escreva o que gostava, para quando, e junte fotografias ou desenhos ao email. Cada peça é feita de raiz, por isso a resposta traz o preço e o prazo.</p>
    </div>
    ${formularioEncomenda()}
  </section>
  <section class="bloco bloco--lojas" id="lojas" aria-labelledby="t-lojas">
    <figure>${foto(POR_ENCOMENDA.lojas.foto, { alt: 'Casinhas de cerâmica num pau de madeira do mar, feitas para uma loja', sizes: '(min-width: 900px) 360px, 90vw' })}</figure>
    <div class="bloco__texto">
      <h2 id="t-lojas">${esc(POR_ENCOMENDA.lojas.titulo)}</h2>
      <p>${esc(POR_ENCOMENDA.lojas.frase)} ${esc(POR_ENCOMENDA.lojas.detalhe)}</p>
      <a class="botao botao--principal" href="${esc(mailEncomendaLoja())}">${icone('loja')} Pedir as condições de revenda</a>
    </div>
  </section>
</div>`;

// ——— sobre ———
const sobre = () => `
<div class="pagina">
  <div class="sobre">
    <figure class="sobre__foto">${foto('pintar-caras', { alt: 'Um prato com uma cara a ser pintado, em cima de jornais', sizes: '(min-width: 900px) 420px, 90vw', prioridade: true })}</figure>
    <div class="sobre__texto">
      <h1>${esc(SOBRE.titulo)}</h1>
      ${SOBRE.texto.map((t) => `<p>${esc(t)}</p>`).join('\n      ')}
      <p class="sobre__lema">${esc(SOBRE.frase)}</p>
    </div>
  </div>
  <ul class="factos">
    ${SOBRE.factos.map((f) => `<li><strong>${esc(f.t)}</strong><span>${esc(f.d)}</span></li>`).join('\n    ')}
  </ul>
  <div class="tira">
    <figure>${foto('paderne', { alt: 'Paderne ao fim da tarde', sizes: '(min-width: 900px) 33vw, 90vw' })}</figure>
    <figure>${foto('folhas-outono', { alt: 'Folhas de cerâmica em cores de outono', sizes: '(min-width: 900px) 33vw, 90vw' })}</figure>
    <figure>${foto('atelier-gato', { alt: 'O gato do atelier entre peças por vidrar', sizes: '(min-width: 900px) 33vw, 90vw' })}</figure>
  </div>
</div>`;

// ——— como encomendar ———
const encomendar = () => `
<div class="pagina pagina--estreita">
  ${tituloPagina(esc(ENCOMENDAR.titulo), esc(ENCOMENDAR.frase))}
  <ol class="passos">
    ${ENCOMENDAR.passos.map((p, i) => `<li><span class="passos__n">${i + 1}</span><div><strong>${esc(p.t)}</strong><p>${esc(p.d)}</p></div></li>`).join('\n    ')}
  </ol>
  <dl class="condicoes">
    ${ENCOMENDAR.envios().map((x) => `<div><dt>${esc(x.t)}</dt><dd>${x.d}</dd></div>`).join('\n    ')}
  </dl>
  <p class="nota">As condições completas, a livre resolução e a garantia estão nos <a href="${url('/termos/')}">termos e condições</a>.</p>
</div>`;

// ——— contactos ———
const contactos = () => `
<div class="pagina pagina--estreita">
  ${tituloPagina(esc(CONTACTOS.titulo), esc(CONTACTOS.frase))}
  <div class="canais">${CONTACTOS.canais.map((c) => canalHtml(c, 'canal')).join('\n')}</div>
  <p class="atelier">${icone('local')}<span>${esc(CONTACTOS.atelier)}</span></p>
  <details class="quem">
    <summary>Quem vende</summary>
    ${identificacao()}
  </details>
</div>`;

const legal = (L) => `
<div class="pagina pagina--estreita">
  ${tituloPagina(esc(L.titulo), esc(L.frase))}
  <div class="legal-texto">${L.html()}</div>
</div>`;

const erro = () => `
<div class="pagina pagina--estreita pagina--erro">
  ${tituloPagina(esc(ERRO.titulo), esc(ERRO.frase))}
  <a class="botao botao--principal" href="${url('/loja/')}">Ir para a loja ${icone('seta')}</a>
</div>`;

export const variante = {
  nome: 'Azulejo',
  tema: '#ffffff',
  fontes: ['aleo.woff2', 'nunito-sans.woff2'],
  cabecalho, rodape, inicio, loja, peca: pecaPg, pedido, porEncomenda, sobre, encomendar, contactos, legal, erro,
};
export { peca, urlPeca };
