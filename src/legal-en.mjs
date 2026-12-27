// As páginas legais em inglês (inglês britânico, «you»; quem vende fala na 1.ª pessoa, como no português): os termos e a
// privacidade. São o texto português de src/conteudo.mjs e da legal-comum, traduzido, com as mesmas condições.
// Se as duas versões forem diferentes, vale a mais favorável ao cliente: cada página abre com a nota (27 dez 2026). Adaptado das páginas inglesas da Franja Kids (src/legal/en.mjs).
// - O formulário de livre resolução é o modelo oficial em inglês da Diretiva 2011/83/UE (anexo I, B).
// - Os nomes das leis e das entidades portuguesas ficam em português, com uma explicação curta onde ajuda.
// QUANDO O PORTUGUÊS MUDAR (conteudo.mjs ou uma legal-comum nova), rever esta página.
import { ralHtml, LIVRO_URL, CNPD_URL } from '../legal-comum/index.mjs';
import { esc, MARCA, TELEFONE_INT, porConfirmar } from './util.mjs';

const NOTA = '<p class="aviso-legal">If the language versions ever differ, the one more favourable to you applies.</p>';

const LIVRE_RESOLUCAO = 'You have 14 days to withdraw from the purchase, counting from the day you receive the goods. To withdraw, tell me by email or send the withdrawal form; return the goods within 14 days and I will refund everything, including the standard delivery costs, within 14 days and using the same means of payment (Decreto-Lei n.º 24/2014, Articles 10 to 13).';
const SEM_LIVRE_RESOLUCAO = 'There is no right of withdrawal for items made to your specifications or clearly personalised — with your name, a text, a photograph, a drawing or your own measurements (Decreto-Lei n.º 24/2014, Article 17(1)). Choosing a colour, a size or a model from the catalogue is not personalisation: in those cases you have the 14 days.';
const GARANTIA = 'Goods have a legal guarantee of 3 years from delivery (Decreto-Lei n.º 84/2021). During the first 2 years, a defect is presumed to have already existed at the time of delivery. Each repair adds 6 months to the guarantee of the repaired item.';
const FEITO_A_MAO = 'What is made by hand can vary a little from piece to piece, in colour, size or finish. This does not affect the legal guarantee.';

const FORMULARIO = (vendedor) => `Withdrawal form
(complete and return this form only if you wish to withdraw from the contract)

— To ${vendedor}:
— I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*)/for the provision of the following service (*),
— Ordered on (*)/received on (*),
— Name of consumer(s),
— Address of consumer(s),
— Signature of consumer(s) (only if this form is notified on paper),
— Date

(*) Delete as appropriate.`;

const RAL = {
  enquadramento: 'In the event of a consumer dispute, the consumer may turn to an alternative dispute resolution (ADR) entity for consumer disputes. The competent centre is the one for the consumer’s place of residence or for the place where the contract was concluded; in disputes worth up to 5 000 €, arbitration or mediation is mandatory for the trader if the consumer chooses it (Lei n.º 24/96, Article 14(2); Lei n.º 144/2015, Article 18).',
  supletivoNacional: 'for those living outside the areas of the other centres',
  supletivoLocal: 'for those living outside the area of the centre above',
  lista: 'The up-to-date list of these entities is on the Portuguese consumer portal,',
  portal: 'Portal do Consumidor',
};

const DPF = 'USA: listed on the Data Privacy Framework List (European Commission adequacy decision).';
// A Cloudflare aloja o site (desde 14 dez 2026) e tem o DNS; com a compra no site (paga), também o Worker das encomendas,
// e a Stripe entra, como no português.
const DESTINATARIOS = (paga) => `<ul class="destinatarios">
<li><strong>Cloudflare, Inc.</strong> (USA) — hosting and delivery of the site; technical access logs; the domain’s DNS${paga ? '; storing the orders made on the site and sending their emails; counting the visits to the site, without cookies' : ''}. ${DPF}</li>
<li><strong>Google LLC (EU contracting party: Google Ireland Ltd.)</strong> (USA / Ireland) — mailbox (Gmail): the emails you send me and my replies. ${DPF}</li>${paga ? `
<li><strong>Stripe Payments Europe, Ltd. (Ireland) and Stripe, LLC (USA)</strong> (Ireland / USA) — online payments (your payment details go directly to Stripe). ${DPF}</li>` : ''}
<li><strong>Meta Platforms, Inc. (EU contracting party: Meta Platforms Ireland Ltd.)</strong> (USA / Ireland) — Instagram and Facebook messages, and the statistics of the Instagram profile and the Facebook page (joint controllership for ‘Page Insights’). ${DPF}</li>
<li><strong>Autoridade Tributária e Aduaneira</strong> (Portugal) — invoice details, as the law requires (it is the Portuguese tax authority). No transfer: the data stays in the European Union.</li>
<li><strong>R-Digital</strong> (Portugal) — maintenance of the site and the back office, as a processor (GDPR, Article 28). No transfer: the data stays in the European Union.</li>
</ul>`;

const direitos = (email) => `<div class="direitos">
<p>You can exercise your rights by email to <a href="mailto:${esc(email)}">${esc(email)}</a>. I reply within one month (GDPR, Article 12(3)).</p>
<ul>
<li><strong>access</strong>: to know what data I hold about you and to receive a copy</li>
<li><strong>rectification</strong>: to correct inaccurate or incomplete data</li>
<li><strong>erasure</strong>: to ask me to delete the data when it is no longer needed</li>
<li><strong>restriction</strong>: to ask me to stop using it while a request is being clarified</li>
<li><strong>portability</strong>: to receive the data you gave me in a commonly used format</li>
<li><strong>objection</strong>: to object to processing based on my legitimate interest</li>
<li><strong>withdrawal of consent</strong>: at any time, without affecting what was done before</li>
</ul>
<p>If you believe the processing does not comply with the law, you can lodge a complaint with the Comissão Nacional de Proteção de Dados, the Portuguese data protection authority: <a href="${CNPD_URL}" target="_blank" rel="noopener">cnpd.pt</a>.</p>
</div>`;

export function termosEn({ identificacao, emailHtml, pagamentosHtml, portesHtml, prazoHtml, envios, urlTermos, urlPorEncomenda, paga }) {
  const e = MARCA.empresa;
  const vendedor = `${e.nome || 'Limas’Crafts'}, ${e.morada || '[address to be confirmed]'}, ${MARCA.email}`;
  return {
    titulo: 'Terms and conditions',
    frase: 'The conditions for orders from Limas’Crafts.',
    html: () => `
${NOTA}
<h2>1. Who is selling</h2>
${identificacao()}
<h2>2. How to place an order</h2>
<ol class="passos-legais" lang="en">
${paga ? `<li>Choose the pieces and add them to your order.</li>
<li>Before confirming, you see a summary with the items, the quantities, the total price, with taxes, and the delivery costs, and you can correct any error.</li>
<li>The order is placed when you click “Order and pay” and the payment is confirmed. You can pay by ${pagamentosHtml()}.</li>
<li>As soon as the payment is confirmed, you receive the order confirmation by email, with the summary, the withdrawal period and a link to these terms and conditions.</li>` : `<li>Tell me by email the items you want (name, quantity and, where applicable, the options) — the site writes the message for you from your order.</li>
<li>Before confirming, you see a summary with the items, the quantities, the total price, with taxes, and the delivery costs, and you can correct any error.</li>
<li>The order is placed when you confirm, by email, the summary I send you with the items, the total with taxes and the payment method.</li>
<li>The summary and the link to these conditions stay in the emails we exchange: keep them.</li>`}
<li>The contract is concluded in Portuguese or English. I keep the order and the confirmation for as long as the law requires, and you can ask me for a copy at any time.</li>
<li>The general terms and conditions can be saved and printed: <a href="${esc(urlTermos)}">general terms and conditions</a>.</li>
</ol>
${paga ? `<p>When an order can’t be paid on the site (for example, a piece that has no weight yet) or is a personalised order, it goes by email or Instagram: I reply with the total, the shipping and how to pay, and the order is only made once I confirm it.</p>
` : ''}<h2>3. Prices and payment</h2>
${paga
    ? `<p>Prices are final, with taxes included. On the site, the total, with the delivery costs, appears in your order before you pay, and the contract is concluded when the payment is confirmed; the confirmation reaches you by email. Payment methods: ${pagamentosHtml()}. Payment is made on Stripe’s secure page.</p>`
    : `<p>Prices are final, with taxes included. The total, with the delivery costs, comes in the summary I send you before you confirm. Payment methods: ${pagamentosHtml()}.</p>`}
<h2 id="entregas">4. Delivery</h2>
<p>${esc(envios)} Delivery costs: ${portesHtml()}. Delivery time: ${prazoHtml()}. You can also collect your order at the studio in Paderne, by arrangement.</p>
<h2 id="livre-resolucao">5. Returns: right of withdrawal</h2>
<p>${LIVRE_RESOLUCAO} You pay the cost of sending the goods back to me.</p>
<p>${SEM_LIVRE_RESOLUCAO}</p>
${paga ? `<p>The pieces in the shop aren’t personalised, so the 14 days apply to them. The exclusion applies to pieces made from your own ideas, on the <a href="${esc(urlPorEncomenda)}">Custom orders</a> page.</p>
` : ''}<p>You can tell me by email to ${emailHtml} or use this form:</p>
<pre>${esc(FORMULARIO(vendedor))}</pre>
<h2>6. Guarantee</h2>
<p>${GARANTIA}</p>
<p>${FEITO_A_MAO}</p>
<h2>7. Disputes and complaints</h2>
${ralHtml({ ambito: 'nacional', lingua: 'en', textos: RAL })}
<p>You can also use the <a href="${LIVRO_URL}" rel="noopener" target="_blank" lang="pt-PT">Livro de Reclamações Eletrónico</a> (the Portuguese electronic complaints book).</p>`,
  };
}

export function privacidadeEn({ identificacao, email, paga }) {
  return {
    titulo: 'Privacy policy',
    frase: 'What data I process, what for, and your rights.',
    html: () => `
${NOTA}
<h2>Who processes the data</h2>
${identificacao()}
<h2>What data and what for</h2>
<ul>
  <li><strong>Messages and orders:</strong> your name, your contact details and what you write to me by email, on Instagram or on Facebook${TELEFONE_INT ? ', or tell me by phone' : ''}, so that I can reply and handle the order. I keep these messages for as long as I need them for that.</li>
${paga ? `  <li><strong>Orders:</strong> name, email, phone number, delivery address and tax number (NIF, if you give it), kept for the order, to send and invoice it (performance of the contract and tax obligations). Orders are kept for as long as the law requires; invoices, for 10 years.</li>
  <li><strong>Payments:</strong> you pay on Stripe’s secure page (card, MB WAY or Multibanco); I don’t see your card details.</li>` : `  <li><strong>Orders:</strong> name, delivery address, contact details and tax number (NIF, if you give it), to send and invoice the order (performance of the contract and tax obligations). Orders are kept for as long as the law requires; invoices, for 10 years.</li>`}
  <li><strong>This site</strong> doesn’t use cookies. To know how many visits it gets, I count the pages viewed on the site itself, without storing anything in your browser or your IP address: only the page, where the visit came from (for example, Google) and the country (legitimate interest). Your order is kept only in your browser (local storage), so that you don’t lose it between pages; nothing reaches me until you ${paga ? 'place the order' : 'send it'}.</li>
</ul>
<h2>Who I share it with</h2>
${DESTINATARIOS(paga)}
<p>For deliveries, your name and address go to the carrier or to CTT — Correios de Portugal.</p>
<h2>Your rights</h2>
${direitos(email || porConfirmar('email'))}`,
  };
}
