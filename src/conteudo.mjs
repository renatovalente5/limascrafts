// O conteúdo do site nas duas línguas: as frases, como se encomenda e as páginas legais. Os textos da lei vêm da
// legal-comum (em inglês, de src/legal-en.mjs, com a nota de que prevalece o português); o que a Clarisa ainda não
// disse aparece «[por confirmar: …]» (só na pré-visualização). A identificação NÃO vai no rodapé: Contactos, Termos e
// Privacidade. O Livro de Reclamações só no rodapé, discreto.
// Este módulo lê a língua da construção (CFG.lingua) quando é carregado: o build.mjs corre uma vez por língua.
import {
  COMO_SE_FAZ_A_ENCOMENDA, BOTAO_ENCOMENDA, LIVRE_RESOLUCAO, SEM_LIVRE_RESOLUCAO_PERSONALIZADO, FORMULARIO_LIVRE_RESOLUCAO, formularioLivreResolucao, textoGarantia,
  ralHtml, destinatariosHtml, direitosHtml, avisoDe, LIVRO_URL, livroReclamacoes,
} from '../legal-comum/index.mjs';
import { MARCA, TELEFONE_INT, CFG, PORTES, esc, euros, url, porConfirmar, mailto, instagramUrl, instagramDm, facebookUrl, icone, emIngles, tx } from './util.mjs';
import { termosEn, privacidadeEn } from './legal-en.mjs';
import { MEIOS_DE_PAGAMENTO, NOMES_DOS_PAGAMENTOS } from './lib/pagamentos.mjs';

const EN = emIngles();
// O interruptor da compra no site: com o endereço do Worker das encomendas (CFG.api) o pedido paga-se no site e os textos
// dizem-no; sem ele, são os de sempre (o pedido segue por email ou Instagram).
const PAGA = Boolean(CFG.api);
// Os três meios numa lista com «ou» antes do último («cartão (…), MB WAY ou Multibanco»), na língua da página.
const meiosPorExtenso = (l) => { const n = MEIOS_DE_PAGAMENTO.map((m) => NOMES_DOS_PAGAMENTOS[m][l]); return `${n.slice(0, -1).join(', ')} ${l === 'en' ? 'or' : 'ou'} ${n.at(-1)}`; };
const NOMES_DOS_MEIOS = meiosPorExtenso(EN ? 'en' : 'pt');
const e = MARCA.empresa;
const valor = (v, falta) => (typeof v === 'string' && v.trim() ? esc(v.trim()) : porConfirmar(falta));
export const emailHtml = `<a href="mailto:${esc(MARCA.email)}">${esc(MARCA.email)}</a>`;
// O telefone da loja (a Clarisa, 26 dez 2026), com o custo da chamada logo por baixo de cada número, como a lei manda (DL
// 59/2021, art. 3.º; a frase portuguesa é a da lei). Sem «telefone» no content/marca.json não aparece em lado nenhum.
const CUSTO_DA_CHAMADA = EN ? 'Call to a Portuguese mobile' : 'Chamada para rede móvel nacional';
const TELEFONE = EN ? 'Phone' : 'Telefone';
const telefoneLi = TELEFONE_INT ? `\n  <li><span>${TELEFONE}</span> <a href="tel:${TELEFONE_INT}">${esc(MARCA.telefone)}</a><small>${CUSTO_DA_CHAMADA}</small></li>` : '';
const paragrafos = (t) => t.split('\n\n').map((x) => `<p>${esc(x)}</p>`).join('');

export const identificacao = () => (EN ? `<ul class="identificacao">
  <li><span>Name</span> ${valor(e.nome, 'name or business name of the seller')}</li>
  <li><span>Tax number (NIF)</span> ${valor(e.nif, 'tax number')}</li>
  <li><span>Address</span> ${valor(e.morada, 'address')}</li>
  <li><span>Email</span> ${emailHtml}</li>${telefoneLi}
</ul>` : `<ul class="identificacao">
  <li><span>Nome</span> ${valor(e.nome, 'nome ou firma de quem vende')}</li>
  <li><span>NIF</span> ${valor(e.nif, 'NIF')}</li>
  <li><span>Morada</span> ${valor(e.morada, 'morada')}</li>
  <li><span>Email</span> ${emailHtml}</li>${telefoneLi}
</ul>`);

export const livro = () => (EN
  ? livroReclamacoes({ variante: 'discreto', texto: 'Complaints book', lingua: 'en' })
  : livroReclamacoes({ variante: 'discreto' }));

export const LEMA = tx(MARCA, 'lema');
export const HISTORIA = tx(MARCA, 'historia');
export const ATELIER = tx(MARCA, 'atelier');
export const ENVIOS = tx(MARCA, 'envios');

// ——— A página inicial (as frases da Clarisa, 8 dez 2026: a lista numa linha e depois a frase) ———
export const INICIO = EN ? {
  lista: 'Fish, swallows, plates, hearts, wind chimes…',
  frase: 'Here, in my small, cosy studio in Paderne, a sunny village in the Algarve, every piece is shaped by hand and painted with care and love.',
} : {
  lista: 'Peixes, andorinhas, pratos, corações, espanta-espíritos…',
  frase: 'Aqui, no meu atelier pequeno e acolhedor de Paderne, uma aldeia algarvia soalheira, cada peça é moldada à mão e pintada com cuidado e amor.',
};

// ——— Como se encomenda (uma frase por coisa, no sítio onde se decide) ———
export const PAGAMENTOS = MARCA.pagamentos;
export const pagamentosHtml = () => {
  if (PAGA) return esc(NOMES_DOS_MEIOS);
  return PAGAMENTOS.length ? esc(PAGAMENTOS.join(', ')) : porConfirmar(EN ? 'payment methods' : 'formas de pagamento');
};
/** Os portes numa frase, para vir a seguir a «Portes:»: o que a Clarisa escrever em marca.json («portes»), ou a regra de
 * content/portes.json — pelo peso, e grátis a partir de um valor nas zonas que o têm (Portugal continental). */
export const portesHtml = () => {
  if (MARCA.portes) return esc(MARCA.portes);
  const gratis = (PORTES ? PORTES.zonas : []).filter((z) => typeof z.gratis_a_partir === 'number')
    .map((z) => (EN ? `free ${esc(z.para_en)} from ${euros(z.gratis_a_partir)}` : `grátis a partir de ${euros(z.gratis_a_partir)} ${esc(z.para)}`));
  return [EN ? 'by the weight of the order' : 'pelo peso da encomenda', ...gratis].join('; ');
};
const comMaiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const prazoHtml = () => (MARCA.prazo ? esc(tx(MARCA, 'prazo')) : porConfirmar(EN ? 'delivery time' : 'prazo de envio'));

/** As duas linhas por baixo do botão da ficha de uma peça: o envio e o feito à mão. Uma peça única é a da fotografia: só
 *  as outras, que se voltam a fazer, podem sair com pequenas diferenças. */
export const linhasDaFicha = (p) => (EN ? [
  { icone: 'carrinha', html: 'Shipping across Portugal and to Europe' },
  { icone: 'mao', html: p.unica ? 'Handmade' : 'Handmade: it may differ slightly from the photo' },
] : [
  { icone: 'carrinha', html: 'Envio para todo o país e para a Europa' },
  { icone: 'mao', html: p.unica ? 'Feita à mão' : 'Feita à mão: pode ter pequenas diferenças da fotografia' },
]);

// ——— Em letra pequena, no fim da ficha (27 dez 2026): os 14 dias para desistir (DL 24/2014, art. 4.º), quem faz a peça,
// com a morada e o email, e o aviso de segurança das que levam chama ou incenso e das que são para o quarto de uma criança
// (Regulamento (UE) 2023/988, art. 19.º). O aviso segue a categoria e as palavras da Clarisa: uma peça nova já o traz.
/** As chaves dos avisos da legal-comum que uma peça pede; [] se nenhuma. */
export function avisosDaPeca(p) {
  const t = `${p.nome || ''} ${p.frase || ''}`;
  const chama = (p.categorias || []).includes('casticais') || /casti[çc]a(l|is)\b|queimador|suporte para (uma )?velas?\b/i.test(t);
  const incenso = !chama && ((p.categorias || []).includes('incenso') || /\bincenso/i.test(t));
  return [chama && 'chama', incenso && 'incenso', /\bcrianças?\b/i.test(t) && 'decoracao-infantil'].filter(Boolean);
}
/** Um relógio traz pilha: diz-se onde se entregam quando já não servirem (DL 152-D/2017). */
const PILHA = /\bpilhas?\b/i;
export function letraPequena(p) {
  const avisos = avisosDaPeca(p);
  const quem = [esc(MARCA.nome), valor(e.morada, EN ? 'address' : 'morada'), esc(MARCA.email)].join(' · ');
  const devolver = url('/termos/#livre-resolucao');
  return `<div class="compra__letra">
    <p>${EN ? `You have 14 days to withdraw from the purchase. <a href="${devolver}">Learn more</a>` : `Tem 14 dias para desistir da compra. <a href="${devolver}">Saber mais</a>`}</p>
    <p>${EN ? 'Made by:' : 'Peça feita por:'} ${quem}</p>${avisos.length ? `
    <p><strong>${EN ? 'Warning:' : 'Atenção:'}</strong> ${esc(avisoDe(avisos, { lingua: EN ? 'en' : 'pt' }))}</p>` : ''}${PILHA.test(p.frase || '') ? `
    <p>${EN ? 'When the clock or the battery no longer works, take it to a collection point, not to the household waste.' : 'Quando o relógio ou a pilha já não servirem, entregue-os num ponto de recolha: não vão para o lixo comum.'}</p>` : ''}
  </div>`;
}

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
    { t: 'Delivery time', d: comMaiuscula(prazoHtml()) },
    { t: 'Payment', d: PAGA ? comMaiuscula(pagamentosHtml()) : pagamentosHtml() },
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
    { t: 'Prazo', d: comMaiuscula(prazoHtml()) },
    { t: 'Pagamento', d: PAGA ? comMaiuscula(pagamentosHtml()) : pagamentosHtml() },
    { t: 'No atelier', d: `Também pode levantar a encomenda no atelier, em ${esc(ATELIER)}, combinando antes.` },
  ],
};
// Com a compra no site, o «Como encomendar» diz que se escolhe, se paga e que ela embala (R44, 10 dez 2026).
if (PAGA) {
  Object.assign(ENCOMENDAR, EN ? {
    frase: 'Choose the pieces, add them to your order and pay on the site. Then I pack it carefully and send it.',
    passos: [
      { t: 'Choose the pieces', d: 'Add the pieces you want to your order. One-of-a-kind pieces exist only once.' },
      { t: 'Pay on the site', d: 'By card, MB WAY or Multibanco. I’ll email you a summary straight away.' },
      { t: 'I pack and ship', d: 'I pack it carefully and send it. If you choose to collect it at the studio, I’ll arrange the day with you.' },
    ],
  } : {
    frase: 'Escolha as peças, junte-as ao pedido e pague no site. Depois embalo com cuidado e envio.',
    passos: [
      { t: 'Escolha as peças', d: 'Junte ao pedido as peças que quer. As peças únicas só existem uma vez.' },
      { t: 'Pague no site', d: 'Com cartão, MB WAY ou Multibanco. Mando-lhe logo um email com o resumo.' },
      { t: 'Embalo e envio', d: 'Embalo com cuidado e envio. Se escolher levantar no atelier, combino consigo o dia.' },
    ],
  });
}
// A Clarisa trabalha sozinha e o site trata o cliente por «você»; os textos da legal-comum falam por «nós» e têm dois
// «tu» («Diz-nos», «vê»). Ela reparou na mistura a 8 dez 2026. Troca-se frase a frase e, se a legal-comum mudar uma
// destas frases, a construção pára aqui em vez de voltar a misturar sem ninguém dar por isso.
const naVozDela = (texto, trocas) => trocas.reduce((r, [de, para]) => {
  if (!r.includes(de)) throw new Error(`legal-comum: já não há «${de}» para trocar por «${para}» (ver naVozDela)`);
  return r.split(de).join(para);
}, texto);
// Os passos da legal-comum com os emails como são (worker/encomendas/email.js): sem anexos, a confirmação chega quando o
// pagamento é confirmado, com o resumo, a frase dos 14 dias e a ligação para os Termos (como na Chama & Calma).
const LINGUAS_DO_CONTRATO = ['português', 'inglês'];
const COMO_SE_ENCOMENDA_NO_SITE = () => {
  const h = COMO_SE_FAZ_A_ENCOMENDA({
    canal: 'site', pagamentos: [meiosPorExtenso('pt')], linguas: LINGUAS_DO_CONTRATO, urlTermos: url('/termos/'), classe: 'passos-legais',
    confirmacaoTexto: 'Assim que o pagamento é confirmado, recebe por email a confirmação da encomenda, com o resumo, o prazo de desistência e a ligação para estes termos e condições.',
  });
  return naVozDela(h, [
    ['Escolhe os artigos e junta-os ao carrinho.', 'Escolha as peças e junte-as ao pedido.'], ['vê o resumo', 'veja o resumo'],
    [`A encomenda fica feita quando carrega em «${BOTAO_ENCOMENDA}».`, `A encomenda fica feita quando carrega em «${BOTAO_ENCOMENDA}» e o pagamento é confirmado.`],
    ['Guardamos a encomenda', 'Guardo a encomenda'], ['pode pedir-nos uma cópia', 'pode pedir-me uma cópia'],
  ]);
};
ENCOMENDAR.legal = () => (PAGA ? COMO_SE_ENCOMENDA_NO_SITE() : naVozDela(COMO_SE_FAZ_A_ENCOMENDA({ canal: 'email', pagamentos: PAGAMENTOS, linguas: LINGUAS_DO_CONTRATO, urlTermos: url('/termos/'), classe: 'passos-legais' }), [
  ['Diz-nos por email', 'Diga-me por email'], ['vê o resumo', 'veja o resumo'], ['o resumo que lhe enviamos', 'o resumo que lhe envio'],
  ['Guardamos a encomenda', 'Guardo a encomenda'], ['pode pedir-nos uma cópia', 'pode pedir-me uma cópia'],
]));

// ——— Por encomenda (peças personalizadas). As lojas (a revenda) saíram a 8 dez 2026, a pedido da Clarisa; o texto é
// dela (nessa noite) e a página leva só a primeira parte para a descrição; o presépio que foi para França saiu dos exemplos ———
export const POR_ENCOMENDA = EN ? {
  titulo: 'Custom orders',
  frase: 'Your ideas and my hands: plates with messages for friends or with favourite verses, hearts painted with the key words of your life, painted tiles for the front door, a little horse with a baby’s name, grandchildren cut out in clay, a giant soap dish for six soaps… the sky’s the limit for creativity, as long as the process is fun!',
  descricao: 'Your ideas and my hands: plates with messages, painted hearts, tiles for the front door, a little horse with a baby’s name.',
  exemplos: [
    { foto: 'encomenda-coracao', t: 'A plate with a message' },
    { foto: 'encomenda-azulejos', t: 'Tiles for the gate' },
    { foto: 'encomenda-cavalinho', t: 'A little horse with a baby’s name' },
    { foto: 'encomenda-coracoes', t: 'Hearts with key words' },
    { foto: 'encomenda-familia', t: 'Children and grandchildren, in clay' },
    { foto: 'encomenda-saboneteira', t: 'A giant soap dish' },
    { foto: 'encomenda-90-anos', t: '90 years of love' },
  ],
} : {
  titulo: 'Por encomenda',
  frase: 'As vossas ideias e as minhas mãos: pratos com mensagens para os amigos ou com os versos favoritos, corações pintados com palavras-chave da sua vida, azulejos pintados para a porta da casa, um cavalinho com o nome de um bebé, os netos recortados em barro, uma saboneteira gigante, para seis sabonetes… o céu da criatividade é o limite, desde que o processo seja divertido!',
  descricao: 'As vossas ideias e as minhas mãos: pratos com mensagens, corações pintados, azulejos para a porta da casa, um cavalinho com o nome de um bebé.',
  exemplos: [ // as fotografias novas (azulejos, cavalinho, corações) mandou-as ela a 8 dez; os corações ficam afastados uns dos outros
    { foto: 'encomenda-coracao', t: 'Um prato com uma mensagem' },
    { foto: 'encomenda-azulejos', t: 'Azulejos para o portão' },
    { foto: 'encomenda-cavalinho', t: 'Um cavalinho com o nome de um bebé' },
    { foto: 'encomenda-coracoes', t: 'Corações com palavras-chave' },
    { foto: 'encomenda-familia', t: 'Filhos e netos, em barro' },
    { foto: 'encomenda-saboneteira', t: 'Uma saboneteira gigante' },
    { foto: 'encomenda-90-anos', t: '90 anos de amor' },
  ],
};

// ——— Sobre ———
export const SOBRE = {
  titulo: EN ? 'Hi, I’m Clarisa.' : 'Olá, sou Clarisa.', // como ela o escreveu (8 dez 2026)
  frase: LEMA,
  texto: HISTORIA,
};

// ——— Contactos ———
export const CONTACTOS = {
  titulo: EN ? 'Contact' : 'Contactos',
  frase: EN ? 'For orders, questions about a piece or to arrange a visit to the studio.' : 'Para encomendas, dúvidas sobre uma peça ou para combinar uma visita ao atelier.',
  canais: [
    { icone: 'email', t: 'Email', d: MARCA.email, href: mailto(EN ? `Hello, ${MARCA.nome}!` : `Olá, ${MARCA.nome}!`) },
    ...(TELEFONE_INT ? [{ icone: 'telefone', rotulo: TELEFONE, t: MARCA.telefone, d: CUSTO_DA_CHAMADA, href: `tel:${TELEFONE_INT}` }] : []),
    { icone: 'instagram', t: 'Instagram', d: '@' + MARCA.instagram, href: instagramDm(), externo: true },
    { icone: 'facebook', t: 'Facebook', d: EN ? `${MARCA.facebookRecomendacoes} recommendations` : `${MARCA.facebookRecomendacoes} recomendações`, href: facebookUrl(), externo: true },
  ],
  atelier: EN ? `Studio in ${ATELIER}. Visits by arrangement.` : `Atelier em ${ATELIER}. Visitas combinadas por mensagem.`,
};
export const canalHtml = (c, classe) => `<a class="${classe} ${classe}--${c.icone}" href="${esc(c.href)}"${c.externo ? ' rel="noopener" target="_blank"' : ''}>
  <span class="${classe}__icone">${icone(c.icone)}</span>
  <span class="${classe}__texto"><strong>${c.rotulo ? `<span class="vh">${esc(c.rotulo)}: </span>` : ''}${esc(c.t)}</strong><span>${esc(c.d)}</span></span>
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
${PAGA ? `<p>Quando um pedido não se pode pagar no site (por exemplo, uma peça ainda sem peso) ou é uma encomenda personalizada, segue por email ou pelo Instagram: respondo com o total, os portes e a forma de pagamento, e a encomenda só fica feita quando a confirmar.</p>\n` : ''}<h2>3. Preços e pagamento</h2>
${PAGA
    ? `<p>Os preços são finais, com os impostos incluídos. No site, o total, com os portes, aparece no pedido antes de pagar, e o contrato fica feito quando o pagamento é confirmado; a confirmação chega-lhe por email. Formas de pagamento: ${pagamentosHtml()}. O pagamento faz-se na página segura da Stripe.</p>`
    : `<p>Os preços são finais, com os impostos incluídos. O total, com os portes, vem no resumo que lhe envio antes de confirmar. Formas de pagamento: ${pagamentosHtml()}.</p>`}
<h2 id="entregas">4. Entregas</h2>
<p>${esc(MARCA.envios)} Portes: ${portesHtml()}. Prazo: ${prazoHtml()}. Também pode levantar a encomenda no atelier, em Paderne, combinando antes.</p>
<h2 id="livre-resolucao">5. Devoluções: direito de livre resolução</h2>
<p>${esc(naVozDela(LIVRE_RESOLUCAO, [['diga-nos por email', 'diga-me por email'], ['e nós reembolsamos tudo', 'e eu reembolso tudo']]))} Os portes para me devolver o bem são por sua conta.</p>
<p>${esc(SEM_LIVRE_RESOLUCAO_PERSONALIZADO)}</p>
${PAGA ? `<p>As peças da loja não são personalizadas, por isso tem os 14 dias. A exclusão aplica-se às peças feitas segundo as suas ideias, na página <a href="${url('/por-encomenda/')}">Por encomenda</a>.</p>
` : ''}<p>Pode dizer-me por email para ${emailHtml} ou usar este formulário:</p>
<pre>${esc(e.nome && e.morada ? formularioLivreResolucao({ nome: e.nome, morada: e.morada, email: MARCA.email }) : FORMULARIO_LIVRE_RESOLUCAO)}</pre>
<h2>6. Garantia</h2>
${paragrafos(textoGarantia({ feitoAMao: true }))}
<h2>7. Litígios e reclamações</h2>
${ralHtml({ ambito: 'nacional' })}
<p>Pode também usar o <a href="${LIVRO_URL}" rel="noopener" target="_blank">Livro de Reclamações Eletrónico</a>.</p>`,
};

// A Cloudflare aloja o site (desde 14 dez 2026, o Worker limascrafts-site), tem o DNS e o Worker das encomendas (worker/encomendas): guarda as encomendas feitas no site e manda os
// emails delas (Email Sending). A contagem das visitas (worker/encomendas/visitas.js) junta-se à linha dela.
const DE_SEMPRE = { alojamento: 'cloudflare', dns: 'cloudflare', email: 'google', instagram: true, facebookPage: true, faturas: true, manutencao: { nome: 'R-Digital' } };
const destinatariosDaCompra = () => {
  const h = destinatariosHtml({ ...DE_SEMPRE, encomendas: 'cloudflare', pagamentos: ['stripe'] }, { formato: 'lista' });
  const emails = 'enviar os emails delas.';
  if (!h.includes(emails)) throw new Error('legal-comum: a linha da Cloudflare mudou; rever src/conteudo.mjs');
  return h.replace(emails, 'enviar os emails delas; contar as visitas ao site, sem cookies.');
};
const PRIVACIDADE_PT = {
  titulo: 'Política de privacidade',
  frase: 'Que dados trato, para quê, e os seus direitos.',
  html: () => `
<h2>Quem trata os dados</h2>
${identificacao()}
<h2>Que dados e para quê</h2>
<ul>
  <li><strong>Mensagens e pedidos:</strong> o nome, o contacto e o que me escreve por email, no Instagram ou no Facebook${TELEFONE_INT ? ', ou me diz por telefone' : ''}, para responder e tratar da encomenda. Guardo estas mensagens enquanto fizerem falta para isso.</li>
${PAGA ? `  <li><strong>Encomendas:</strong> nome, email, telefone, morada de entrega e NIF (se o der), guardados para a encomenda, para a enviar e faturar (execução do contrato e obrigações fiscais). As encomendas ficam guardadas o tempo que a lei obriga; as faturas, 10 anos.</li>
  <li><strong>Pagamentos:</strong> fazem-se na página segura da Stripe (cartão, MB WAY ou Multibanco); eu não vejo os dados do cartão.</li>` : `  <li><strong>Encomendas:</strong> nome, morada de entrega, contacto e NIF (se o der), para enviar e faturar a encomenda (execução do contrato e obrigações fiscais). As encomendas ficam guardadas o tempo que a lei obriga; as faturas, 10 anos.</li>`}
  <li><strong>Este site</strong> não usa cookies. Para saber quantas visitas tem, conto as páginas vistas no próprio site, sem guardar nada no seu browser nem o endereço IP: só a página, de onde veio a visita (por exemplo, do Google) e o país (interesse legítimo). O pedido fica guardado só no seu browser (armazenamento local), para não se perder de página para página; não me chega nada até ${PAGA ? 'encomendar' : 'o enviar'}.</li>
</ul>
<h2>A quem os dou</h2>
${naVozDela(PAGA ? destinatariosDaCompra() : destinatariosHtml(DE_SEMPRE, { formato: 'lista' }), [['os emails que nos envia', 'os emails que me envia']])}
<p>Para as entregas, o nome e a morada seguem para a transportadora ou para os CTT — Correios de Portugal.</p>
<h2>Os seus direitos</h2>
${naVozDela(direitosHtml({ email: MARCA.email }), [['Respondemos no prazo', 'Respondo no prazo'], ['os dados que nos deu', 'os dados que me deu'], ['no nosso interesse legítimo', 'no meu interesse legítimo'],
  ['saber que dados seus temos', 'saber que dados seus tenho'], ['pedir que apaguemos os dados', 'pedir que apague os dados'], ['pedir que deixemos de os usar', 'pedir que deixe de os usar']])}`,
};

export const TERMOS = EN ? termosEn({ identificacao, emailHtml, pagamentosHtml, portesHtml, prazoHtml, envios: ENVIOS, urlTermos: url('/termos/'), urlPorEncomenda: url('/por-encomenda/'), paga: PAGA }) : TERMOS_PT;
export const PRIVACIDADE = EN ? privacidadeEn({ identificacao, email: MARCA.email, paga: PAGA }) : PRIVACIDADE_PT;

export const ERRO = EN ? {
  titulo: 'This page doesn’t exist.',
  frase: 'But all the pieces are still in the shop.',
} : {
  titulo: 'Esta página não existe.',
  frase: 'Mas as peças continuam todas na loja.',
};
