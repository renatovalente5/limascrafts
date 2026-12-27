// Pedaços de HTML do site: o cartão de uma peça, o formulário da ficha (opções, quantidade, «Juntar ao pedido»), a
// página do pedido e o formulário das encomendas personalizadas. O site.js liga-se a estes data-*. Os textos passam
// pelo t() (as frases) e pelo tx() (os campos do catálogo), para saírem na língua da construção.
import {
  MARCA, CFG, esc, url, foto, fotoUrl, preco, precoTexto, icone, categoriaDa, maximoDe, pecasDe, urlPeca, altPeca, mailPeca, t, tx,
  esgotada, mailVoltaAFazer, PORTES, emIngles, asset,
} from './util.mjs';
import { LINHAS_DA_FICHA, letraPequena } from './conteudo.mjs';
import { BOTAO_ENCOMENDA } from '../legal-comum/index.mjs';
import { PAISES_UE } from './lib/paises.mjs';

/** A etiqueta «Peça única» (ou nada). */
export const etiquetaUnica = (p, classe = 'etiqueta') => (p.unica ? `<span class="${classe}">${t('Peça única')}</span>` : '');
/** A etiqueta do cartão: «Esgotada» numa esgotada (é o que conta), senão «Peça única» (ou nada). */
const etiquetaDoCartao = (p, classe) => (esgotada(p) ? `<span class="${classe} etiqueta--esgotada">${t('Esgotada')}</span>` : etiquetaUnica(p, classe));

/** O cartão de uma peça: a fotografia (4:5), o nome e o preço. O cartão inteiro é a ligação. */
/** Para o site.js conferir, numa página que ficou aberta, se a peça entretanto se vendeu (ou voltou a haver). */
const estadoDaPeca = (p) => ` data-id-peca="${esc(p.id)}" data-esgotada="${esgotada(p) ? 1 : 0}"`;

export function cartaoPeca(p, { classe = 'cartao', sizes = '(min-width: 1100px) 22vw, (min-width: 700px) 30vw, 46vw', prioridade = false, comCategoria = false, semPreguica = false } = {}) {
  const cat = comCategoria ? categoriaDa(p) : null;
  return `<a class="${classe}" href="${urlPeca(p)}"${estadoDaPeca(p)}>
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
  return `<form class="${classe}"${estadoDaPeca(p)} data-peca="${esc(p.id)}" data-nome="${esc(tx(p, 'nome'))}" data-unica="${p.unica ? '1' : '0'}" data-maximo="${maximo}">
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
  ${letraPequena(p)}
</form>`;
}

/** A ficha de uma esgotada, no lugar do formulário: o rótulo grande e o email «Volta a fazer?». */
export function fichaEsgotada(p, { classe = 'esgotada' } = {}) {
  return `<div class="${classe}"${estadoDaPeca(p)}>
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
 * (assets/js/portes.js).
 * COM O WORKER DAS ENCOMENDAS (CFG.api) o formulário também paga: o email, o telefone, a morada (só com envio, e o país
 * só na UE), o NIF, o meio de pagamento e os termos. Cada campo diz em quê serve no data-so (pagar, mensagem, envio,
 * ue): o site.js mostra e liga só os que servem à conta de agora. Quando o pedido não se paga no site (uma peça sem
 * peso, por exemplo), ficam o «Localidade e país» e os botões de sempre, com a frase do porquê. Sem a api, o formulário
 * é o de sempre.
 * A ARRUMAÇÃO: o formulário tem os dados (data-pedido-dados) e o resumo (data-pedido-resumo: as peças, o pagamento, o
 * total e os botões). No computador ficam lado a lado, com o resumo fixo ao descer; no telemóvel o resumo desfaz-se
 * (display: contents) e as peças sobem para cima dos dados, como antes. As peças estão dentro do formulário, por isso o
 * site.js só o esconde com o pedido vazio; com as peças todas indisponíveis, saem só os dados e o fecho. */
/** Uma marca de pagamento (o ficheiro oficial de assets/pagamentos/, ver o LEIA.md de lá); a largura e a altura são as do
 * ficheiro, só para a proporção: no CSS escolhe-se a altura. */
const MARCAS_PAG = { visa: [295, 144], mastercard: [152, 108], applepay: [166, 106], googlepay: [41, 17], mbway: [480, 234], multibanco: [416, 88] };
const marcaPag = (f, alt) => `<img src="${asset(`/assets/pagamentos/${f}.svg`)}" width="${MARCAS_PAG[f][0]}" height="${MARCAS_PAG[f][1]}" alt="${alt}">`;

export function miolosDoPedido({ classe = 'pedido' } = {}) {
  const zonas = PORTES ? PORTES.zonas : [];
  const marcada = zonas.find((z) => z.id === (emIngles() ? 'ue' : 'pt')) || zonas[0];
  const tabela = PORTES && {
    embalagem: PORTES.embalagem,
    zonas: zonas.map((z) => ({ id: z.id, nome: tx(z, 'nome'), para: tx(z, 'para'), gratis_a_partir: z.gratis_a_partir ?? null, escaloes: z.escaloes })),
  };
  const paga = Boolean(CFG.api);
  const so = (quando) => (paga ? ` data-so="${quando}"` : '');
  const local = `<label class="${classe}__meia"${so('mensagem')}><span class="rotulo">${t('Localidade e país')}</span> <input name="local" autocomplete="address-level2" placeholder="${t('Ex.: Lisboa, Portugal')}" required></label>`;
  const contacto = paga ? `
    <label class="${classe}__meia" data-so="pagar"><span class="rotulo">${t('Email')}</span> <input name="email" type="email" inputmode="email" autocomplete="email" required></label>
    <label class="${classe}__meia" data-so="pagar"><span class="rotulo">${t('Telefone')}</span> <input name="telefone" type="tel" inputmode="tel" autocomplete="tel" required></label>
    <label class="${classe}__meia" data-so="pagar"><span class="rotulo">${t('NIF')} <span class="opcional">${t('(opcional)')}</span></span> <input name="nif" inputmode="text" autocomplete="off"></label>` : '';
  const morada = paga ? `
    <label data-so="pagar envio"><span class="rotulo">${t('Morada')}</span> <input name="morada" autocomplete="street-address" required></label>
    <div class="${classe}__linha">
      <label data-so="pagar envio"><span class="rotulo">${t('Código postal')}</span> <input name="cp" autocomplete="postal-code" required></label>
      <label data-so="pagar envio"><span class="rotulo">${t('Localidade')}</span> <input name="localidade" autocomplete="address-level2" required></label>
    </div>
    <label data-so="pagar envio ue"><span class="rotulo">${t('País')}</span> <select name="pais" autocomplete="country" required>
      <option value="">${t('Escolha o país')}</option>
      ${PAISES_UE.map((p) => `<option value="${p.id}">${esc(emIngles() ? p.en : p.pt)}</option>`).join('\n      ')}
    </select></label>` : '';
  const pagamento = paga ? `
    <fieldset data-so="pagar">
      <legend>${t('Como quer pagar?')}</legend>
      <label class="escolha escolha--pagamento"><input type="radio" name="pagamento" value="cartao" checked required> <span>${t('Cartão')}</span> <span class="marcas">${marcaPag('visa', 'Visa')}${marcaPag('mastercard', 'Mastercard')}${marcaPag('applepay', 'Apple Pay')}${marcaPag('googlepay', 'Google Pay')}</span></label>
      <label class="escolha escolha--pagamento"><input type="radio" name="pagamento" value="mbway"> <span>${t('MB WAY')}</span> <span class="marcas">${marcaPag('mbway', '')}</span></label>
      <label class="escolha escolha--pagamento"><input type="radio" name="pagamento" value="multibanco"> <span>${t('Multibanco')}</span> <span class="marcas">${marcaPag('multibanco', '')}</span></label>
    </fieldset>
    <label class="escolha escolha--termos" data-so="pagar"><input type="checkbox" name="termos" required> <span>${t('Li e aceito os {termos} e a {privacidade}.')
    .replace('{termos}', `<a href="${url('/termos/')}">${t('termos e condições')}</a>`).replace('{privacidade}', `<a href="${url('/privacidade/')}">${t('política de privacidade')}</a>`)}</span></label>` : '';
  const botoes = paga ? `
    <p class="${classe}__motivo" data-pedido-motivo hidden></p>
    <p class="${classe}__aviso" data-pedido-aviso role="alert" hidden></p>
    <div class="${classe}__botoes">
      <button class="botao botao--principal" type="submit" data-pagar>${icone('seta')}<span>${t(BOTAO_ENCOMENDA)}</span></button>
      <button class="botao botao--principal" type="submit" data-enviar="email">${icone('email')}<span>${t('Enviar o pedido por email')}</span></button>
      <button class="botao botao--secundario" type="button" data-enviar="instagram">${icone('instagram')}<span>${t('Enviar pelo Instagram')}</span></button>
    </div>
    <p class="${classe}__nota" data-so="mensagem">${t('O pedido segue já escrito. Respondo com o total, os portes e a forma de pagamento; a encomenda só fica feita quando a confirmar.')}</p>` : `
    <div class="${classe}__botoes">
      <button class="botao botao--principal" type="submit" data-enviar="email">${icone('email')}<span>${t('Enviar o pedido por email')}</span></button>
      <button class="botao botao--secundario" type="button" data-enviar="instagram">${icone('instagram')}<span>${t('Enviar pelo Instagram')}</span></button>
    </div>
    <p class="${classe}__nota">${t('O pedido segue já escrito. Respondo com o total, os portes e a forma de pagamento; a encomenda só fica feita quando a confirmar.')}</p>`;
  return `<div class="${classe}" data-pedido>
  <div class="${classe}__vazio" data-pedido-vazio hidden>
    <p>${t('O pedido está vazio.')}</p>
    <a class="botao botao--principal" href="${url('/loja/')}">${t('Ver as peças')}</a>
  </div>
  <form class="${classe}__envio" data-pedido-form${paga ? ' data-pagamento' : ''}${tabela ? ` data-portes="${esc(JSON.stringify(tabela))}"` : ''} hidden>
    <div class="${classe}__dados" data-pedido-dados>
    <h2>${t('Os seus dados')}</h2>
    <label class="${classe}__meia"><span class="rotulo">${t('Nome')}</span> <input name="nome" autocomplete="name" required></label>${contacto}
    ${local}
    <fieldset class="${classe}__meia">
      <legend>${t('Entrega')}</legend>
      <label class="escolha"><input type="radio" name="entrega" value="envio" checked> ${t('Envio para a minha morada')}</label>
      <label class="escolha"><input type="radio" name="entrega" value="atelier"> ${t('Levanto no atelier, em Paderne')}</label>
    </fieldset>${zonas.length ? `
    <fieldset class="${classe}__meia" data-pedido-zonas>
      <legend>${t('Para onde?')}</legend>
      ${zonas.map((z) => `<label class="escolha"><input type="radio" name="zona" value="${esc(z.id)}"${z === marcada ? ' checked' : ''}> ${esc(tx(z, 'nome'))}</label>`).join('\n      ')}
    </fieldset>` : ''}${morada}
    <label><span class="rotulo">${t('Notas')} <span class="opcional">${t('(opcional)')}</span></span> <textarea name="notas" rows="3" placeholder="${t('Uma dedicatória, uma data, uma pergunta…')}"></textarea></label>
    </div>
    <aside class="${classe}__resumo" data-pedido-resumo>
      <h2>${t('Resumo')}</h2>
      <div class="${classe}__lista" data-pedido-lista aria-live="polite"></div>
      <div class="${classe}__fecho" data-pedido-fecho>${pagamento}
    <p class="${classe}__total" data-pedido-total></p>${botoes}
      </div>
    </aside>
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

export const pecasDaCategoria = pecasDe;
export { MARCA, precoTexto };
