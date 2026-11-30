// Proposta B «Assinatura»: nasce do cartaz «Handmade with heart» da Clarisa (setembro de 2026) — o nome em letra de
// mão, verde-oliva, com um coração terracota a fazer de apóstrofo, num fundo de linho. Letra: Epilogue em tudo.
// Cabeçalho com o logótipo ao meio e o menu repartido pelos dois lados; capa com um tríptico (o vídeo das chávenas ao
// meio); loja com as categorias numa coluna à esquerda; ficha com as miniaturas numa tira vertical.
import {
  MARCA, ANO, esc, url, asset, foto, preco, icone, logotipo, categorias, pecas, pecasDe, destaques, novidades, urlCategoria,
} from './util.mjs';
import {
  INICIO, ENCOMENDAR, POR_ENCOMENDA, SOBRE, CONTACTOS, ERRO, canalHtml, redesHtml, livro, identificacao, mailEncomendaLoja,
} from './conteudo.mjs';
import { cartaoPeca, formularioPeca, fotosDaPeca, miolosDoPedido, formularioEncomenda, etiquetaUnica } from './partes.mjs';

const MENU = {
  esq: [['loja', 'Loja', '/loja/'], ['por-encomenda', 'Por encomenda', '/por-encomenda/']],
  dir: [['sobre', 'Sobre', '/sobre/'], ['contactos', 'Contactos', '/contactos/']],
};
function atual(pg, id) {
  if (pg.id === id) return pg.sub ? ' aria-current="true"' : ' aria-current="page"';
  if (id === 'loja' && pg.id === 'peca') return ' aria-current="true"';
  return '';
}

/** O coração do logótipo (o mesmo desenho do apóstrofo), para os poucos sítios onde aparece. */
const CORACAO = 'M0,0.42 C-0.62,0.02 -0.62,-0.52 -0.26,-0.58 C-0.1,-0.6 -0.01,-0.5 0,-0.36 C0.02,-0.5 0.12,-0.62 0.3,-0.58 C0.66,-0.5 0.6,0.02 0,0.42 Z';
const coracao = (classe = 'coracao') => `<svg class="${classe}" viewBox="-0.58 -0.67 1.12 1.13" width="24" height="24" aria-hidden="true" focusable="false"><path d="${CORACAO}" transform="rotate(-8)" fill="currentColor"/></svg>`;

// ——— cabeçalho: o logótipo ao meio, «Loja» e «Por encomenda» à esquerda, «Sobre» e «Contactos» à direita ———
function cabecalho(pg) {
  const lado = (qual) => `<ul class="topo__lado topo__lado--${qual}">${MENU[qual].map(([id, t, h]) => `<li><a href="${url(h)}"${atual(pg, id)}>${t}</a></li>`).join('')}</ul>`;
  return `<header class="topo">
  <div class="topo__dentro">
    <a class="topo__marca" href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('nome', { classe: 'topo__logo', alt: '' })}</a>
    <button class="topo__abrir" type="button" data-menu-abrir aria-controls="menu" aria-expanded="false" aria-label="Menu">${icone('menu', 'icone icone--abrir')}${icone('fechar', 'icone icone--fechar')}</button>
    <nav class="topo__menu" id="menu" aria-label="Principal">
      ${lado('esq')}
      ${lado('dir')}
    </nav>
    <a class="topo__pedido" href="${url('/pedido/')}" data-pedido-ligacao aria-label="O pedido">${icone('saco')}<span class="contador" data-pedido-contador hidden>0</span></a>
  </div>
</header>`;
}

// ——— rodapé (o lema não se repete na página inicial, que já o mostra assinado) ———
function rodape(pg) {
  return `<footer class="rodape">
  <div class="rodape__dentro">
    <div class="rodape__marca">
      ${logotipo('logo-branco', { classe: 'rodape__logo' })}
      ${pg.inicio ? '' : `<p class="rodape__lema">${esc(MARCA.lema)}</p>`}
      ${redesHtml('redes')}
    </div>
    <nav class="rodape__coluna" aria-labelledby="r-loja">
      <h2 id="r-loja">Loja</h2>
      <ul>${categorias.map((c) => `<li><a href="${urlCategoria(c)}">${esc(c.nome)}</a></li>`).join('')}</ul>
    </nav>
    <nav class="rodape__coluna" aria-labelledby="r-ajuda">
      <h2 id="r-ajuda">Ajuda</h2>
      <ul>
        <li><a href="${url('/como-encomendar/')}">Como encomendar</a></li>
        <li><a href="${url('/por-encomenda/')}">Por encomenda</a></li>
        <li><a href="${url('/sobre/')}">Sobre</a></li>
        <li><a href="${url('/contactos/')}">Contactos</a></li>
      </ul>
    </nav>
    <div class="rodape__coluna rodape__coluna--encomendas">
      <h2>Encomendas</h2>
      <ul class="rodape__linhas">
        <li>${icone('email')}<span>Pedidos por email ou Instagram</span></li>
        <li>${icone('carrinha')}<span>Envios para Portugal e Europa</span></li>
        <li>${icone('local')}<span>Atelier em Paderne</span></li>
      </ul>
    </div>
  </div>
  <div class="rodape__base" data-ultima-linha>
    <p class="rodape__copy">© ${ANO} ${esc(MARCA.nome)}</p>
    <p class="rodape__legais"><a href="${url('/termos/')}">Termos</a><span class="rodape__ponto" aria-hidden="true">·</span><a href="${url('/privacidade/')}">Privacidade</a><span class="rodape__ponto" aria-hidden="true">·</span>${livro()}</p>
  </div>
</footer>`;
}

/** O título das páginas simples: o título e uma frase. */
const cabeca = (titulo, frase) => `<header class="cabeca">
  <h1>${titulo}</h1>
  ${frase ? `<p>${frase}</p>` : ''}
</header>`;

// ——— início ———
const CAPA = { esq: 'folha-figueira-1', dir: 'menina-ruiva' };
/** As fotografias das categorias no início (outras que não as da capa nem as das novidades, para não repetir). */
const FOTO_TIPO = { pratos: 'prato-limoes-1', parede: 'lagarto-1', 'espanta-espiritos': 'ee-coracao-vermelho', casa: 'jarra-turquesa-1', natal: 'presepio-medalhao-1' };

function inicio() {
  const naCapa = Object.values(CAPA);
  const novas = destaques().filter((p) => !naCapa.includes(p.fotos[0])).slice(0, 4);
  return `
<section class="capa" aria-labelledby="t-capa">
  <div class="capa__texto">
    <h1 id="t-capa">Cerâmica feita com <span class="sem-quebra">coração${coracao('capa__coracao')}</span></h1>
    <p class="capa__frase">${esc(INICIO.frase).replace('espanta-espíritos', '<span class="sem-quebra">espanta-espíritos</span>')}</p>
    <div class="capa__acoes">
      <a class="botao botao--principal" href="${url('/loja/')}">Ver as peças</a>
      <a class="ligacao" href="${url('/como-encomendar/')}">Como encomendar</a>
    </div>
  </div>
  <div class="capa__triptico">
    <figure class="capa__foto">${foto(CAPA.esq, { alt: 'Folha de figueira em cerâmica, amarela e turquesa', sizes: '(min-width: 1000px) 300px, (min-width: 700px) 28vw, 34vw', prioridade: true })}</figure>
    <figure class="capa__foto capa__foto--meio"><video data-video data-src="${asset('/assets/video/chavenas.mp4')}" poster="${asset('/assets/video/chavenas.jpg')}" muted loop playsinline preload="none" width="720" height="720" aria-label="Chávenas de café de várias cores, numa parede amarela"></video></figure>
    <figure class="capa__foto">${foto(CAPA.dir, { alt: 'Prato pintado à mão com uma menina ruiva de olhos fechados', sizes: '(min-width: 1000px) 300px, (min-width: 700px) 28vw, 34vw', prioridade: true })}</figure>
  </div>
</section>

<section class="seccao inicio-tipos" aria-labelledby="t-tipos">
  <h2 id="t-tipos" class="seccao__titulo">O que faço</h2>
  <ul class="tipos">
    ${categorias.map((c) => `<li><a href="${urlCategoria(c)}"><span class="tipos__foto">${foto(FOTO_TIPO[c.id] || c.foto, { alt: '', sizes: '(min-width: 1240px) 232px, (min-width: 700px) 18vw, 40vw' })}</span><span class="tipos__nome">${esc(c.nome)}</span></a></li>`).join('\n    ')}
  </ul>
</section>

<section class="seccao novas" aria-labelledby="t-novas">
  <div class="seccao__cabeca">
    <h2 id="t-novas" class="seccao__titulo">Novidades</h2>
    <a class="ligacao" href="${url('/loja/')}">Ver todas as peças</a>
  </div>
  <div class="novas__fila">
    ${novas.map((p) => cartaoPeca(p, { sizes: '(min-width: 1240px) 292px, (min-width: 700px) 23vw, 46vw' })).join('\n    ')}
  </div>
</section>

<section class="seccao clarisa" aria-labelledby="t-clarisa">
  <figure class="clarisa__foto">${foto('pintar-caras', { alt: 'Um prato com uma cara a ser pintado à mão, em cima de jornais', sizes: '(min-width: 900px) 360px, 64vw' })}</figure>
  <div class="clarisa__texto">
    <h2 id="t-clarisa" class="clarisa__rotulo">Quem as faz</h2>
    <figure class="clarisa__citacao">
      <blockquote><p>${esc(MARCA.lema)}</p></blockquote>
      <figcaption>— Clarisa</figcaption>
    </figure>
    <a class="ligacao" href="${url('/sobre/')}">Conhecer a Clarisa</a>
  </div>
</section>

<section class="seccao faixa" aria-labelledby="t-faixa">
  <div class="faixa__dentro">
    ${foto('encomenda-coracao', { alt: '', sizes: '112px', classe: 'faixa__foto' })}
    <div class="faixa__texto">
      <h2 id="t-faixa">Por encomenda</h2>
      <p>As vossas ideias e as minhas mãos: presépios com a família, pratos com uma frase ou linhas exclusivas para lojas.</p>
    </div>
    <a class="botao botao--principal" href="${url('/por-encomenda/')}">Pedir uma peça</a>
  </div>
</section>`;
}

// ——— loja: as categorias numa coluna à esquerda (pastilhas no telemóvel) e a grelha à direita ———
function navLoja(c) {
  const item = (href, nome, n, ativo) => `<li><a href="${href}"${ativo ? ' aria-current="page"' : ''}><span class="cats__nome">${esc(nome)}</span><span class="cats__n">${n}<span class="vh"> peças</span></span></a></li>`;
  return `<nav class="cats" aria-label="Categorias da loja" data-separadores>
    <p class="cats__titulo" aria-hidden="true">Categorias</p>
    <ul class="cats__lista">
      ${item(url('/loja/'), 'Tudo', pecas.length, !c)}
      ${categorias.map((k) => item(urlCategoria(k), k.nome, pecasDe(k.id).length, c?.id === k.id)).join('\n      ')}
    </ul>
  </nav>`;
}
function painelLoja(c) {
  const lista = c ? pecasDe(c.id) : novidades(pecas.length);
  return `<div class="loja__painel" data-painel-loja>
    <header class="loja__cabeca">
      <h1>${c ? esc(c.nome) : 'Loja'}</h1>
      <p>${c ? esc(c.frase) : 'Todas as peças, das mais recentes para as mais antigas.'}</p>
    </header>
    <div class="grelha">
      ${lista.map((p, i) => cartaoPeca(p, { comCategoria: !c, prioridade: i < 3, sizes: '(min-width: 1240px) 300px, (min-width: 900px) 24vw, 46vw' })).join('\n      ')}
    </div>
  </div>`;
}
const loja = (c) => `
<div class="loja">
  ${navLoja(c)}
  ${painelLoja(c)}
</div>`;

// ——— ficha da peça: miniaturas numa tira vertical à esquerda da fotografia; a compra à direita ———
const MAIS = {
  pratos: 'Mais pratos e travessas', parede: 'Mais para a parede', 'espanta-espiritos': 'Mais espanta-espíritos',
  casa: 'Mais para a casa e a mesa', natal: 'Mais para o Natal',
};
function pecaPg(p) {
  const c = categorias.find((k) => k.id === p.categoria);
  const fs = fotosDaPeca(p, { sizes: '(min-width: 1240px) 600px, (min-width: 900px) 48vw, 100vw' });
  const outras = pecasDe(p.categoria).filter((x) => x.id !== p.id).slice(0, 4);
  const minis = fs.length > 1 ? `<div class="galeria__minis">${fs.map((f, i) => `<button type="button" data-mostra="${esc(f.nome)}" aria-current="${i === 0}" aria-label="Fotografia ${i + 1} de ${fs.length}">${f.mini}</button>`).join('')}</div>` : '';
  return `
<div class="pagina pagina--peca">
  <div class="ficha">
    <div class="galeria${fs.length > 1 ? '' : ' galeria--uma'}" data-galeria>
      ${minis}
      <div class="galeria__principal">
        ${fs.map((f, i) => `<figure data-foto-nome="${esc(f.nome)}"${i ? ' hidden' : ''}>${f.img}</figure>`).join('\n        ')}
      </div>
    </div>
    <div class="ficha__info">
      <p class="ficha__rotulo"><a href="${urlCategoria(c)}">${esc(c.nome)}</a>${etiquetaUnica(p, 'etiqueta')}</p>
      <h1>${esc(p.nome)}</h1>
      <p class="ficha__preco">${preco(p)}</p>
      <p class="ficha__frase">${esc(p.frase)}</p>
      ${formularioPeca(p)}
    </div>
  </div>
  ${outras.length ? `<section class="mais" aria-labelledby="t-mais">
    <div class="seccao__cabeca">
      <h2 id="t-mais" class="seccao__titulo">${esc(MAIS[c.id] || c.nome)}</h2>
      <a class="ligacao" href="${urlCategoria(c)}">Ver todas</a>
    </div>
    <div class="grelha grelha--4">
      ${outras.map((x) => cartaoPeca(x, { sizes: '(min-width: 1240px) 292px, (min-width: 900px) 23vw, 46vw' })).join('\n      ')}
    </div>
  </section>` : ''}
</div>`;
}

// ——— pedido ———
const pedido = () => `
<div class="pagina">
  ${cabeca('O seu pedido', 'Confirme as peças e envie-me o pedido por email ou pelo Instagram.')}
  ${miolosDoPedido()}
</div>`;

// ——— por encomenda (e lojas) ———
const porEncomenda = () => `
<div class="pagina">
  ${cabeca(esc(POR_ENCOMENDA.titulo), esc(POR_ENCOMENDA.frase))}
  <div class="encomendar">
    <ul class="exemplos">
      ${POR_ENCOMENDA.exemplos.map((x) => `<li><figure>${foto(x.foto, { alt: x.t, sizes: '(min-width: 1240px) 280px, (min-width: 900px) 22vw, 42vw' })}<figcaption>${esc(x.t)}</figcaption></figure></li>`).join('\n      ')}
    </ul>
    <section class="encomendar__caixa" aria-labelledby="t-ideia">
      <h2 id="t-ideia">Conte-me a sua ideia</h2>
      ${formularioEncomenda()}
    </section>
  </div>
  <section class="faixa__dentro lojas" id="lojas" aria-labelledby="t-lojas">
    ${foto(POR_ENCOMENDA.lojas.foto, { alt: 'Casinhas de cerâmica num pau de madeira do mar, feitas para uma loja', sizes: '112px', classe: 'faixa__foto' })}
    <div class="faixa__texto">
      <h2 id="t-lojas">${esc(POR_ENCOMENDA.lojas.titulo)}</h2>
      <p>${esc(POR_ENCOMENDA.lojas.frase)}</p>
    </div>
    <a class="botao botao--secundario" href="${esc(mailEncomendaLoja())}">${icone('email')}<span>Pedir as condições</span></a>
  </section>
</div>`;

// ——— sobre ———
const sobre = () => `
<div class="pagina">
  <div class="sobre">
    <div class="sobre__texto">
      <h1>${esc(SOBRE.titulo)}</h1>
      ${SOBRE.texto.map((t) => `<p>${esc(t)}</p>`).join('\n      ')}
      <p class="acao"><a class="botao botao--principal" href="${url('/loja/')}">Ver as peças</a></p>
    </div>
    <figure class="sobre__foto">${foto('atelier-gato', { alt: 'Um dos gatos do atelier, entre peças de barro à espera do forno', sizes: '(min-width: 900px) 420px, 80vw', prioridade: true })}</figure>
  </div>
</div>`;

// ——— como encomendar ———
const encomendar = () => `
<div class="pagina pagina--estreita">
  ${cabeca(esc(ENCOMENDAR.titulo), 'No site não se paga nada: primeiro confirmo tudo, por email ou pelo Instagram.')}
  <ol class="passos">
    ${ENCOMENDAR.passos.map((p, i) => `<li><span class="passos__n" aria-hidden="true">${i + 1}</span><strong>${esc(p.t)}</strong><p>${esc(p.d)}</p></li>`).join('\n    ')}
  </ol>
  <dl class="condicoes">
    ${ENCOMENDAR.envios().map((x) => `<div><dt>${esc(x.t)}</dt><dd>${x.d}</dd></div>`).join('\n    ')}
  </dl>
  <p class="nota">As condições completas, a livre resolução e a garantia estão nos <a href="${url('/termos/')}">termos e condições</a>.</p>
  <p class="acao"><a class="botao botao--principal" href="${url('/loja/')}">Ver as peças</a></p>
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
<div class="pagina pagina--estreita pagina--legal">
  ${cabeca(esc(L.titulo), esc(L.frase))}
  <div class="legal-texto">${L.html()}</div>
</div>`;

const erro = () => `
<div class="pagina pagina--estreita pagina--erro">
  ${cabeca(esc(ERRO.titulo), esc(ERRO.frase))}
  <p class="acao"><a class="botao botao--principal" href="${url('/loja/')}">Ir para a loja</a></p>
</div>`;

export const variante = {
  nome: 'Assinatura',
  tema: '#f6efe2',
  fontes: ['epilogue.woff2'],
  cabecalho, rodape, inicio, loja, peca: pecaPg, pedido, porEncomenda, sobre, encomendar, contactos, legal, erro,
};
