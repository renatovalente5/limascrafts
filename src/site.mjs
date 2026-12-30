// O site da Limas'Crafts (era a proposta C «Marafada», a que a Clarisa escolheu a 2 dez 2026: «mais fun»): o lado
// brincalhão dela — as caras «marafadas», as meninas sonhadoras e os gatos ajudantes. Branco, azul-petróleo na letra,
// turquesa nos botões e pormenores de coral, gengibre e sol. Logótipo: o DELA (o sol com o coração e a espiral, das
// etiquetas e do carimbo), melhorado. Letras: Alegreya (títulos; a 8 dez 2026 a Clarisa trocou a Shantell Sans, «um pouco
// infantil») + Signika (texto, preços e rótulos). Cabeçalho
// numa cápsula que flutua; na capa, as fotografias dela a passar por trás, no ecrã todo. Em português e em inglês (o
// t() e o tx()).
import {
  MARCA, CFG, ANO, esc, url, urlNaLingua, foto, proporcao, preco, icone, logotipo, categorias, categoriaDa, pecasDe, preferidas, urlCategoria,
  urlPeca, peca, altPeca, t, tx, emIngles, HTML_LANG, HREFLANG, esgotada, IMAGENS, estiloDoCirculo, colunasDoInicio,
} from './util.mjs';
import {
  INICIO, ENCOMENDAR, POR_ENCOMENDA, SOBRE, CONTACTOS, ERRO, LEMA, canalHtml, redesHtml, livro, identificacao,
} from './conteudo.mjs';
import { enquadramentoDe } from './lib/regras.mjs';
import { cartaoPeca, formularioPeca, fichaEsgotada, miolosDoPedido, formularioEncomenda, etiquetaUnica } from './partes.mjs';
import { assinatura } from './assinatura-r-digital.mjs';

const EN = emIngles();
const MENU = [
  ['loja', 'Loja', '/loja/'],
  ['por-encomenda', 'Por encomenda', '/por-encomenda/'],
  ['sobre', 'Sobre', '/sobre/'],
  ['contactos', 'Contactos', '/contactos/'],
];
const atual = (pg, id) => (pg.id === id || (id === 'loja' && pg.id === 'peca') ? ' aria-current="page"' : '');

/** A capa: as fotografias dela que passam por trás, no ecrã todo (o pedido dela a 6 dez 2026, como no
 *  estudiolazuli.pt). A 8 dez trocou-as pelas paisagens do campo de Paderne que mandou, esbatidas («Tem que ser
 *  "faded", senão depois chateiam a vista»: o CSS da .capa); nesse dia passaram umas horas as das peças, mas ela
 *  preferiu as paisagens. Só originais com mais de 1080 px de largura: no computador a fotografia é o ecrã todo. O
 *  `pos` escolhe o que fica à vista (no computador corta-se em cima e em baixo; no telemóvel, dos lados). A primeira é
 *  a que chega logo. */
const CAPA = [
  { foto: 'campo-1', pos: '50% 58%' },
  { foto: 'campo-2', pos: '50% 55%' },
  { foto: 'campo-3', pos: '50% 55%' },
  { foto: 'campo-4', pos: '50% 55%' },
  { foto: 'campo-5', pos: '50% 55%' },
];

/** A galeria do Sobre (o pedido dela a 8 dez 2026: «uma pequena galeria de fotos minhas na página de Sobre»; as
 *  fotografias são as que mandou nesse dia). Cada uma inteira, em filas da mesma altura. A ordem conta uma história:
 *  ela, o trabalho, o atelier, os gatos, Paderne. A da criança foi com o sim dela (não se vê a cara, e já está na
 *  página dela do Facebook). */
const GALERIA = [
  { foto: 'galeria-gato-ao-ombro', alt: 'A Clarisa com um gato ao ombro' },
  { foto: 'galeria-a-trabalhar-o-barro', alt: 'A Clarisa a trabalhar o barro' },
  { foto: 'galeria-a-pintar-um-prato', alt: 'As mãos da Clarisa a pintar um prato com um esqueleto de peixe' },
  { foto: 'galeria-atelier', alt: 'O atelier, com espanta-espíritos pendurados e prateleiras de peças' },
  { foto: 'galeria-banca-na-feira', alt: "A Clarisa na banca da Limas'Crafts, numa feira" },
  { foto: 'galeria-gato-e-arvores-de-natal', alt: 'Um gato deitado entre árvores de Natal de cerâmica' },
  { foto: 'galeria-a-pintar-no-atelier', alt: 'A Clarisa a pintar peças no atelier, com uma criança' },
  { foto: 'galeria-prateleiras', alt: 'Prateleiras do atelier com peças pintadas' },
  { foto: 'galeria-mascara', alt: 'A Clarisa com uma máscara à frente da cara' },
  { foto: 'galeria-o-meu-gato', alt: 'Um gato ao lado de uma peça que diz «Eu adoro o meu gato»' },
  { foto: 'galeria-gatinho-na-caixa', alt: 'Um gatinho atrás de uma caixa de peças por pintar' },
  { foto: 'galeria-gato-branco', alt: 'A Clarisa com um gato branco' },
  { foto: 'galeria-casa-lima', alt: 'Letras de cerâmica azuis: «Casa Lima»' },
  { foto: 'galeria-paderne-ao-por-do-sol', alt: 'Paderne ao pôr do sol' },
];
/** As filas da galeria têm à volta de 210 px de altura no computador e de 130 a 185 px no telemóvel (o CSS da .galeria;
 *  medido a 8 dez): cada fotografia ocupa a proporção dela vezes isso, e o `sizes` diz ao browser a versão que chega. */
const fotoDaGaleria = ({ foto: nome, alt }) => {
  const r = proporcao(nome);
  return `<li style="--r: ${r}">${foto(nome, { alt: t(alt), sizes: `(min-width: 761px) ${Math.round(r * 210)}px, ${Math.min(Math.round(r * 160), 390)}px` })}</li>`;
};

const contaPecas = (n) => (EN ? `${n} ${n === 1 ? 'piece' : 'pieces'}` : `${n} ${n === 1 ? 'peça' : 'peças'}`);

const NOME_LINGUA = { pt: 'Português', en: 'English' };

/** As duas línguas, cada uma para a mesma página nessa língua; a de agora fica marcada (na lista do cabeçalho e no
 *  menu do telemóvel). Na página de erro, o início. */
function linguas(pg, classe) {
  const agora = EN ? 'en' : 'pt';
  const caminho = pg.id === 'erro' ? '/' : pg.caminho;
  return ['pt', 'en'].map((l) => `<li><a class="${classe}" href="${urlNaLingua(caminho, l)}" hreflang="${HREFLANG[l]}" lang="${HTML_LANG[l]}" data-lingua="${l}"${l === agora ? ' aria-current="true"' : ''}>${NOME_LINGUA[l]}${l === agora ? icone('certo') : ''}</a></li>`).join('');
}

// ——— cabeçalho: a cápsula (o mesmo em todas as páginas). No computador, o menu ao meio e a língua num botão que mostra
// a de agora e abre a lista. No telemóvel, um botão abre o menu na própria cápsula, com as páginas e as línguas (o
// pedido do Renato a 7 dez 2026: nada do menu debaixo da cápsula). Abrem e fecham sem JS (<details>); o site.js fecha-os
// com Escape e com um toque fora. As três primeiras peças (.topo__borda) não se veem: são para o Safari do iPhone (ver o CSS). ———
function cabecalho(pg) {
  const itens = (classe, fim = '') => MENU.map(([id, txt, h]) => `<li><a class="${classe}" href="${url(h)}"${atual(pg, id)}>${t(txt)}${fim}</a></li>`).join('');
  return `<header class="topo">
  <i class="topo__borda topo__borda--saida" aria-hidden="true"></i><i class="topo__borda topo__borda--cima" aria-hidden="true"></i><i class="topo__borda topo__borda--baixo" aria-hidden="true"></i>
  <div class="capsula">
    <a class="capsula__marca" href="${url('/')}" aria-label="${esc(MARCA.nome)}, ${t('página inicial')}">${logotipo('logo', { classe: 'capsula__logo', alt: '' })}</a>
    <nav class="capsula__menu" aria-label="${t('Principal')}"><ul>${itens('capsula__ligacao')}</ul></nav>
    <div class="capsula__fim">
      <details class="lingua">
        <summary class="lingua__botao">${icone('globo')}<span class="vh">${t('Linguagem')}: </span><span class="lingua__codigo">${EN ? 'EN' : 'PT'}</span>${icone('baixo', 'icone lingua__seta')}</summary>
        <ul class="lingua__lista">${linguas(pg, 'lingua__opcao')}</ul>
      </details>
      <a class="capsula__pedido" href="${url('/pedido/')}" data-pedido-ligacao aria-label="${t('O pedido')}"${pg.id === 'pedido' ? ' aria-current="page"' : ''}>${icone('saco')}<span class="capsula__pedido-texto">${t('Pedido')}</span><span class="contador" data-pedido-contador hidden>0</span></a>
      <details class="menu-movel">
        <summary class="menu-movel__botao" aria-label="${t('Menu')}">${icone('menu', 'icone menu-movel__abrir')}${icone('fechar', 'icone menu-movel__fechar')}</summary>
        <div class="menu-movel__painel">
          <nav aria-label="${t('Principal')}"><ul class="menu-movel__paginas">${itens('menu-movel__ligacao', icone('direita'))}</ul></nav>
          <p class="menu-movel__titulo" id="t-linguagem">${t('Linguagem')}</p>
          <ul class="menu-movel__linguas" aria-labelledby="t-linguagem">${linguas(pg, 'menu-movel__lingua')}</ul>
        </div>
      </details>
    </div>
  </div>
</header>`;
}

// ——— rodapé: céu com a borda recortada como a aba de um prato ———
function rodape() {
  return `<footer class="rodape">
  <div class="rodape__dentro">
    <div class="rodape__marca">
      ${logotipo('logo-vertical', { classe: 'rodape__logo' })}
      <p class="rodape__lema">${esc(LEMA)}</p>
      ${redesHtml('redes')}
    </div>
    <div class="rodape__colunas">
      <nav class="rodape__coluna" aria-label="${t('Loja')}">
        <h2>${t('Loja')}</h2>
        <ul>${categorias.map((c) => `<li><a href="${urlCategoria(c)}">${esc(tx(c, 'nome'))}</a></li>`).join('')}</ul>
      </nav>
      <nav class="rodape__coluna" aria-label="${t('Ajuda')}">
        <h2>${t('Ajuda')}</h2>
        <ul>
          <li><a href="${url('/como-encomendar/')}">${t('Como encomendar')}</a></li>
          <li><a href="${url('/termos/')}#entregas">${t('Envios e devoluções')}</a></li>
          <li><a href="${url('/por-encomenda/')}">${t('Por encomenda')}</a></li>
          <li><a href="${url('/sobre/')}">${t('Sobre')}</a></li>
          <li><a href="${url('/contactos/')}">${t('Contactos')}</a></li>
        </ul>
      </nav>
      <div class="rodape__coluna">
        <h2>${t('Encomendas')}</h2>
        <ul class="rodape__linhas">
          <li>${CFG.api ? icone('saco') : icone('email')}<span>${CFG.api ? t('Pagamento no site: cartão, MB WAY ou Multibanco') : t('Pedidos por email ou Instagram')}</span></li>
          <li>${icone('carrinha')}<span>${t('Envios para Portugal e Europa')}</span></li>
          <li>${icone('local')}<span>${t('Atelier em Paderne')}</span></li>
        </ul>
      </div>
    </div>
    <div class="rodape__base" data-ultima-linha>
      <span class="rodape__copy">© ${ANO} ${esc(MARCA.nome)}</span>
      <span class="rodape__legais"><a href="${url('/termos/')}">${t('Termos')}</a><a href="${url('/privacidade/')}">${t('Privacidade')}</a>${livro()}</span>
    </div>
  </div>
  ${assinatura({ lingua: emIngles() ? 'en' : 'pt' })}
</footer>`;
}

const cabeca = (titulo, frase = '') => `<header class="cabeca">
  <h1>${titulo}</h1>
  ${frase ? `<p>${frase}</p>` : ''}
</header>`;

/** A caixa que recorta o círculo (.circulo) com a fotografia da categoria, no enquadramento dela (foco e zoom); o
 * sizes cresce com o zoom. Sem fotografia que exista (apagada, ou o nome não está nas imagens) o círculo vai vazio. */
function circuloDaCategoria(c, lado, atributos = '') {
  if (!c.foto || !IMAGENS[c.foto]) return '<span class="circulo"></span>';
  const estilo = estiloDoCirculo(c);
  const zoom = enquadramentoDe(c).zoom;
  const img = foto(c.foto, { alt: '', sizes: `${Math.ceil(lado * zoom)}px`, atributos: [atributos, estilo ? `style="${estilo}"` : ''].filter(Boolean).join(' ') });
  return `<span class="circulo">${img}</span>`;
}

/** As pastilhas redondas das categorias (fotografia + nome). Na loja levam data-separadores e o «Tudo». */
function pastilhasCategorias(atualCat, { loja = false } = {}) {
  const item = (href, nome, fotoHtml, ativo) => `<li><a class="tipo" href="${href}"${ativo ? ' aria-current="page"' : ''}><span class="tipo__foto">${fotoHtml}</span><span class="tipo__nome">${esc(nome)}</span></a></li>`;
  /* A fotografia redonda de cada categoria é a «foto» do content/categorias.json: a mesma que o painel mostra. */
  const fotoCat = (c) => circuloDaCategoria(c, 56, 'loading="eager"');
  const tudo = loja ? item(url('/loja/'), t('Tudo'), logotipo('simbolo', { classe: 'tipo__simbolo', alt: '' }), !atualCat) : '';
  return `<nav class="tipos${loja ? ' tipos--loja' : ''}" aria-label="${loja ? t('Categorias da loja') : t('Categorias')}"${loja ? ' data-separadores' : ''}>
  <ul class="tipos__fila">
    ${tudo}
    ${categorias.map((c) => item(urlCategoria(c), loja ? tx(c, 'curto') : tx(c, 'nome'), fotoCat(c), atualCat?.id === c.id)).join('\n    ')}
  </ul>
</nav>`;
}

/** As categorias no início, todas à vista e grandes (pedido da Clarisa a 11 dez 2026: «já vi pessoas a tentarem
 * encontrar as categorias»): a fotografia redonda e o nome por baixo, 3 por linha no telemóvel e as 9 numa linha no
 * computador, com o título «Categorias». A loja continua com as pastilhas (pastilhasCategorias). */
function categoriasDoInicio() {
  const item = (c) => `<li><a class="cat" href="${urlCategoria(c)}"><span class="cat__foto">${circuloDaCategoria(c, 120)}</span><span class="cat__nome">${esc(tx(c, 'nome'))}</span></a></li>`;
  return `<section class="seccao categorias" aria-labelledby="t-cats">
  <h2 id="t-cats" class="seccao__titulo categorias__titulo">${t('Categorias')}</h2>
  <ul class="cats" style="--colunas: ${colunasDoInicio(categorias.length)}">
    ${categorias.map(item).join('\n    ')}
  </ul>
</section>`;
}

/** Uma fila de cartões que desliza de lado (no computador, com uma barrinha de deslizar). */
const fila = (lista, sizes, classe = '') => `<div class="faixa${classe ? ' ' + classe : ''}">
    ${lista.map((p) => cartaoPeca(p, { sizes })).join('\n    ')}
  </div>`;

/** As palavras com hífen («espanta-espíritos», «palavras-chave») não se partem no hífen ao mudar de linha. */
const semPartirNoHifen = (html) => html.replace(/\p{L}+(?:-\p{L}+)+…?/gu, (w) => `<span class="sem-quebra">${w}</span>`);

/** A fotografia da Clarisa (a da taça, 13 dez 2026): UMA só, para o «Olá, sou Clarisa» do início e para o Sobre. Com uma em cada
 *  sítio, a nova só entrou no Sobre e ela continuou a ver a antiga no início. Para a trocar, é aqui. */
const fotoDela = (opcoes) => foto('clarisa-taca', { alt: t('A Clarisa a sorrir, atrás de uma taça de cerâmica rendilhada'), ...opcoes });

// ——— início ———
function inicio() {
  const escolhidas = preferidas(5);
  // em duas linhas (o <br>), como na proposta que a Clarisa escolheu a 8 dez 2026; «alma» é a palavra dela (os textos que reescreveu nessa noite)
  const titulo = EN ? 'Pieces with <span class="realce">soul</span>,<br> made by hand.' : 'Peças com <span class="realce">alma</span>,<br> feitas à mão.';
  // a fotografia enche a capa: deitada (computador) leva a largura do ecrã; ao alto (telemóvel), a altura × 4/5
  const fotoCapa = (x, i) => foto(x.foto, {
    alt: '', classe: i ? 'capa__foto' : 'capa__foto is-vista', sizes: '(max-aspect-ratio: 4/5) 80vh, 100vw', grande: true,
    prioridade: i === 0, atributos: `${i ? 'loading="eager" ' : ''}style="--pos: ${x.pos}"`,
  });
  return `
<section class="capa" aria-labelledby="t-capa">
  <div class="capa__fotos" data-capa-fotos aria-hidden="true">
    ${fotoCapa(CAPA[0], 0)}
    <template data-capa-mais>
      ${CAPA.slice(1).map((x, i) => fotoCapa(x, i + 1)).join('\n      ')}
    </template>
  </div>
  <div class="capa__texto">
    ${'' /* o nome da loja, para quem ouve a página e para o Google: à vista só está no logótipo, que é uma imagem */}<h1 id="t-capa"><span class="vh">${esc(MARCA.nome)}: </span>${titulo}</h1>
    <p class="capa__frase"><span class="capa__lista">${semPartirNoHifen(esc(INICIO.lista))}</span> ${esc(INICIO.frase)}</p>
    <div class="botoes">
      <a class="botao botao--principal" href="${url('/loja/')}">${t('Ver as peças')}</a>
      <a class="botao botao--secundario" href="${url('/por-encomenda/')}">${t('Por encomenda')}</a>
    </div>
  </div>
</section>

${categoriasDoInicio()}

<section class="seccao preferidas" aria-labelledby="t-pref">
  <div class="seccao__cabeca">
    <h2 id="t-pref" class="seccao__titulo">${t('As preferidas')}</h2>
    <a class="ver-tudo" href="${url('/loja/')}">${t('Ver a loja toda')} ${icone('seta')}</a>
  </div>
  ${fila(escolhidas, '(min-width: 1100px) 210px, (min-width: 761px) 19vw, 58vw', 'faixa--cinco')}
</section>

<section class="seccao ola" aria-labelledby="t-ola">
  <figure class="ola__foto">
    ${fotoDela({ sizes: '(min-width: 761px) 280px, 220px' })}
  </figure>
  <div class="ola__texto">
    <h2 id="t-ola">${esc(SOBRE.titulo)}</h2>
    <p>${t('Sou uma cidadã do mundo apaixonada pelo barro, pelas cores e pelos gatos, que são os meus ajudantes de serviço aqui, no meu atelier de Paderne.')}</p>
    <a class="ver-tudo" href="${url('/sobre/')}">${t('A minha história')} ${icone('seta')}</a>
  </div>
</section>

<section class="seccao convite" aria-labelledby="t-conv">
  <div class="convite__dentro">
    <span class="convite__foto">${foto('encomenda-coracao', { alt: '', sizes: '96px' })}</span>
    <div class="convite__texto">
      <h2 id="t-conv">${t('Tem uma ideia?')}</h2>
      <p>${t('Posso personalizar artigos ao seu gosto. Vamos criar juntos algo inesquecível!')}</p>
    </div>
    <a class="botao botao--principal" href="${url('/por-encomenda/')}">${t('Contar a minha ideia')}</a>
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
  <div class="painel__cabeca"><h2>${esc(tx(c, 'nome'))}</h2><p>${esc(tx(c, 'frase'))}</p></div>
  <div class="grelha">${l.map((p) => cartaoPeca(p, { sizes: TAMANHO_GRELHA })).join('\n')}</div>
</div>`;
  }
  return `<div class="painel" data-painel-loja>
  ${categorias.map((k) => {
    const l = pecasDe(k.id);
    return `<section class="prateleira" aria-labelledby="g-${k.id}">
    <div class="prateleira__cabeca">
      <h2 id="g-${k.id}"><a href="${urlCategoria(k)}">${esc(tx(k, 'nome'))}</a></h2>
      <span class="prateleira__conta">${contaPecas(l.length)}</span>
      <a class="ver-tudo" href="${urlCategoria(k)}">${t('Ver tudo')}<span class="vh">: ${esc(tx(k, 'nome'))}</span> ${icone('seta')}</a>
    </div>
    ${fila(l, TAMANHO_PRATELEIRA)}
  </section>`;
  }).join('\n  ')}
</div>`;
}
function loja(c) {
  return `
<div class="pagina pagina--loja">
  ${cabeca(t('Loja'), CFG.api ? t('Junte ao pedido as peças de que gostar e pague no site.') : t('Junte ao pedido as peças de que gostar e eu respondo com o total e os portes.'))}
  ${pastilhasCategorias(c, { loja: true })}
  ${painelLoja(c)}
</div>`;
}

// ——— ficha da peça ———
/** A linha das medidas, quando as há (em inglês, só com medidas_en). */
const medidas = (p) => {
  const m = EN ? p.medidas_en : p.medidas;
  return typeof m === 'string' && m.trim() ? `<p class="ficha__medidas"><span>${t('Medidas:')}</span> ${esc(m.trim())}</p>` : '';
};
function pecaPg(p) {
  const c = categoriaDa(p);
  const n = p.fotos.length;
  const grande = '(min-width: 861px) 52vw, 76vw';
  const pequena = '(min-width: 861px) 27vw, 76vw';
  const outras = pecasDe(c.id).filter((x) => x.id !== p.id);
  return `
<div class="pagina pagina--peca">
  <div class="ficha">
    <div class="ficha__fotos ficha__fotos--${n}" data-galeria data-galeria-grelha>
      ${p.fotos.map((f, i) => `<figure class="ficha__foto" data-foto-nome="${esc(f)}">${foto(f, { alt: altPeca(p, i), sizes: n === 1 || (n === 3 && i === 0) ? grande : pequena, prioridade: i === 0 })}</figure>`).join('\n      ')}
    </div>
    <div class="ficha__info">
      <div class="ficha__rotulos"><a class="ficha__categoria" href="${urlCategoria(c)}">${esc(tx(c, 'nome'))}</a>${etiquetaUnica(p, 'etiqueta')}</div>
      <h1>${esc(tx(p, 'nome'))}</h1>
      ${preco(p) ? `<p class="ficha__preco">${preco(p)}</p>` : ''}
      <p class="ficha__frase">${esc(tx(p, 'frase'))}</p>
      ${medidas(p)}
      ${esgotada(p) ? fichaEsgotada(p) : formularioPeca(p)}
    </div>
  </div>
  ${outras.length ? `<section class="seccao mais" aria-labelledby="t-mais">
    <div class="seccao__cabeca">
      <h2 id="t-mais" class="seccao__titulo">${t('Na mesma prateleira')}</h2>
      <a class="ver-tudo" href="${urlCategoria(c)}">${esc(tx(c, 'nome'))} ${icone('seta')}</a>
    </div>
    ${fila(outras, TAMANHO_PRATELEIRA)}
  </section>` : ''}
</div>`;
}

// ——— pedido ———
const pedido = () => `
<div class="pagina pagina--estreita pagina--pedido">
  ${cabeca(t('O seu pedido'), CFG.api
    ? t('Confirme as peças e os seus dados.')
    : t('Confirme as peças e envie-mo por email ou pelo Instagram; respondo com o total e os portes.'))}
  ${miolosDoPedido()}
</div>`;

// ——— a encomenda (só com o Worker das encomendas): para onde a Stripe devolve a pessoa; o site.js pergunta como está ———
const encomenda = () => `
<div class="pagina pagina--estreita">
  ${cabeca(t('A encomenda'))}
  <section class="estado-encomenda" data-encomenda aria-live="polite"><div data-encomenda-corpo></div></section>
</div>`;

// ——— por encomenda ———
const porEncomenda = () => `
<div class="pagina">
  ${cabeca(esc(POR_ENCOMENDA.titulo), esc(POR_ENCOMENDA.frase))}
  <ul class="exemplos">
    ${POR_ENCOMENDA.exemplos.map((x) => `<li><figure>${foto(x.foto, { alt: x.t, sizes: '(min-width: 761px) 22vw, 44vw' })}<figcaption>${semPartirNoHifen(esc(x.t))}</figcaption></figure></li>`).join('\n    ')}
  </ul>
  <section class="ideia" aria-labelledby="t-ideia">
    <h2 id="t-ideia">${t('Conte-me a sua ideia')}</h2>
    ${formularioEncomenda()}
  </section>
</div>`;

// ——— sobre ———
const sobre = () => `
<div class="pagina">
  <div class="sobre">
    <figure class="sobre__foto">${fotoDela({ sizes: '(min-width: 861px) 380px, 260px', prioridade: true })}</figure>
    <div class="sobre__texto">
      <h1>${esc(SOBRE.titulo)}</h1>
      <p class="sobre__entrada">${esc(SOBRE.texto[0])}</p>
      ${SOBRE.texto.slice(1).map((x) => `<p>${esc(x)}</p>`).join('\n      ')}
      <a class="botao botao--principal" href="${url('/loja/')}">${t('Ver as peças')}</a>
    </div>
  </div>
  <section class="seccao galeria" aria-labelledby="t-galeria">
    <h2 id="t-galeria" class="seccao__titulo">${t('O meu dia a dia')}</h2>
    <ul class="galeria__fotos">
      ${GALERIA.map(fotoDaGaleria).join('\n      ')}
    </ul>
  </section>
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
  <p class="nota">${t('As condições completas, a livre resolução e a garantia estão nos')} <a href="${url('/termos/')}">${t('termos e condições')}</a>.</p>
  <a class="botao botao--principal" href="${url('/loja/')}">${t('Ver as peças')}</a>
</div>`;

// ——— contactos ———
const contactos = () => `
<div class="pagina pagina--estreita">
  ${cabeca(esc(CONTACTOS.titulo), esc(CONTACTOS.frase))}
  <div class="canais">${CONTACTOS.canais.map((c) => canalHtml(c, 'canal')).join('\n')}</div>
  <p class="atelier">${icone('local')}<span>${esc(CONTACTOS.atelier)}</span></p>
  <details class="quem">
    <summary>${t('Quem vende')}</summary>
    ${identificacao()}
  </details>
</div>`;

const legal = (L) => `
<div class="pagina pagina--estreita">
  ${cabeca(esc(L.titulo), esc(L.frase))}
  <div class="legal-texto">${L.html()}</div>
</div>`;

/** A página de erro serve as duas línguas (o GitHub Pages só tem uma 404): em português, com uma linha em inglês. */
const erro = () => `
<div class="pagina pagina--estreita pagina--erro">
  <div class="erro__cara">${logotipo('simbolo', { classe: 'erro__simbolo', alt: '' })}</div>
  ${cabeca(esc(ERRO.titulo), esc(ERRO.frase))}
  <a class="botao botao--principal" href="${url('/loja/')}">${t('Ir para a loja')}</a>
  ${EN ? '' : `<p class="erro__outra" lang="en">This page doesn’t exist. <a href="${urlNaLingua('/loja/', 'en')}" hreflang="en">See the shop in English</a></p>`}
</div>`;

export const variante = {
  nome: 'Limas’Crafts',
  tema: '#ffffff',
  fontes: ['alegreya.woff2', 'signika.woff2'],
  cabecalho, rodape, inicio, loja, peca: pecaPg, pedido, encomenda, porEncomenda, sobre, encomendar, contactos, legal, erro,
};
export { peca, urlPeca };
