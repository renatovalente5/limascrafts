// O conteúdo do site nas duas línguas: as frases, como se encomenda e as páginas legais. Os textos da lei vêm da
// legal-comum (em inglês, de src/legal-en.mjs, com a nota de que prevalece o português); o que a Clarisa ainda não
// disse aparece «[por confirmar: …]» (só na pré-visualização). A identificação NÃO vai no rodapé: Contactos, Termos e
// Privacidade. O Livro de Reclamações só no rodapé, discreto.
// Este módulo lê a língua da construção (CFG.lingua) quando é carregado: o build.mjs corre uma vez por língua.
import {
  COMO_SE_FAZ_A_ENCOMENDA, LIVRE_RESOLUCAO, SEM_LIVRE_RESOLUCAO_PERSONALIZADO, FORMULARIO_LIVRE_RESOLUCAO, textoGarantia,
  ralHtml, destinatariosHtml, direitosHtml, LIVRO_URL, livroReclamacoes,
} from '../legal-comum/index.mjs';
import { MARCA, PORTES, esc, euros, url, porConfirmar, mailto, instagramUrl, instagramDm, facebookUrl, icone, emIngles, tx } from './util.mjs';
import { termosEn, privacidadeEn } from './legal-en.mjs';

const EN = emIngles();
const e = MARCA.empresa;
const valor = (v, falta) => (typeof v === 'string' && v.trim() ? esc(v.trim()) : porConfirmar(falta));
export const emailHtml = `<a href="mailto:${esc(MARCA.email)}">${esc(MARCA.email)}</a>`;
const paragrafos = (t) => t.split('\n\n').map((x) => `<p>${esc(x)}</p>`).join('');

export const identificacao = () => (EN ? `<ul class="identificacao">
  <li><span>Name</span> ${valor(e.nome, 'name or business name of the seller')}</li>
  <li><span>Tax number (NIF)</span> ${valor(e.nif, 'tax number')}</li>
  <li><span>Address</span> ${valor(e.morada, 'address')}</li>
  <li><span>Email</span> ${emailHtml}</li>
</ul>` : `<ul class="identificacao">
  <li><span>Nome</span> ${valor(e.nome, 'nome ou firma de quem vende')}</li>
  <li><span>NIF</span> ${valor(e.nif, 'NIF')}</li>
  <li><span>Morada</span> ${valor(e.morada, 'morada')}</li>
  <li><span>Email</span> ${emailHtml}</li>
</ul>`);

export const livro = () => (EN
  ? livroReclamacoes({ variante: 'discreto', texto: 'Complaints book', lingua: 'en' })
  : livroReclamacoes({ variante: 'discreto' }));

export const LEMA = tx(MARCA, 'lema');
export const HISTORIA = tx(MARCA, 'historia');
export const ATELIER = tx(MARCA, 'atelier');
export const ENVIOS = tx(MARCA, 'envios');

// ——— A página inicial ———
export const INICIO = EN ? {
  frase: 'Plates, fish, masks and wind chimes shaped and painted one by one in my studio in Paderne.',
} : {
  frase: 'Pratos, peixes, máscaras e espanta-espíritos moldados e pintados um a um, no meu atelier em Paderne.',
};

// ——— Como se encomenda (uma frase por coisa, no sítio onde se decide) ———
export const PAGAMENTOS = MARCA.pagamentos;
export const pagamentosHtml = () => (PAGAMENTOS.length ? esc(PAGAMENTOS.join(', ')) : porConfirmar(EN ? 'payment methods' : 'formas de pagamento'));
/** Os portes numa frase, para vir a seguir a «Portes:»: o que a Clarisa escrever em marca.json («portes»), ou a regra de
 * content/portes.json — pelo peso, e grátis a partir de um valor nas zonas que o têm (Portugal continental). */
export const portesHtml = () => {
  if (MARCA.portes) return esc(MARCA.portes);
  const gratis = (PORTES ? PORTES.zonas : []).filter((z) => typeof z.gratis_a_partir === 'number')
    .map((z) => (EN ? `free ${esc(z.para_en)} from ${euros(z.gratis_a_partir)}` : `grátis a partir de ${euros(z.gratis_a_partir)} ${esc(z.para)}`));
  return [EN ? 'by the weight of the order' : 'pelo peso da encomenda', ...gratis].join('; ');
};
const comMaiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const prazoHtml = () => (MARCA.prazo ? esc(MARCA.prazo) : porConfirmar(EN ? 'delivery time' : 'prazo de envio'));

/** As duas linhas por baixo do botão da ficha de uma peça: o envio e o feito à mão. */
export const LINHAS_DA_FICHA = EN ? [
  { icone: 'carrinha', html: 'Shipping across Portugal and to Europe' },
  { icone: 'mao', html: 'Handmade: it may differ slightly from the photo' },
] : [
  { icone: 'carrinha', html: 'Envio para todo o país e para a Europa' },
  { icone: 'mao', html: 'Feita à mão: pode ter pequenas diferenças da fotografia' },
];

export const ENCOMENDAR = EN ? {
  titulo: 'How to order',
  frase: 'Choose the pieces, add them to your order and send it to me by email or on Instagram. I’ll reply with the total, the shipping costs and how to pay.',
  passos: [
    { t: 'Choose the pieces', d: 'Add the pieces you want to your order. One-of-a-kind pieces exist only once.' },
    { t: 'Send the order', d: 'By email or by message on Instagram, already written by the site.' },
    { t: 'I confirm and ship', d: 'I reply with the total and the shipping costs; once it’s paid, I pack it carefully and send it.' },
  ],
  envios: () => [
    { t: 'Where to', d: esc(ENVIOS) },
    { t: 'Shipping', d: comMaiuscula(portesHtml()) },
    { t: 'Delivery time', d: prazoHtml() },
    { t: 'Payment', d: pagamentosHtml() },
    { t: 'At the studio', d: `You can also collect your order at the studio in ${esc(ATELIER)}, by arrangement.` },
  ],
} : {
  titulo: 'Como encomendar',
  frase: 'Escolha as peças, junte-as ao pedido e envie-mo por email ou pelo Instagram. Respondo com o total, os portes e a forma de pagamento.',
  passos: [
    { t: 'Escolha as peças', d: 'Junte ao pedido as peças que quer. As peças únicas só existem uma vez.' },
    { t: 'Envie o pedido', d: 'Por email ou por mensagem no Instagram, já escrito pelo site.' },
    { t: 'Confirmo e envio', d: 'Respondo com o total e os portes; depois de pago, embalo com cuidado e envio.' },
  ],
  envios: () => [
    { t: 'Para onde', d: esc(ENVIOS) },
    { t: 'Portes', d: comMaiuscula(portesHtml()) },
    { t: 'Prazo', d: prazoHtml() },
    { t: 'Pagamento', d: pagamentosHtml() },
    { t: 'No atelier', d: `Também pode levantar a encomenda no atelier, em ${esc(ATELIER)}, combinando antes.` },
  ],
};
ENCOMENDAR.legal = () => COMO_SE_FAZ_A_ENCOMENDA({ canal: 'email', pagamentos: PAGAMENTOS, urlTermos: url('/termos/'), classe: 'passos-legais' });

// ——— Por encomenda (peças personalizadas) e lojas ———
export const POR_ENCOMENDA = EN ? {
  titulo: 'Custom orders',
  frase: 'Your ideas and my hands: nativity scenes, plates with a message, your family in clay or a soap dish for six soaps.',
  exemplos: [
    { foto: 'encomenda-presepio', t: 'A nativity that flew to France' },
    { foto: 'encomenda-coracao', t: 'A plate with a message' },
    { foto: 'encomenda-familia', t: 'Children and grandchildren, in clay' },
    { foto: 'encomenda-saboneteira', t: 'A giant soap dish' },
  ],
  lojas: {
    titulo: 'For shops',
    frase: tx(MARCA, 'revenda'),
    foto: 'loja-casinhas',
    detalhe: 'I’ve made exclusive lines for shops from the Algarve to Buçaco. Tell me what you’re looking for and I’ll send you my wholesale terms.',
  },
} : {
  titulo: 'Por encomenda',
  frase: 'As vossas ideias e as minhas mãos: presépios, pratos com mensagens, a família em barro ou uma saboneteira para seis sabonetes.',
  exemplos: [
    { foto: 'encomenda-presepio', t: 'Um presépio que voou para França' },
    { foto: 'encomenda-coracao', t: 'Um prato com uma mensagem' },
    { foto: 'encomenda-familia', t: 'Filhos e netos, em barro' },
    { foto: 'encomenda-saboneteira', t: 'Uma saboneteira gigante' },
  ],
  lojas: {
    titulo: 'Para lojas',
    frase: MARCA.revenda,
    foto: 'loja-casinhas',
    detalhe: 'Já fiz linhas exclusivas para lojas do Algarve ao Buçaco. Diga-me o que procura e mando as condições de revenda.',
  },
};
export const mailEncomendaLoja = () => (EN
  ? mailto('Wholesale: pieces for my shop', 'Hello Clarisa,\n\nI have a shop and would like to know your wholesale terms.\n\nShop:\nTown:\nPieces I’m looking for:\n\nThank you!')
  : mailto('Revenda: peças para a minha loja', 'Olá Clarisa,\n\nTenho uma loja e gostava de saber as condições de revenda.\n\nLoja:\nLocalidade:\nQue peças procuro:\n\nObrigado/a!'));

// ——— Sobre ———
export const SOBRE = {
  titulo: EN ? 'Hi, I’m Clarisa.' : 'Olá, sou a Clarisa.',
  frase: LEMA,
  texto: HISTORIA,
};

// ——— Contactos ———
export const CONTACTOS = {
  titulo: EN ? 'Contact' : 'Contactos',
  frase: EN ? 'For orders, questions about a piece or to arrange a visit to the studio.' : 'Para encomendas, dúvidas sobre uma peça ou para combinar uma visita ao atelier.',
  canais: [
    { icone: 'email', t: 'Email', d: MARCA.email, href: mailto(EN ? `Hello, ${MARCA.nome}!` : `Olá, ${MARCA.nome}!`) },
    { icone: 'instagram', t: 'Instagram', d: '@' + MARCA.instagram, href: instagramDm(), externo: true },
    { icone: 'facebook', t: 'Facebook', d: EN ? `${MARCA.facebookRecomendacoes} recommendations` : `${MARCA.facebookRecomendacoes} recomendações`, href: facebookUrl(), externo: true },
  ],
  atelier: EN ? `Studio in ${ATELIER}. Visits by arrangement.` : `Atelier em ${ATELIER}. Visitas combinadas por mensagem.`,
};
export const canalHtml = (c, classe) => `<a class="${classe}" href="${esc(c.href)}"${c.externo ? ' rel="noopener" target="_blank"' : ''}>
  <span class="${classe}__icone">${icone(c.icone)}</span>
  <span class="${classe}__texto"><strong>${esc(c.t)}</strong><span>${esc(c.d)}</span></span>
  ${icone('seta', `icone ${classe}__seta`)}
</a>`;
export const REDES = [
  { icone: 'instagram', t: 'Instagram', href: instagramUrl() },
  { icone: 'facebook', t: 'Facebook', href: facebookUrl() },
  { icone: 'email', t: 'Email', href: `mailto:${MARCA.email}` },
];
export const redesHtml = (classe = 'redes') => `<ul class="${classe}">${REDES.map((r) => `<li><a href="${esc(r.href)}"${r.href.startsWith('http') ? ' rel="noopener" target="_blank"' : ''} aria-label="${esc(r.t)}">${icone(r.icone)}</a></li>`).join('')}</ul>`;

// ——— Páginas legais (noindex e fora do mapa do site) ———
const TERMOS_PT = {
  titulo: 'Termos e condições',
  frase: 'As condições das encomendas da Limas’Crafts.',
  html: () => `
<h2>1. Quem vende</h2>
${identificacao()}
<h2>2. Como se faz a encomenda</h2>
${ENCOMENDAR.legal()}
<h2>3. Preços e pagamento</h2>
<p>Os preços incluem IVA. O total, com os portes, vem no resumo que lhe envio antes de confirmar. Formas de pagamento: ${pagamentosHtml()}.</p>
<h2>4. Entregas</h2>
<p>${esc(MARCA.envios)} Portes: ${portesHtml()}. Prazo: ${prazoHtml()}. Também pode levantar a encomenda no atelier, em Paderne, combinando antes.</p>
<h2 id="livre-resolucao">5. Direito de livre resolução</h2>
<p>${esc(LIVRE_RESOLUCAO)}</p>
<p>${esc(SEM_LIVRE_RESOLUCAO_PERSONALIZADO)}</p>
<p>Pode dizer-me por email para ${emailHtml} ou usar este formulário:</p>
<pre>${esc(FORMULARIO_LIVRE_RESOLUCAO)}</pre>
<h2>6. Garantia</h2>
${paragrafos(textoGarantia({ feitoAMao: true }))}
<h2>7. Litígios e reclamações</h2>
${ralHtml({ ambito: 'nacional' })}
<p>Pode também usar o <a href="${LIVRO_URL}" rel="noopener" target="_blank">Livro de Reclamações Eletrónico</a>.</p>`,
};

const PRIVACIDADE_PT = {
  titulo: 'Política de privacidade',
  frase: 'Que dados trato, para quê, e os seus direitos.',
  html: () => `
<h2>Quem trata os dados</h2>
${identificacao()}
<h2>Que dados e para quê</h2>
<ul>
  <li><strong>Mensagens e pedidos:</strong> o nome, o contacto e o que me escreve por email, no Instagram ou no Facebook, para responder e tratar da encomenda (12 meses).</li>
  <li><strong>Encomendas:</strong> nome, morada de entrega, contacto e NIF (se o der), para enviar e faturar a encomenda (execução do contrato e obrigações fiscais). As encomendas ficam guardadas 10 anos, como a lei fiscal obriga.</li>
  <li><strong>Este site</strong> não usa cookies nem estatísticas. O pedido fica guardado só no seu browser (armazenamento local), para não se perder de página para página; não me chega nada até o enviar.</li>
</ul>
<h2>A quem os dou</h2>
${destinatariosHtml({ alojamento: 'github-pages', email: 'google', instagram: true, facebookPage: true }, { formato: 'lista' })}
<h2>Os seus direitos</h2>
${direitosHtml({ email: MARCA.email })}`,
};

export const TERMOS = EN ? termosEn({ identificacao, emailHtml, pagamentosHtml, portesHtml, prazoHtml, envios: ENVIOS, urlTermos: url('/termos/') }) : TERMOS_PT;
export const PRIVACIDADE = EN ? privacidadeEn({ identificacao, email: MARCA.email }) : PRIVACIDADE_PT;

export const ERRO = EN ? {
  titulo: 'This page doesn’t exist.',
  frase: 'But all the pieces are still in the shop.',
} : {
  titulo: 'Esta página não existe.',
  frase: 'Mas as peças continuam todas na loja.',
};
