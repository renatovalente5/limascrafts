// Pedaços de HTML que as três propostas usam com a mesma estrutura (o aspeto de cada uma vem do CSS dela): o cartão
// de uma peça, o formulário da ficha (opções, quantidade, «Juntar ao pedido»), a página do pedido, o formulário das
// encomendas personalizadas e os separadores da loja. O site.js liga-se a estes data-*.
import {
  MARCA, esc, url, foto, fotoUrl, preco, precoTexto, icone, categorias, pecasDe, urlPeca, urlCategoria, altPeca, mailPeca,
} from './util.mjs';
import { LINHAS_DA_FICHA, mailEncomendaLoja } from './conteudo.mjs';

/** A etiqueta «Peça única» (ou nada). */
export const etiquetaUnica = (p, classe = 'etiqueta') => (p.unica ? `<span class="${classe}">Peça única</span>` : '');

/** O cartão de uma peça: a fotografia (4:5), o nome e o preço. O cartão inteiro é a ligação. */
export function cartaoPeca(p, { classe = 'cartao', sizes = '(min-width: 1100px) 22vw, (min-width: 700px) 30vw, 46vw', prioridade = false, comCategoria = false, semPreguica = false } = {}) {
  const cat = categorias.find((c) => c.id === p.categoria);
  return `<a class="${classe}" href="${urlPeca(p)}">
  <span class="${classe}__foto">${foto(p.fotos[0], { alt: p.nome, sizes, prioridade, atributos: semPreguica && !prioridade ? 'data-sem-preguica' : '' })}${etiquetaUnica(p, `${classe}__etiqueta etiqueta`)}</span>
  <span class="${classe}__texto">${comCategoria ? `<span class="${classe}__categoria">${esc(cat.curto)}</span>` : ''}<span class="${classe}__nome">${esc(p.nome)}</span>${preco(p, { curto: true })}</span>
</a>`;
}

/** Os separadores das categorias (mudam o painel por baixo sem saltar para o topo — o site.js trata disso). */
export function separadores(atual, { classe = 'separadores' } = {}) {
  const item = (href, nome, ativo) => `<a href="${href}"${ativo ? ' aria-current="page"' : ''}>${esc(nome)}</a>`;
  return `<nav class="${classe}" aria-label="Categorias da loja" data-separadores>
  <div class="${classe}__fila" data-separadores-fila>
    ${item(url('/loja/'), 'Tudo', !atual)}
    ${categorias.map((c) => item(urlCategoria(c), c.nome, atual?.id === c.id)).join('\n    ')}
  </div>
</nav>`;
}

/** O formulário da ficha: opções em pastilhas (com a fotografia de cada uma), quantidade e o botão. */
export function formularioPeca(p, { classe = 'compra' } = {}) {
  const op = p.opcoes;
  const opcoes = op ? `<fieldset class="${classe}__opcoes" data-opcoes>
    <legend>${esc(op.rotulo)}: <strong data-opcao-escolhida>${esc(op.valores[0].rotulo)}</strong></legend>
    <div class="${classe}__pastilhas">
      ${op.valores.map((o, i) => `<label class="pastilha"><input type="radio" name="opcao" value="${esc(o.id)}" data-rotulo="${esc(o.rotulo)}"${o.foto ? ` data-foto="${esc(o.foto)}"` : ''}${i === 0 ? ' checked' : ''}><span>${esc(o.rotulo)}</span></label>`).join('\n      ')}
    </div>
  </fieldset>` : '';
  const qtd = p.unica ? '' : `<div class="${classe}__quantidade quantidade" data-quantidade>
      <button type="button" data-menos aria-label="Menos uma">${icone('menos')}</button>
      <input type="number" name="quantidade" value="1" min="1" max="20" inputmode="numeric" aria-label="Quantidade">
      <button type="button" data-mais aria-label="Mais uma">${icone('mais')}</button>
    </div>`;
  return `<form class="${classe}" data-peca="${esc(p.id)}" data-nome="${esc(p.nome)}" data-unica="${p.unica ? '1' : '0'}">
  ${opcoes}
  <div class="${classe}__acoes">
    ${qtd}
    <button class="botao botao--principal ${classe}__botao" type="submit">${icone('saco')}<span>Juntar ao pedido</span></button>
  </div>
  <p class="${classe}__feito" data-juntado hidden>${icone('certo')} Está no pedido. <a href="${url('/pedido/')}">Ver o pedido</a></p>
  <ul class="${classe}__linhas">
    ${LINHAS_DA_FICHA.map((l) => `<li>${icone(l.icone)}<span>${l.html}</span></li>`).join('\n    ')}
  </ul>
  <p class="${classe}__pergunta"><a href="${esc(mailPeca(p))}">${icone('email')} Perguntar sobre esta peça</a></p>
</form>`;
}

/** As fotografias de uma peça (para as galerias das fichas): a principal e as miniaturas. */
export function fotosDaPeca(p, { sizes = '(min-width: 900px) 50vw, 100vw' } = {}) {
  return p.fotos.map((f, i) => ({
    nome: f,
    img: foto(f, { alt: altPeca(p, i), sizes, prioridade: i === 0 }),
    mini: `<img src="${fotoUrl(f, 360)}" width="120" height="150" alt="" loading="lazy" decoding="async">`,
  }));
}

/** O miolo da página do pedido (a lista enche-se pelo site.js a partir do pecas.json desta proposta). */
export function miolosDoPedido({ classe = 'pedido' } = {}) {
  return `<div class="${classe}" data-pedido>
  <div class="${classe}__lista" data-pedido-lista aria-live="polite"></div>
  <div class="${classe}__vazio" data-pedido-vazio hidden>
    <p>O pedido está vazio.</p>
    <a class="botao botao--principal" href="${url('/loja/')}">Ver as peças</a>
  </div>
  <form class="${classe}__envio" data-pedido-form hidden>
    <h2>Os seus dados</h2>
    <label><span class="rotulo">Nome</span> <input name="nome" autocomplete="name" required></label>
    <label><span class="rotulo">Localidade e país</span> <input name="local" autocomplete="address-level2" placeholder="Ex.: Lisboa, Portugal" required></label>
    <fieldset>
      <legend>Entrega</legend>
      <label class="escolha"><input type="radio" name="entrega" value="envio" checked> Envio para a minha morada</label>
      <label class="escolha"><input type="radio" name="entrega" value="atelier"> Levanto no atelier, em Paderne</label>
    </fieldset>
    <label><span class="rotulo">Notas <span class="opcional">(opcional)</span></span> <textarea name="notas" rows="3" placeholder="Uma dedicatória, uma data, uma pergunta…"></textarea></label>
    <p class="${classe}__total" data-pedido-total></p>
    <div class="${classe}__botoes">
      <button class="botao botao--principal" type="submit" data-enviar="email">${icone('email')}<span>Enviar o pedido por email</span></button>
      <button class="botao botao--secundario" type="button" data-enviar="instagram">${icone('instagram')}<span>Enviar pelo Instagram</span></button>
    </div>
    <p class="${classe}__nota">O pedido segue já escrito. Respondo com o total, os portes e a forma de pagamento; a encomenda só fica feita quando a confirmar.</p>
  </form>
</div>`;
}

/** O formulário das encomendas personalizadas (escreve o email). */
export function formularioEncomenda({ classe = 'encomenda' } = {}) {
  return `<form class="${classe}" data-encomenda>
  <label><span class="rotulo">O que gostava que eu fizesse?</span> <textarea name="ideia" rows="5" required placeholder="Ex.: um presépio com a família, um prato com uma frase, peixes para a parede da cozinha…"></textarea></label>
  <div class="${classe}__linha">
    <label><span class="rotulo">Para quando? <span class="opcional">(opcional)</span></span> <input name="quando" placeholder="Ex.: Natal, 15 de março"></label>
    <label><span class="rotulo">Nome</span> <input name="nome" autocomplete="name" required></label>
  </div>
  <button class="botao botao--principal" type="submit">${icone('email')}<span>Enviar a ideia por email</span></button>
  <p class="${classe}__nota">Se tiver fotografias ou desenhos, junte-os ao email. Respondo com o preço e o prazo.</p>
</form>`;
}

export const mailLoja = mailEncomendaLoja;
export const pecasDaCategoria = pecasDe;
export { MARCA, precoTexto };
