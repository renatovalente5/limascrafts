// O conteúdo que as três propostas partilham (cada uma arruma-o à sua maneira): as frases do site, como se encomenda
// e as páginas legais. Os textos da lei vêm da legal-comum; o que a Clarisa ainda não disse aparece «[por
// confirmar: …]» (só na pré-visualização). A identificação NÃO vai no rodapé: Contactos, Termos e Privacidade. O
// Livro de Reclamações só no rodapé, discreto.
import {
  COMO_SE_FAZ_A_ENCOMENDA, LIVRE_RESOLUCAO, SEM_LIVRE_RESOLUCAO_PERSONALIZADO, FORMULARIO_LIVRE_RESOLUCAO, textoGarantia,
  ralHtml, destinatariosHtml, direitosHtml, LIVRO_URL, livroReclamacoes,
} from '../legal-comum/index.mjs';
import { MARCA, esc, url, porConfirmar, mailto, instagramUrl, instagramDm, facebookUrl, icone } from './util.mjs';

const e = MARCA.empresa;
const valor = (v, falta) => (typeof v === 'string' && v.trim() ? esc(v.trim()) : porConfirmar(falta));
export const emailHtml = `<a href="mailto:${esc(MARCA.email)}">${esc(MARCA.email)}</a>`;
const paragrafos = (t) => t.split('\n\n').map((x) => `<p>${esc(x)}</p>`).join('');

export const identificacao = () => `<ul class="identificacao">
  <li><span>Nome</span> ${valor(e.nome, 'nome ou firma de quem vende')}</li>
  <li><span>NIF</span> ${valor(e.nif, 'NIF')}</li>
  <li><span>Morada</span> ${valor(e.morada, 'morada')}</li>
  <li><span>Email</span> ${emailHtml}</li>
</ul>`;

export const livro = () => livroReclamacoes({ variante: 'discreto' });

// ——— A página inicial (as frases; cada proposta arruma-as) ———
export const INICIO = {
  sobretitulo: 'Cerâmica artística · Paderne, Algarve',
  titulo: 'Feito à mão, sem pressa.',
  frase: 'Pratos, peixes, máscaras e espanta-espíritos moldados e pintados um a um, no meu atelier em Paderne.',
  assinatura: 'Clarisa Lima',
};

// ——— Como se encomenda (uma frase por coisa, no sítio onde se decide) ———
export const PAGAMENTOS = MARCA.pagamentos;
export const pagamentosHtml = () => (PAGAMENTOS.length ? esc(PAGAMENTOS.join(', ')) : porConfirmar('formas de pagamento'));
export const portesHtml = () => (MARCA.portes ? esc(MARCA.portes) : porConfirmar('portes'));
export const prazoHtml = () => (MARCA.prazo ? esc(MARCA.prazo) : porConfirmar('prazo de envio'));

/** As duas linhas por baixo do botão da ficha de uma peça: o envio e o feito à mão. */
export const LINHAS_DA_FICHA = [
  { icone: 'carrinha', html: 'Envio para todo o país e para a Europa' },
  { icone: 'mao', html: 'Feita à mão: pode ter pequenas diferenças da fotografia' },
];

export const ENCOMENDAR = {
  titulo: 'Como encomendar',
  frase: 'Escolhe as peças, junta-as ao pedido e envia-mo por email ou pelo Instagram. Respondo com o total, os portes e a forma de pagamento.',
  passos: [
    { t: 'Escolhe as peças', d: 'Junta ao pedido as peças que queres. As peças únicas só existem uma vez.' },
    { t: 'Envia o pedido', d: 'Por email ou por mensagem no Instagram, já escrito pelo site.' },
    { t: 'Confirmo e envio', d: 'Respondo com o total e os portes; depois de pago, embalo com cuidado e envio.' },
  ],
  envios: () => [
    { t: 'Para onde', d: esc(MARCA.envios) },
    { t: 'Portes', d: portesHtml() },
    { t: 'Prazo', d: prazoHtml() },
    { t: 'Pagamento', d: pagamentosHtml() },
    { t: 'No atelier', d: `Também pode levantar a encomenda no atelier, em ${esc(MARCA.atelier)}, combinando antes.` },
  ],
  legal: () => COMO_SE_FAZ_A_ENCOMENDA({ canal: 'email', pagamentos: PAGAMENTOS, urlTermos: url('/termos/'), classe: 'passos-legais' }),
};

// ——— Por encomenda (peças personalizadas) e lojas ———
export const POR_ENCOMENDA = {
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
export const mailEncomendaLoja = () => mailto('Revenda: peças para a minha loja', 'Olá Clarisa,\n\nTenho uma loja e gostava de saber as condições de revenda.\n\nLoja:\nLocalidade:\nQue peças procuro:\n\nObrigado/a!');

// ——— Sobre ———
export const SOBRE = {
  titulo: 'Olá, sou a Clarisa.',
  frase: MARCA.lema,
  texto: MARCA.historia,
  factos: [
    { t: 'Desde 2014', d: 'A fazer peças à mão; em barro desde 2017.' },
    { t: 'Paderne', d: 'O atelier fica entre Albufeira e Boliqueime.' },
    { t: 'Peça a peça', d: 'Moldada e pintada à mão, sem moldes de fábrica.' },
  ],
};

// ——— Contactos ———
export const CONTACTOS = {
  titulo: 'Contactos',
  frase: 'Para encomendas, dúvidas sobre uma peça ou para combinar uma visita ao atelier.',
  canais: [
    { icone: 'email', t: 'Email', d: MARCA.email, href: mailto(`Olá, ${MARCA.nome}!`) },
    { icone: 'instagram', t: 'Instagram', d: '@' + MARCA.instagram, href: instagramDm(), externo: true },
    { icone: 'facebook', t: 'Facebook', d: `${MARCA.facebookRecomendacoes} recomendações`, href: facebookUrl(), externo: true },
  ],
  atelier: `Atelier em ${MARCA.atelier}. Visitas combinadas por mensagem.`,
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

// ——— Páginas legais (iguais nas três; noindex e fora do mapa do site) ———
export const TERMOS = {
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

export const PRIVACIDADE = {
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

export const ERRO = {
  titulo: 'Esta página não existe.',
  frase: 'Mas as peças continuam todas na loja.',
};
