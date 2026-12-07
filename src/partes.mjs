// Pedaços de HTML do site: o cartão de uma peça, o formulário da ficha (opções, quantidade, «Juntar ao pedido»), a
// página do pedido e o formulário das encomendas personalizadas. O site.js liga-se a estes data-*. Os textos passam
// pelo t() (as frases) e pelo tx() (os campos do catálogo), para saírem na língua da construção.
import {
  MARCA, esc, url, foto, fotoUrl, preco, precoTexto, icone, categoriaDa, maximoDe, pecasDe, urlPeca, altPeca, mailPeca, t, tx,
  esgotada, mailVoltaAFazer, PORTES, emIngles,
} from './util.mjs';
import { LINHAS_DA_FICHA, mailEncomendaLoja } from './conteudo.mjs';

/** A etiqueta «Peça única» (ou nada). */
export const etiquetaUnica = (p, classe = 'etiqueta') => (p.unica ? `<span class="${classe}">${t('Peça única')}</span>` : '');
/** A etiqueta do cartão: «Esgotada» numa esgotada (é o que conta), senão «Peça única» (ou nada). */
const etiquetaDoCartao = (p, classe) => (esgotada(p) ? `<span class="${classe} etiqueta--esgotada">${t('Esgotada')}</span>` : etiquetaUnica(p, classe));

/** O cartão de uma peça: a fotografia (4:5), o nome e o preço. O cartão inteiro é a ligação. */
export function cartaoPeca(p, { classe = 'cartao', sizes = '(min-width: 1100px) 22vw, (min-width: 700px) 30vw, 46vw', prioridade = false, comCategoria = false, semPreguica = false } = {}) {
  const cat = comCategoria ? categoriaDa(p) : null;
  return `<a class="${classe}" href="${urlPeca(p)}">
  <span class="${classe}__foto">${foto(p.fotos[0], { alt: tx(p, 'nome'), sizes, prioridade, atributos: semPreguica && !prioridade ? 'data-sem-preguica' : '' })}${etiquetaDoCartao(p, `${classe}__etiqueta etiqueta`)}</span>
  <span class="${classe}__texto">${comCategoria ? `<span class="${classe}__categoria">${esc(tx(cat, 'curto'))}</span>` : ''}<span class="${classe}__nome">${esc(tx(p, 'nome'))}</span>${preco(p, { curto: true })}</span>
</a>`;
}

/** O formulário da ficha: opções em pastilhas (com a fotografia de cada uma), quantidade e o botão. A quantidade vai
 * até ao máximo da peça (data-maximo, que o site.js respeita); quando só há uma, não há escolha. */
export function formularioPeca(p, { classe = 'compra' } = {}) {
  const op = p.opcoes;
  const opcoes = op ? `<fieldset class="${classe}__opcoes" data-opcoes>
    <legend>${esc(tx(op, 'rotulo'))}: <strong data-opcao-escolhida>${esc(tx(op.valores[0], 'rotulo'))}</strong></legend>
    <div class="${classe}__pastilhas">
      ${op.valores.map((o, i) => `<label class="pastilha"><input type="radio" name="opcao" value="${esc(o.id)}" data-rotulo="${esc(tx(o, 'rotulo'))}"${o.foto ? ` data-foto="${esc(o.foto)}"` : ''}${i === 0 ? ' checked' : ''}><span>${esc(tx(o, 'rotulo'))}</span></label>`).join('\n      ')}
    </div>
  </fieldset>` : '';
  const maximo = maximoDe(p);
  const qtd = maximo <= 1 ? '' : `<div class="${classe}__quantidade quantidade" data-quantidade>
      <button type="button" data-menos aria-label="${t('Menos uma')}">${icone('menos')}</button>
      <input type="number" name="quantidade" value="1" min="1" max="${maximo}" inputmode="numeric" aria-label="${t('Quantidade')}">
      <button type="button" data-mais aria-label="${t('Mais uma')}">${icone('mais')}</button>
    </div>`;
  return `<form class="${classe}" data-peca="${esc(p.id)}" data-nome="${esc(tx(p, 'nome'))}" data-unica="${p.unica ? '1' : '0'}" data-maximo="${maximo}">
  ${opcoes}
  <div class="${classe}__acoes">
    ${qtd}
    <button class="botao botao--principal ${classe}__botao" type="submit">${icone('saco')}<span>${t('Juntar ao pedido')}</span></button>
  </div>
  <p class="${classe}__feito" data-juntado hidden>${icone('certo')} ${t('Está no pedido.')} <a href="${url('/pedido/')}">${t('Ver o pedido')}</a></p>
  <ul class="${classe}__linhas">
    ${LINHAS_DA_FICHA.map((l) => `<li>${icone(l.icone)}<span>${l.html}</span></li>`).join('\n    ')}
  </ul>
  <p class="${classe}__pergunta"><a href="${esc(mailPeca(p))}">${icone('email')} ${t('Perguntar sobre esta peça')}</a></p>
</form>`;
}

/** A ficha de uma esgotada, no lugar do formulário: o rótulo grande e o email «Volta a fazer?». */
export function fichaEsgotada(p, { classe = 'esgotada' } = {}) {
  return `<div class="${classe}">
  <p class="${classe}__rotulo">${t('Esgotada')}</p>
  <a class="botao botao--secundario ${classe}__pergunta" href="${esc(mailVoltaAFazer(p))}">${icone('email')}<span>${t('Perguntar se volto a fazer')}</span></a>
</div>`;
}

/** As fotografias de uma peça (para as galerias das fichas): a principal e as miniaturas. */
export function fotosDaPeca(p, { sizes = '(min-width: 900px) 50vw, 100vw' } = {}) {
  return p.fotos.map((f, i) => ({
    nome: f,
    img: foto(f, { alt: altPeca(p, i), sizes, prioridade: i === 0 }),
    mini: `<img src="${fotoUrl(f, 360)}" width="120" height="150" alt="" loading="lazy" decoding="async">`,
  }));
}

/** O miolo da página do pedido (a lista enche-se pelo site.js a partir do pecas.json desta língua). Os portes por
 * peso: a escolha da zona (Portugal continental, Açores e Madeira, ou outro país da UE; no site em inglês vem marcada a
 * UE) e a tabela em data-portes (com os portes grátis de cada zona), que o site.js passa à conta de src/lib/portes.mjs
 * (assets/js/portes.js). */
export function miolosDoPedido({ classe = 'pedido' } = {}) {
  const zonas = PORTES ? PORTES.zonas : [];
  const marcada = zonas.find((z) => z.id === (emIngles() ? 'ue' : 'pt')) || zonas[0];
  const tabela = PORTES && {
    embalagem: PORTES.embalagem,
    zonas: zonas.map((z) => ({ id: z.id, nome: tx(z, 'nome'), para: tx(z, 'para'), gratis_a_partir: z.gratis_a_partir ?? null, escaloes: z.escaloes })),
  };
  return `<div class="${classe}" data-pedido>
  <div class="${classe}__lista" data-pedido-lista aria-live="polite"></div>
  <div class="${classe}__vazio" data-pedido-vazio hidden>
    <p>${t('O pedido está vazio.')}</p>
    <a class="botao botao--principal" href="${url('/loja/')}">${t('Ver as peças')}</a>
  </div>
  <form class="${classe}__envio" data-pedido-form${tabela ? ` data-portes="${esc(JSON.stringify(tabela))}"` : ''} hidden>
    <h2>${t('Os seus dados')}</h2>
    <label><span class="rotulo">${t('Nome')}</span> <input name="nome" autocomplete="name" required></label>
    <label><span class="rotulo">${t('Localidade e país')}</span> <input name="local" autocomplete="address-level2" placeholder="${t('Ex.: Lisboa, Portugal')}" required></label>
    <fieldset>
      <legend>${t('Entrega')}</legend>
      <label class="escolha"><input type="radio" name="entrega" value="envio" checked> ${t('Envio para a minha morada')}</label>
      <label class="escolha"><input type="radio" name="entrega" value="atelier"> ${t('Levanto no atelier, em Paderne')}</label>
    </fieldset>${zonas.length ? `
    <fieldset data-pedido-zonas>
      <legend>${t('Para onde?')}</legend>
      ${zonas.map((z) => `<label class="escolha"><input type="radio" name="zona" value="${esc(z.id)}"${z === marcada ? ' checked' : ''}> ${esc(tx(z, 'nome'))}</label>`).join('\n      ')}
    </fieldset>` : ''}
    <label><span class="rotulo">${t('Notas')} <span class="opcional">${t('(opcional)')}</span></span> <textarea name="notas" rows="3" placeholder="${t('Uma dedicatória, uma data, uma pergunta…')}"></textarea></label>
    <p class="${classe}__total" data-pedido-total></p>
    <div class="${classe}__botoes">
      <button class="botao botao--principal" type="submit" data-enviar="email">${icone('email')}<span>${t('Enviar o pedido por email')}</span></button>
      <button class="botao botao--secundario" type="button" data-enviar="instagram">${icone('instagram')}<span>${t('Enviar pelo Instagram')}</span></button>
    </div>
    <p class="${classe}__nota">${t('O pedido segue já escrito. Respondo com o total, os portes e a forma de pagamento; a encomenda só fica feita quando a confirmar.')}</p>
  </form>
</div>`;
}

/** O formulário das encomendas personalizadas (escreve o email). */
export function formularioEncomenda({ classe = 'encomenda' } = {}) {
  return `<form class="${classe}" data-encomenda>
  <label><span class="rotulo">${t('O que gostava que eu fizesse?')}</span> <textarea name="ideia" rows="5" required placeholder="${t('Ex.: um presépio com a família, um prato com uma frase, peixes para a parede da cozinha…')}"></textarea></label>
  <div class="${classe}__linha">
    <label><span class="rotulo">${t('Para quando?')} <span class="opcional">${t('(opcional)')}</span></span> <input name="quando" placeholder="${t('Ex.: Natal, 15 de março')}"></label>
    <label><span class="rotulo">${t('Nome')}</span> <input name="nome" autocomplete="name" required></label>
  </div>
  <button class="botao botao--principal" type="submit">${icone('email')}<span>${t('Enviar a ideia por email')}</span></button>
  <p class="${classe}__nota">${t('Se tiver fotografias ou desenhos, junte-os ao email. Respondo com o preço e o prazo.')}</p>
</form>`;
}

export const mailLoja = mailEncomendaLoja;
export const pecasDaCategoria = pecasDe;
export { MARCA, precoTexto };
