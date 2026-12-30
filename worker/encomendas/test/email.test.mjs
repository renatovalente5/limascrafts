/* Os emails da 1.ª entrega (paga, multibanco, anulada ao cliente; paga, pagaDepoisDeAnulada, porMarcar e atencao à loja):
   texto E HTML com os mesmos factos, o do cliente na língua dele e o da loja sempre em português, na primeira pessoa
   da dona (nunca «nós»), sem a frase do botão da lei, sem empurrar a desistência, sem anexos (a Cloudflare entrega-os
   vazios: o logótipo e as fotografias vão por endereço) e sem as notas do cliente no email que lhe vai. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mensagens, avisar, enviar, lojaDe, responderPara, falhou, juntarAvisos, AVISOS } from '../email.js';
import { CORES, CORES_ESCURAS } from '../email-html.js';
import { envFalso, emailFalso, redeFalsa, lojaDeEnsaio, clienteValido, clone, semAcentos, FRASE_PROIBIDA, DESISTENCIA_EMPURRADA, PLURAL, textoDoHtml, LOJA_EMAIL, REMETENTE, SITE } from './ajuda.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FOTO = 'https://limascrafts.pt/media/fotos/prato-1.jpg';
const MB = Object.freeze({ entidade: '12345', referencia: '123 456 789', valor: 3550, validade: Date.UTC(2026, 11, 14, 15, 0) / 1000, url: 'https://payments.stripe.com/multibanco/voucher/x' });
const NOTAS = 'Embrulho para oferta, por favor.';
const NIF = '245678905';
const PRAZO = { pt: 'Envio em 3 a 5 dias úteis.', en: 'Shipped in 3 to 5 working days.' };

const LOJA = lojaDeEnsaio({ prazo: PRAZO, fotos: { prato: FOTO } });
const ENC = Object.freeze({
  v: 1, id: 'LC-20261207-7K2Q9M', chave: 'ABCDEFGHJKLMNPQRSTUV', estado: 'paga', lingua: 'pt', entrega: 'envio', zona: 'pt', pais: null, pagamento: 'mbway',
  cliente: clienteValido({ nif: NIF }), notas: NOTAS,
  linhas: [
    { id: 'prato', nome: 'Prato', qtd: 1, preco: 1250, peso: 300, opcao: null },
    { id: 'caneca', nome: 'Caneca', qtd: 2, preco: 900, peso: 250, opcao: 'azul' },
  ],
  subtotal: 3050, portes: 500, total: 3550, criada: '2026-12-07T15:02:11.000Z',
  historico: [{ em: '2026-12-07T15:02:11.000Z', estado: 'pendente', por: 'site' }, { em: '2026-12-07T15:05:00.000Z', estado: 'paga', por: 'stripe' }],
  avisos: {}, stripe: { payment_intent: 'pi_1', metodo: 'mb_way' }, verificacao: null,
});

/* A encomenda de um cenário: `sobre` muda chaves inteiras. */
const enc = (sobre = {}) => ({ ...clone(ENC), ...sobre });
const umaPeca = () => ({ linhas: [{ id: 'prato', nome: 'Prato', qtd: 1, preco: 1250, peso: 300, opcao: null }], subtotal: 1250, portes: 500, total: 1750 });
const pendente = (sobre = {}) => enc({ estado: 'pendente', stripe: { payment_intent: 'pi_1', multibanco: { ...MB } }, historico: ENC.historico.slice(0, 1), ...sobre });
const EXTRAS = { loja: LOJA };
const so = (s) => String(s).replace(/\s+/g, ' ').trim();
/* As falhas esperadas escrevem no console: apanham-se, e confere-se o que escreveram onde interessa. */
const silenciar = (t, metodo = 'error') => t.mock.method(console, metodo, () => {});
const escrito = (espiao) => espiao.mock.calls.map((c) => c.arguments.join(' '));

const CASOS = [
  ['paga', enc()], ['multibanco', pendente()], ['anulada', enc({ estado: 'anulada' })],
  ['pagaDepoisDeAnulada', enc({ estado: 'anulada' })], ['porMarcar', enc()],
  ['atencao', enc()],
  ['enviada', enc({ estado: 'enviada' })], ['pronta', enc({ estado: 'pronta' })], ['reembolsada', enc({ estado: 'reembolsada' })],
  ['reembolsoFalhou', enc({ estado: 'reembolsada', stripe: { ...ENC.stripe, reembolsos_falhados: [{ id: 're_1', valor_cents: 3550, em: ENC.criada, razao: null }] } })],
];
const SALTADAS = [{ peca: 'prato', nome: 'Prato', qtd: 1, motivo: 'fora-de-venda' }, { peca: 'caneca', nome: 'Caneca', qtd: 2, motivo: 'faltam', havia: 1 }];
const todas = () => CASOS.flatMap(([aviso, e]) => ['pt', 'en'].flatMap((lingua) => {
  const m = mensagens(envFalso(), aviso, { ...e, lingua, verificacao: { em: e.criada, saltadas: SALTADAS } }, { loja: LOJA, saltadas: SALTADAS, nota: 'RR123456789PT' });
  return [['cliente', m.cliente], ['loja', m.loja]].filter(([, x]) => x).map(([quem, x]) => ({ aviso, lingua, quem, ...x }));
}));

let rede = null;
afterEach(() => { if (rede) rede.repor(); rede = null; });

test('os avisos da 1.ª entrega: paga (cliente e loja), multibanco (cliente), anulada (cliente)', () => {
  assert.deepEqual([...Object.keys(AVISOS)].sort(), ['anulada', 'atencao', 'enviada', 'multibanco', 'paga', 'pagaDepoisDeAnulada', 'porMarcar', 'pronta', 'reembolsada', 'reembolsoFalhou']);
  const env = envFalso();
  const quemRecebe = (aviso, e) => { const m = mensagens(env, aviso, e, { ...EXTRAS, saltadas: SALTADAS }); return [m.cliente ? 'cliente' : null, m.loja ? 'loja' : null].filter(Boolean); };
  assert.deepEqual(quemRecebe('paga', enc()), ['cliente', 'loja']);
  assert.deepEqual(quemRecebe('multibanco', pendente()), ['cliente']);
  assert.deepEqual(quemRecebe('anulada', enc({ estado: 'anulada' })), ['cliente']);
  assert.deepEqual(quemRecebe('pagaDepoisDeAnulada', enc({ estado: 'anulada' })), ['loja']);
  assert.deepEqual(quemRecebe('porMarcar', enc()), ['loja']);
  assert.deepEqual(quemRecebe('atencao', enc()), ['loja']);
  assert.deepEqual(mensagens(env, 'inventado', enc()), { cliente: null, loja: null });

  const paga = mensagens(env, 'paga', enc(), EXTRAS);
  assert.equal(paga.cliente.assunto, 'Encomenda paga — LC-20261207-7K2Q9M');
  assert.equal(paga.loja.assunto, 'Encomenda paga LC-20261207-7K2Q9M — 35,50 €');
  for (const [parte, factos] of [
    [paga.cliente, ['Olá Ana,', 'Recebi o seu pagamento. Obrigada pela encomenda!', '1 × Prato', '12,50 €', '2 × Caneca', 'azul', '18,00 €', 'Portes', '5,00 €', 'Total', '35,50 €',
      'Envio: Rua das Flores, 10, 2.º Esq., 2735-000 Agualva-Cacém.', PRAZO.pt, 'Tem 14 dias, a contar da receção, para desistir da compra.',
      "Vendido por Limas'Crafts, NIF 123456789, Rua do Atelier, 1, 8200-000 Paderne.", 'Qualquer dúvida, responda a este email.']],
    [paga.loja, ['Encomenda paga LC-20261207-7K2Q9M — 35,50 €.', '1 × Prato', '2 × Caneca', 'azul', 'Ana Maria Sousa', '912 345 678', 'ana.sousa@exemplo.pt', NIF, 'Pagamento: MB WAY · Stripe: pi_1']],
  ]) {
    for (const f of factos) {
      assert.ok(so(parte.texto).includes(so(f)), `o texto não diz «${f}»`);
      assert.ok(so(textoDoHtml(parte.html)).includes(so(f)), `o HTML não diz «${f}»`);
    }
  }
  assert.ok(paga.cliente.texto.includes('As condições estão nos Termos. https://limascrafts.pt/termos/#livre-resolucao'));
  assert.ok(paga.cliente.html.includes('href="https://limascrafts.pt/termos/#livre-resolucao"'));
  assert.ok(paga.cliente.texto.includes('https://limascrafts.pt/encomenda/?e=LC-20261207-7K2Q9M&c=ABCDEFGHJKLMNPQRSTUV'));
  assert.ok(paga.cliente.html.includes('href="https://limascrafts.pt/encomenda/?e=LC-20261207-7K2Q9M&amp;c=ABCDEFGHJKLMNPQRSTUV"'));
  // no atelier, sem morada: levanta-se e combina-se o dia por mensagem
  const atelier = mensagens(env, 'paga', enc({ entrega: 'atelier', zona: null, portes: 0, total: 3050 }), EXTRAS).cliente;
  assert.ok(atelier.texto.includes('Levanta no atelier: combino consigo o dia por mensagem.'));
  assert.ok(so(textoDoHtml(atelier.html)).includes('Levanta no atelier: combino consigo o dia por mensagem.'));
  assert.ok(!atelier.texto.includes('Rua das Flores'), 'no atelier não vai morada');
  // sem o prazo no loja.json, a linha do prazo não vai
  assert.ok(!mensagens(env, 'paga', enc(), { loja: lojaDeEnsaio({ prazo: {} }) }).cliente.texto.includes('dias úteis'));

  const mb = mensagens(env, 'multibanco', pendente(), EXTRAS).cliente;
  assert.equal(mb.assunto, 'Falta pagar — LC-20261207-7K2Q9M');
  for (const f of ['Entidade', '12345', 'Referência', '123 456 789', 'Valor', '35,50 €', 'Válida até', '14/12/2026 às 15:00', 'As peças ficam guardadas até 14/12/2026 às 15:00.']) {
    assert.ok(so(mb.texto).includes(f), `o texto não diz «${f}»`);
    assert.ok(so(textoDoHtml(mb.html)).includes(f), `o HTML não diz «${f}»`);
  }
  // a hora é a de Lisboa: no verão, mais uma hora que a UTC
  const verao = mensagens(env, 'multibanco', pendente({ stripe: { multibanco: { ...MB, validade: Date.UTC(2027, 6, 14, 15, 0) / 1000 } } }), EXTRAS).cliente;
  assert.ok(verao.texto.includes('14/07/2027 às 16:00'));
  const anulada = mensagens(env, 'anulada', enc({ estado: 'anulada' }), EXTRAS).cliente;
  assert.equal(anulada.assunto, 'Anulada — LC-20261207-7K2Q9M');
});

test('em inglês, o email ao cliente sai todo em inglês; o da loja sai em português e diz a língua do cliente', () => {
  const env = envFalso();
  const en = (e) => ({ ...e, lingua: 'en', linhas: e.linhas.map((l) => ({ ...l, nome: l.nome === 'Prato' ? 'Plate' : 'Mug' })) });
  const paga = mensagens(env, 'paga', en(enc()), EXTRAS);
  const c = paga.cliente;
  assert.equal(c.assunto, 'Order paid — LC-20261207-7K2Q9M');
  for (const f of ['Hello Ana,', 'I have received your payment. Thank you for your order!', '1 × Plate', '€12.50', '2 × Mug', 'Shipping', '€35.50', 'Total', 'You have 14 days from receipt to withdraw from the purchase.', "Sold by Limas'Crafts, tax number 123456789, Rua do Atelier, 1, 8200-000 Paderne.", 'Shipped in 3 to 5 working days.', 'https://limascrafts.pt/en/terms/#livre-resolucao', 'https://limascrafts.pt/en/order-status/?e=LC-20261207-7K2Q9M']) {
    assert.ok(c.texto.includes(f), `o texto não diz «${f}»`);
  }
  assert.match(c.html, /<html lang="en-GB"/);
  assert.ok(c.html.includes('7 December 2026'));
  assert.ok(c.html.includes('href="https://limascrafts.pt/en/terms/#livre-resolucao"'));
  // nenhuma frase portuguesa do email ao cliente fica por traduzir
  assert.doesNotMatch(c.texto, /Recebi|Encomenda|Olá|Entrega|desistir|Vendido|dúvida|Portes|peça/i);
  // multibanco e anulada, em inglês
  const mb = mensagens(env, 'multibanco', en(pendente()), EXTRAS).cliente;
  assert.equal(mb.assunto, 'Awaiting payment — LC-20261207-7K2Q9M');
  assert.ok(mb.texto.includes('Entity') && mb.texto.includes('Reference') && mb.texto.includes('Amount') && mb.texto.includes('Valid until'));
  assert.ok(mb.texto.includes('14/12/2026 at 15:00'));
  assert.ok(mb.texto.includes('The items are held for you until 14/12/2026 at 15:00.'));
  assert.doesNotMatch(mb.texto, /Entidade|Referência|Valor|Válida|guardad/);
  const an = mensagens(env, 'anulada', en(enc({ estado: 'anulada', ...umaPeca() })), EXTRAS).cliente;
  assert.ok(an.texto.includes('the item is no longer available and you do not need to pay.'));
  assert.equal(an.assunto, 'Cancelled — LC-20261207-7K2Q9M');
  // o da loja: português, e diz a língua do cliente
  assert.equal(paga.loja.assunto, 'Encomenda paga LC-20261207-7K2Q9M — 35,50 €');
  assert.ok(paga.loja.texto.includes('Língua do cliente: Inglês'));
  assert.ok(so(textoDoHtml(paga.loja.html)).includes('Língua do cliente: Inglês'));
  assert.match(paga.loja.html, /<html lang="pt-PT"/);
  assert.ok(mensagens(env, 'paga', enc(), EXTRAS).loja.texto.includes('Língua do cliente: Português'));
  // a loja vê os nomes da encomenda, e as datas na hora de Lisboa
  assert.ok(paga.loja.texto.includes('1 × Plate'));
});

test('o «paga» à loja abre com o «Atenção» de cada peça que já não estava à venda, e com o «havia» das que faltam', () => {
  const env = envFalso();
  const com = enc({ verificacao: { em: '2026-12-07T15:05:00.000Z', saltadas: SALTADAS } });
  const { loja } = mensagens(env, 'paga', com, EXTRAS);
  const a1 = 'Atenção: Prato já não estava à venda quando o pagamento entrou. Reembolsa ou combina com o cliente.';
  const a2 = 'Atenção: Caneca: havia 1 e foram pagas 2. Reembolsa ou combina com o cliente.';
  assert.match(loja.texto, new RegExp(`^${a1}\\n${a2}\\n`), 'o texto abre com os avisos');
  assert.ok(so(textoDoHtml(loja.html)).includes(a1) && so(textoDoHtml(loja.html)).includes(a2));
  const corpo = loja.html.slice(loja.html.indexOf('<body'));
  assert.ok(corpo.indexOf('Prato já não estava à venda') > 0 && corpo.indexOf('Prato já não estava à venda') < corpo.indexOf('Encomenda paga LC-'), 'no HTML, os avisos vêm antes do resto');
  assert.ok(loja.assunto.startsWith('Atenção: '));
  // sem verificação, ou sem peças saltadas, não há «Atenção»
  for (const v of [null, { em: 'x', saltadas: [] }]) {
    const m = mensagens(env, 'paga', enc({ verificacao: v }), EXTRAS).loja;
    assert.doesNotMatch(m.texto, /Atenção/);
    assert.ok(m.assunto.startsWith('Encomenda paga'));
  }
  // o cliente não sabe nada disto
  assert.doesNotMatch(mensagens(env, 'paga', com, EXTRAS).cliente.texto, /Atenção|Reembolsa/);
  // o «Atenção» sozinho (extras.saltadas): só as linhas e a encomenda, sem o resto do email da loja
  const sozinho = mensagens(env, 'atencao', enc(), { ...EXTRAS, saltadas: SALTADAS }).loja;
  assert.match(sozinho.texto, new RegExp(`^${a1}\\n${a2}\\n`));
  assert.ok(sozinho.texto.includes('LC-20261207-7K2Q9M'));
  assert.doesNotMatch(sozinho.texto, /ARTIGOS|CLIENTE/);
  assert.equal(sozinho.assunto, 'Atenção: encomenda LC-20261207-7K2Q9M');
});

test('porMarcar: «Venda por marcar no painel», sem pedir nada à loja', () => {
  const env = envFalso();
  const { cliente, loja } = mensagens(env, 'porMarcar', enc(), { ...EXTRAS, pecas: ['Prato', 'Caneca'] });
  assert.equal(cliente, null);
  assert.equal(loja.assunto, 'Venda por marcar no painel: Prato, Caneca (LC-20261207-7K2Q9M)');
  const frases = [
    'Não consegui marcar no painel a venda de: Prato, Caneca.',
    'Continuo a tentar e, até lá, o site não volta a vender o que foi pago.',
    'Não é preciso mexer no painel: a venda fica marcada assim que der.',
  ];
  for (const f of frases) {
    assert.ok(so(loja.texto).includes(f), `o texto não diz «${f}»`);
    assert.ok(so(textoDoHtml(loja.html)).includes(f), `o HTML não diz «${f}»`);
  }
  assert.ok(so(textoDoHtml(loja.html)).includes('Venda por marcar no painel'), 'o título');
  assert.ok(loja.texto.includes('LC-20261207-7K2Q9M'));
  for (const x of [loja.assunto, loja.texto, textoDoHtml(loja.html)]) {
    assert.doesNotMatch(x, PLURAL, 'sem «nós»');
    assert.doesNotMatch(x, /à mão|esgotada/, 'nada de marcar à mão nem de esgotada');
  }
  // sem a lista, são as peças da encomenda
  assert.ok(mensagens(env, 'porMarcar', enc(), EXTRAS).loja.texto.includes('a venda de: Prato, Caneca.'));
});

test('o «paga» à loja leva o telefone, o NIF e as notas; o do cliente não leva as notas', () => {
  const env = envFalso();
  const { cliente, loja } = mensagens(env, 'paga', enc(), EXTRAS);
  for (const f of ['Telefone: 912 345 678', `NIF: ${NIF}`, `Notas: ${NOTAS}`, 'Email: ana.sousa@exemplo.pt', 'Morada: Rua das Flores, 10, 2.º Esq., 2735-000 Agualva-Cacém']) {
    assert.ok(loja.texto.includes(f), `o texto da loja não diz «${f}»`);
    assert.ok(so(textoDoHtml(loja.html)).includes(f), `o HTML da loja não diz «${f}»`);
  }
  assert.ok(loja.html.includes('href="tel:912345678"') && loja.html.includes('href="mailto:ana.sousa@exemplo.pt"'));
  // a fotografia da peça (só a que o loja.json tem), por endereço absoluto e nunca em anexo
  assert.ok(loja.html.includes(`<img src="${FOTO}"`));
  assert.equal((loja.html.match(/<img /g) || []).length, 2, 'o logótipo e a fotografia da única peça que a tem');
  assert.doesNotMatch(loja.html, /src="cid:|data:image/);
  // o cliente: nem as notas, nem o NIF, nem o telefone, nem fotografias de peças
  for (const parte of [cliente.assunto, cliente.texto, cliente.html]) {
    assert.ok(!parte.includes(NOTAS), 'as notas no email ao cliente');
    assert.ok(!parte.includes(NIF), 'o NIF no email ao cliente');
    assert.ok(!parte.includes('912 345 678'), 'o telefone no email ao cliente');
  }
  // sem notas nem NIF, a loja di-lo
  const semNada = mensagens(env, 'paga', enc({ notas: '', cliente: clienteValido({ nif: null }) }), EXTRAS).loja.texto;
  assert.ok(semNada.includes('NIF: (não indicado)'));
  assert.doesNotMatch(semNada, /Notas:/);
  // pagaDepoisDeAnulada: o da C&C, para devolver
  const tarde = mensagens(env, 'pagaDepoisDeAnulada', enc({ estado: 'anulada' }), EXTRAS);
  assert.equal(tarde.cliente, null);
  assert.match(tarde.loja.texto, /entrou depois de a encomenda ser anulada\. É preciso devolvê-lo/);
  assert.ok(tarde.loja.assunto.startsWith('Pagamento numa encomenda anulada: LC-20261207-7K2Q9M'));
});

test('anulada: «a peça já não está disponível e não precisa de pagar»', () => {
  const env = envFalso();
  const um = mensagens(env, 'anulada', enc({ estado: 'anulada', ...umaPeca() }), EXTRAS).cliente;
  assert.ok(um.texto.includes('A sua encomenda foi anulada: a peça já não está disponível e não precisa de pagar.'));
  assert.ok(so(textoDoHtml(um.html)).includes('a peça já não está disponível e não precisa de pagar'));
  // mais de uma peça, ou mais de uma unidade: no plural
  const varias = mensagens(env, 'anulada', enc({ estado: 'anulada' }), EXTRAS).cliente;
  assert.ok(varias.texto.includes('as peças já não estão disponíveis e não precisa de pagar.'));
  const duas = mensagens(env, 'anulada', enc({ estado: 'anulada', linhas: [{ id: 'prato', nome: 'Prato', qtd: 2, preco: 1250, peso: 300, opcao: null }] }), EXTRAS).cliente;
  assert.ok(duas.texto.includes('as peças já não estão disponíveis'));
  // o Multibanco também: a peça (singular) fica guardada
  const mb = mensagens(env, 'multibanco', pendente(umaPeca()), EXTRAS).cliente;
  assert.ok(mb.texto.includes('A peça fica guardada até 14/12/2026 às 15:00.'));
  const mbEn = mensagens(env, 'multibanco', pendente({ ...umaPeca(), lingua: 'en' }), EXTRAS).cliente;
  assert.ok(mbEn.texto.includes('The item is held for you until 14/12/2026 at 15:00.'));
  const anEn = mensagens(env, 'anulada', enc({ estado: 'anulada', lingua: 'en', linhas: [{ id: 'prato', nome: 'Plate', qtd: 3, preco: 1250, peso: 300, opcao: null }] }), EXTRAS).cliente;
  assert.ok(anEn.texto.includes('the items are no longer available and you do not need to pay.'));
});

test('o remetente e as respostas', async () => {
  rede = redeFalsa({ loja: LOJA });
  const e = envFalso();
  const r = await avisar(e, 'paga', enc(), {});
  assert.deepEqual({ ...r, em: 'x' }, { em: 'x', cliente: 'enviado', loja: 'enviado' });
  const [cliente, loja] = e.EMAIL.enviados;
  assert.deepEqual(cliente.from, { email: REMETENTE, name: "Limas'Crafts" });
  assert.equal(cliente.to, 'ana.sousa@exemplo.pt');
  assert.equal(cliente.replyTo, LOJA_EMAIL);
  assert.equal(typeof cliente.text, 'string');
  assert.equal(typeof cliente.html, 'string');
  assert.deepEqual(loja.from, { email: REMETENTE, name: "Limas'Crafts" });
  assert.equal(loja.to, LOJA_EMAIL);
  assert.equal(loja.replyTo, 'ana.sousa@exemplo.pt');
  // em produção a caixa é a da dona
  const producao = envFalso({ STORE_EMAIL: 'limascrafts@gmail.com' });
  await avisar(producao, 'paga', enc(), {});
  assert.equal(producao.EMAIL.enviados[0].replyTo, 'limascrafts@gmail.com');
  assert.equal(producao.EMAIL.enviados[1].to, 'limascrafts@gmail.com');
  // sem anexos: nem inline, nem PDF
  for (const m of [...e.EMAIL.enviados, ...producao.EMAIL.enviados]) assert.equal(m.attachments, undefined);
  // o «Responder para» igual ao destinatário não vai (o filtro de spam castiga-o)
  assert.equal(responderPara('a@exemplo.pt', 'b@exemplo.pt'), 'b@exemplo.pt');
  assert.equal(responderPara('a@exemplo.pt', ' A@Exemplo.pt '), undefined);
  assert.equal(responderPara('a@exemplo.pt', ''), undefined);
  const igual = envFalso();
  await avisar(igual, 'paga', enc({ cliente: clienteValido({ email: ` ${LOJA_EMAIL.toUpperCase()} ` }) }), {});
  assert.equal(igual.EMAIL.enviados[0].replyTo, undefined);
  assert.equal(igual.EMAIL.enviados[1].replyTo, undefined);
});

test('no ensaio, a loja é o STORE_EMAIL', async () => {
  assert.equal(lojaDe(envFalso({ ENSAIO: '1' }), LOJA), LOJA_EMAIL);
  assert.equal(lojaDe(envFalso({ ENSAIO: '1', STORE_EMAIL: '' }), LOJA), '', 'no ensaio, nunca a caixa do loja.json');
  assert.equal(lojaDe(envFalso({ STORE_EMAIL: '' }), LOJA), 'limascrafts@gmail.com', 'em produção, sem STORE_EMAIL, a do loja.json');
  assert.equal(lojaDe(envFalso({ STORE_EMAIL: '' }), null), '');
  rede = redeFalsa({ loja: LOJA });
  const ensaio = envFalso({ ENSAIO: '1', STORE_EMAIL: '' });
  const r = await avisar(ensaio, 'paga', enc(), {});
  assert.equal(r.loja, 'sem destinatário');
  assert.equal(r.cliente, 'enviado');
  assert.equal(ensaio.EMAIL.enviados.length, 1);
  assert.equal(ensaio.EMAIL.enviados[0].replyTo, undefined, 'sem caixa da loja, sem Responder para');
  assert.ok(ensaio.EMAIL.enviados.every((m) => m.to !== 'limascrafts@gmail.com'));
});

test('o prazo no email da «paga» é uma frase: começa em maiúscula e acaba em ponto, tal como está no loja.json', () => {
  const env = envFalso();
  const prazos = {
    pt: 'envio em 1 a 2 dias úteis depois do pagamento; nas encomendas personalizadas, digo o prazo na resposta',
    en: 'dispatched within 1 to 2 working days of payment; for custom orders, I give the time in my reply',
  };
  const loja = lojaDeEnsaio({ prazo: prazos });
  for (const lingua of ['pt', 'en']) {
    const m = mensagens(env, 'paga', enc({ lingua }), { loja }).cliente;
    const frase = prazos[lingua][0].toUpperCase() + prazos[lingua].slice(1) + '.';
    assert.ok(m.texto.includes(`  ${frase}\n`), `texto ${lingua}`);
    assert.ok(so(textoDoHtml(m.html)).includes(frase), `HTML ${lingua}`);
    assert.ok(!m.texto.includes(prazos[lingua]), 'a versão em minúscula não vai');
  }
  // já com pontuação final: nada se acrescenta
  for (const fim of ['.', '!', '?', '…']) {
    const m = mensagens(env, 'paga', enc(), { loja: lojaDeEnsaio({ prazo: { pt: `Envio em 3 dias${fim}`, en: 'x' } }) }).cliente;
    assert.ok(m.texto.includes(`  Envio em 3 dias${fim}\n`));
    assert.ok(!m.texto.includes(`dias${fim}.`));
  }
});

test('avisar: o loja.json lê-se uma vez por aviso; se falhar, os emails vão sem fotografias, sem prazo e sem «Vendido por»', async (t) => {
  rede = redeFalsa({ loja: LOJA });
  const e = envFalso();
  await avisar(e, 'paga', enc(), {});
  assert.equal(rede.chamadas.filter((c) => c.url === `${SITE}/loja.json`).length, 1);
  assert.ok(e.EMAIL.enviados[0].text.includes('Vendido por'));
  rede.repor();
  rede = redeFalsa({ loja: null });
  const erros = silenciar(t);
  const f = envFalso();
  const r = await avisar(f, 'paga', enc(), {});
  assert.deepEqual({ ...r, em: 'x' }, { em: 'x', cliente: 'enviado', loja: 'enviado' });
  assert.equal(erros.mock.callCount(), 1);
  assert.match(escrito(erros)[0], /^o loja\.json não se leu/, 'a falha fica no registo');
  const [cliente, lojaMsg] = f.EMAIL.enviados;
  assert.doesNotMatch(cliente.text, /Vendido por|dias úteis/);
  assert.ok(cliente.text.includes('1 × Prato'));
  assert.ok(cliente.text.includes('As condições estão nos Termos.'));
  assert.doesNotMatch(lojaMsg.html, /<img src="https:\/\/limascrafts\.pt\/media/);
  assert.ok(lojaMsg.text.includes('Ana Maria Sousa'));
  // sem loja.json, o STORE_EMAIL do env continua a valer
  assert.equal(lojaMsg.to, LOJA_EMAIL);
});

test('avisar: sem binding, sem remetente ou sem email do cliente di-lo; a Cloudflare a recusar é «falhou»; num reenvio, só o que falhou', async (t) => {
  rede = redeFalsa({ loja: LOJA });
  const registo = silenciar(t, 'log');
  const erros = silenciar(t);
  const paga = mensagens(envFalso(), 'paga', enc(), EXTRAS);
  const ambos = (porque) => [paga.cliente.assunto, paga.loja.assunto].map((assunto) => `email não enviado (${porque}): ${assunto}`);
  const x = (r) => ({ ...r, em: 'x' });
  assert.deepEqual(x(await avisar(envFalso({ EMAIL: undefined }), 'paga', enc(), {})), { em: 'x', cliente: 'sem chave', loja: 'sem chave' });
  assert.deepEqual(escrito(registo), ambos('sem o binding EMAIL'));
  assert.deepEqual(x(await avisar(envFalso({ FROM_EMAIL: ' ' }), 'paga', enc(), {})), { em: 'x', cliente: 'sem remetente', loja: 'sem remetente' });
  assert.deepEqual(escrito(erros), ambos('sem FROM_EMAIL'));
  assert.equal((await avisar(envFalso(), 'paga', enc({ cliente: clienteValido({ email: '' }) }), {})).cliente, 'sem email');
  const recusa = envFalso({ EMAIL: emailFalso() });
  recusa.EMAIL.falhar = () => true;
  const falhada = await avisar(recusa, 'multibanco', pendente(), {});
  assert.deepEqual(x(falhada), { em: 'x', cliente: 'falhou', loja: 'não se aplica' });
  const falta = mensagens(envFalso(), 'multibanco', pendente(), EXTRAS).cliente.assunto;
  assert.deepEqual(escrito(erros).slice(2), [`a Cloudflare recusou o email E_DELIVERY_FAILED ${falta} a Cloudflare recusou`]);
  assert.equal(falhou(falhada), true);
  assert.equal(falhou({ cliente: 'enviado', loja: 'não se aplica' }), false);
  assert.equal(falhou(null), false);
  const reenvio = envFalso();
  assert.deepEqual(x(await avisar(reenvio, 'paga', enc(), { so: { cliente: false, loja: true } })), { em: 'x', cliente: 'não se aplica', loja: 'enviado' });
  assert.equal(reenvio.EMAIL.enviados.length, 1);
  assert.equal(reenvio.EMAIL.enviados[0].to, LOJA_EMAIL);
  // o resultado de um reenvio junta-se ao anterior: o que foi, fica
  assert.deepEqual(juntarAvisos({ em: 'a', cliente: 'enviado', loja: 'falhou' }, { em: 'b', cliente: 'não se aplica', loja: 'enviado' }), { em: 'b', cliente: 'enviado', loja: 'enviado' });
  assert.deepEqual(juntarAvisos(undefined, { em: 'b', cliente: 'enviado', loja: 'enviado' }), { em: 'b', cliente: 'enviado', loja: 'enviado' });
  // enviar() directo
  const direto = envFalso();
  assert.equal(await enviar(direto, { para: 'a@exemplo.pt', assunto: 'x', texto: 't', html: '<p>h</p>', responderA: 'b@exemplo.pt' }), 'enviado');
  assert.equal(direto.EMAIL.enviados[0].replyTo, 'b@exemplo.pt');
  // o resto (sem email do cliente, o reenvio, o enviar directo) não escreveu nada
  assert.deepEqual([registo.mock.callCount(), erros.mock.callCount()], [2, 3]);
});

test('cada email tem texto e HTML com a marca, o logótipo por endereço, e é curto', () => {
  for (const m of todas()) {
    const nome = `${m.aviso}/${m.quem}/${m.lingua}`;
    assert.equal(typeof m.assunto, 'string', nome);
    assert.ok(m.assunto.includes('LC-20261207-7K2Q9M'), `${nome}: o número no assunto`);
    assert.ok(m.texto.length > 80 && m.texto.length < 2500, `${nome}: curto (${m.texto.length})`);
    assert.match(m.html, /^<!DOCTYPE html/);
    assert.ok(m.html.includes(`<img src="${SITE}/assets/marca/logo-email.png" width="200" alt="Limas&#39;Crafts"`), `${nome}: o logótipo`);
    assert.doesNotMatch(m.html, /<script|cid:|data:image/i, nome);
    assert.doesNotMatch(m.texto, /undefined|null|NaN|\[object/, nome);
    assert.doesNotMatch(m.html, /undefined|NaN|\[object|>null</, nome);
    assert.ok(m.html.includes(`Encomenda LC-20261207-7K2Q9M`) || m.html.includes('Order LC-20261207-7K2Q9M'), `${nome}: o número e a data`);
    // o texto e o HTML dizem os mesmos números e os mesmos nomes
    const t = so(m.texto);
    for (const f of m.html.match(/\d+[,.]\d{2}/g) || []) assert.ok(t.includes(f), `${nome}: o HTML tem ${f} e o texto não`);
  }
});

test('sem frases de venda agressiva nem a desistência empurrada', () => {
  assert.match(semAcentos('Encomenda com obrigação  de pagar'), FRASE_PROIBIDA, 'o detetor funciona');
  for (const frase of ['sem dar justificação', 'Sem indicar o motivo', 'basta dizer-nos', 'sem complicações', 'without giving any reason', 'Just tell us', 'No questions asked', 'pode devolver']) {
    assert.match(semAcentos(frase), DESISTENCIA_EMPURRADA, frase);
  }
  assert.doesNotMatch(semAcentos('Tem 14 dias, a contar da receção, para desistir da compra.'), DESISTENCIA_EMPURRADA);
  for (const m of todas()) {
    for (const parte of [m.assunto, m.texto, m.html]) {
      assert.doesNotMatch(semAcentos(parte), FRASE_PROIBIDA, `${m.aviso}/${m.quem}/${m.lingua}`);
      assert.doesNotMatch(semAcentos(parte), DESISTENCIA_EMPURRADA, `${m.aviso}/${m.quem}/${m.lingua}`);
    }
  }
  // a dona fala sozinha: nunca «nós», nunca «we»
  assert.match('Enviámos a sua encomenda.', PLURAL);
  assert.match('We have shipped it', PLURAL);
  assert.doesNotMatch('As condições estão nos Termos.', PLURAL);
  for (const m of todas()) {
    for (const parte of [m.assunto, m.texto, textoDoHtml(m.html)]) assert.doesNotMatch(parte, PLURAL, `${m.aviso}/${m.quem}/${m.lingua}: ${(PLURAL.exec(parte) || [])[0]}`);
  }
  // a desistência só se diz no «paga» ao cliente
  for (const m of todas().filter((x) => !(x.aviso === 'paga' && x.quem === 'cliente'))) assert.doesNotMatch(m.texto, /desist|withdraw/i, `${m.aviso}/${m.quem}`);
});

/* O contraste (WCAG 2.x): a luminância relativa de cada cor e a razão entre as duas. */
const luminancia = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('as cores: as do site (assets/css/site.css); cada par de texto mede 4,5:1 ou mais, no claro e no escuro; o HTML não usa outras', () => {
  const css = fs.readFileSync(path.resolve(AQUI, '../../../assets/css/site.css'), 'utf8');
  const doSite = (v) => (new RegExp(`--${v}:\\s*(#[0-9a-fA-F]{6})`).exec(css) || [])[1].toLowerCase();
  const C = CORES, E = CORES_ESCURAS;
  assert.equal(C.tinta.toLowerCase(), doSite('tinta'));
  assert.equal(C.tintaSuave.toLowerCase(), doSite('suave'));
  assert.equal(C.fundo.toLowerCase(), doSite('ceu'));
  assert.equal(C.cartao.toLowerCase(), doSite('fundo'));
  assert.equal(C.linha.toLowerCase(), doSite('linha'));
  assert.equal(C.marca.toLowerCase(), doSite('turquesa-funda'));
  const pares = [
    ['texto no cartão', C.tinta, C.cartao], ['texto secundário no cartão', C.tintaSuave, C.cartao], ['ligações no cartão', C.marca, C.cartao],
    ['rodapé no fundo', C.tintaSuave, C.fundo], ['texto do botão', C.botaoTexto, C.marca], ['caixa Multibanco: os números', C.botaoTexto, C.marca],
    ['caixa Multibanco: os rótulos', C.rotuloMarca, C.marca], ['«Atenção»', C.tinta, C.aviso],
    ['escuro: texto no cartão', E.tinta, E.cartao], ['escuro: secundário no cartão', E.tintaSuave, E.cartao], ['escuro: rodapé no fundo', E.tintaSuave, E.fundo],
  ];
  for (const [nome, a, b] of pares) assert.ok(contraste(a, b) >= 4.5, `${nome}: ${contraste(a, b).toFixed(2)}:1`);
  const medidas = new Set([...Object.values(C), ...Object.values(E)].map((x) => x.toUpperCase()));
  for (const m of todas()) {
    for (const [cor] of m.html.matchAll(/#[0-9A-Fa-f]{6}\b/g)) assert.ok(medidas.has(cor.toUpperCase()), `${m.aviso}/${m.quem}: ${cor} não está nas cores medidas`);
  }
});

test('a morada diz o país pelo nome, na língua de quem lê («Portugal»; «Espanha» à loja, «Spain» ao cliente em inglês)', () => {
  const env = envFalso();
  const pt = mensagens(env, 'paga', enc({ cliente: clienteValido({ nif: NIF, pais: 'PT' }) }), EXTRAS);
  assert.ok(pt.cliente.texto.includes('Envio: Rua das Flores, 10, 2.º Esq., 2735-000 Agualva-Cacém, Portugal.'));
  assert.ok(so(textoDoHtml(pt.cliente.html)).includes('2735-000 Agualva-Cacém, Portugal.'));
  assert.ok(pt.loja.texto.includes('2735-000 Agualva-Cacém, Portugal'));
  assert.ok(so(textoDoHtml(pt.loja.html)).includes('2735-000 Agualva-Cacém, Portugal'));
  const espanha = { zona: 'ue', cliente: clienteValido({ nif: NIF, pais: 'ES', cp: '28001', localidade: 'Madrid' }) };
  const en = mensagens(env, 'paga', enc({ ...espanha, lingua: 'en' }), EXTRAS);
  assert.ok(en.cliente.texto.includes('28001 Madrid, Spain.'));
  assert.ok(en.loja.texto.includes('28001 Madrid, Espanha'));
  // nunca o código sozinho
  for (const t of [pt.cliente.texto, pt.loja.texto, en.cliente.texto, en.loja.texto]) assert.ok(!/, (PT|ES)\b/.test(t), 'a morada leva o código do país');
});

/* ---------------------------------------------------------------- a 2.ª entrega: enviada, pronta, anulada pelo painel, reembolsada */

test('enviada: a morada e o registo, em PT e em EN', () => {
  const env = envFalso();
  const pt = mensagens(env, 'enviada', enc({ estado: 'enviada' }), { ...EXTRAS, nota: 'RR123456789PT' });
  assert.equal(pt.loja, null, 'a loja não recebe nada');
  assert.equal(pt.cliente.assunto, 'Enviada — LC-20261207-7K2Q9M');
  assert.ok(so(pt.cliente.texto).includes('Enviei a sua encomenda para Rua das Flores, 10, 2.º Esq., 2735-000 Agualva-Cacém.'));
  assert.ok(so(pt.cliente.texto).includes('Registo: RR123456789PT'));
  assert.ok(so(textoDoHtml(pt.cliente.html)).includes('Registo: RR123456789PT'));
  const en = mensagens(env, 'enviada', enc({ estado: 'enviada', lingua: 'en' }), { ...EXTRAS, nota: 'RR123456789PT' });
  assert.equal(en.cliente.assunto, 'Shipped — LC-20261207-7K2Q9M');
  assert.ok(so(en.cliente.texto).includes("I've sent your order to Rua das Flores"));
  assert.ok(en.cliente.texto.includes('Tracking number: RR123456789PT'));
  assert.ok(so(textoDoHtml(en.cliente.html)).includes('Order shipped'));
  for (const m of [pt.cliente, en.cliente]) for (const parte of [m.assunto, m.texto, textoDoHtml(m.html)]) assert.doesNotMatch(parte, PLURAL);
  // sem registo, não há linha de registo
  const sem = mensagens(env, 'enviada', enc({ estado: 'enviada' }), EXTRAS).cliente;
  assert.ok(!/Registo/.test(sem.texto));
});

test('pronta: «Combino consigo o dia por mensagem», e a loja não recebe nada', () => {
  const env = envFalso();
  const pt = mensagens(env, 'pronta', enc({ estado: 'pronta', entrega: 'atelier' }), EXTRAS);
  assert.equal(pt.loja, null);
  assert.equal(pt.cliente.assunto, 'Pronta — LC-20261207-7K2Q9M');
  assert.ok(pt.cliente.texto.includes('A sua encomenda está pronta. Combino consigo o dia por mensagem.'));
  assert.ok(so(textoDoHtml(pt.cliente.html)).includes('Encomenda pronta'));
  const en = mensagens(env, 'pronta', enc({ estado: 'pronta', entrega: 'atelier', lingua: 'en' }), EXTRAS).cliente;
  assert.equal(en.assunto, 'Ready — LC-20261207-7K2Q9M');
  assert.ok(en.texto.includes("Your order is ready. I'll arrange the day with you by message."));
  assert.ok(so(textoDoHtml(en.html)).includes('Order ready'));
});

test('anulada pelo painel: paga → «vou devolver-lhe o valor»; por pagar → «não precisa de pagar»; com a nota', () => {
  const env = envFalso();
  const paga = mensagens(env, 'anulada', enc({ estado: 'anulada' }), { ...EXTRAS, origem: 'painel', nota: 'A peça partiu-se.' });
  assert.equal(paga.loja, null);
  assert.ok(paga.cliente.texto.includes('A sua encomenda foi anulada. Como já estava paga, vou devolver-lhe o valor e mando-lhe um email quando estiver feito.'));
  assert.ok(paga.cliente.texto.includes('A peça partiu-se.'));
  assert.ok(textoDoHtml(paga.cliente.html).includes('A peça partiu-se.'));
  const porPagar = mensagens(env, 'anulada', pendente({ estado: 'anulada' }), { ...EXTRAS, origem: 'painel' }).cliente;
  assert.ok(porPagar.texto.includes('A sua encomenda foi anulada: não precisa de pagar.'));
  assert.ok(!porPagar.texto.includes('devolver-lhe'));
  const en = mensagens(env, 'anulada', enc({ estado: 'anulada', lingua: 'en' }), { ...EXTRAS, origem: 'painel' }).cliente;
  assert.ok(en.texto.includes("Your order has been cancelled. As it was already paid, I'll refund you and email you when it's done."));
  const enPorPagar = mensagens(env, 'anulada', pendente({ estado: 'anulada', lingua: 'en' }), { ...EXTRAS, origem: 'painel' }).cliente;
  assert.ok(enPorPagar.texto.includes("Your order has been cancelled: you don't need to pay."));
  for (const m of [paga.cliente, porPagar, en, enPorPagar]) for (const parte of [m.assunto, m.texto, textoDoHtml(m.html)]) assert.doesNotMatch(parte, PLURAL);
});

test('anulada sem origem: a frase das reservas fica igual', () => {
  const env = envFalso();
  const m = mensagens(env, 'anulada', enc({ estado: 'anulada', ...umaPeca() }), { ...EXTRAS, nota: 'ignorada' }).cliente;
  assert.ok(m.texto.includes('A sua encomenda foi anulada: a peça já não está disponível e não precisa de pagar.'));
  assert.ok(!m.texto.includes('ignorada'), 'a nota só conta no painel');
});

test('reembolsada: o valor devolvido ao cliente, na língua dele, e o «Reembolso feito: LC-… — 12,50 €» à loja', () => {
  const env = envFalso();
  const e = enc({ estado: 'reembolsada', stripe: { payment_intent: 'pi_1', metodo: 'mb_way', reembolsado_cents: 1250 } });
  const pt = mensagens(env, 'reembolsada', e, EXTRAS);
  assert.equal(pt.cliente.assunto, 'Reembolso feito — LC-20261207-7K2Q9M');
  assert.ok(so(pt.cliente.texto).includes('Devolvi 12,50 € ao meio de pagamento que usou. O banco pode demorar alguns dias a mostrá-lo.'));
  assert.ok(so(textoDoHtml(pt.cliente.html)).includes('Reembolso feito'));
  assert.equal(pt.loja.assunto, 'Reembolso feito: LC-20261207-7K2Q9M — 12,50 €');
  assert.ok(pt.loja.texto.includes('A Stripe devolveu 12,50 € da encomenda LC-20261207-7K2Q9M ao cliente.'));
  assert.ok(pt.loja.texto.includes('Pagamento: MB WAY · Stripe: pi_1'));
  assert.ok(textoDoHtml(pt.loja.html).includes('Reembolso feito'));
  const en = mensagens(env, 'reembolsada', { ...e, lingua: 'en' }, EXTRAS);
  assert.equal(en.cliente.assunto, 'Refund made — LC-20261207-7K2Q9M');
  assert.ok(so(en.cliente.texto).includes("I've refunded €12.50 to the payment method you used. Your bank may take a few days to show it."));
  assert.equal(en.loja.assunto, 'Reembolso feito: LC-20261207-7K2Q9M — 12,50 €', 'a loja é sempre em português');
  // sem o valor devolvido, vale o total da encomenda
  const total = mensagens(env, 'reembolsada', enc({ estado: 'reembolsada' }), EXTRAS);
  assert.equal(total.loja.assunto, 'Reembolso feito: LC-20261207-7K2Q9M — 35,50 €');
  assert.ok(total.cliente.texto.includes('Devolvi 35,50 €'));
});

test('reembolsoFalhou: só à loja, com o valor do último que falhou, o que fazer e o contacto do cliente', () => {
  const env = envFalso();
  const e = enc({ estado: 'reembolsada', lingua: 'en', stripe: { payment_intent: 'pi_1', metodo: 'mb_way', reembolsado_cents: 3550, reembolsos_falhados: [{ id: 're_1', valor_cents: 1000 }, { id: 're_2', valor_cents: 1250 }] } });
  const m = mensagens(env, 'reembolsoFalhou', e, EXTRAS);
  assert.equal(m.cliente, null);
  assert.equal(m.loja.assunto, 'O reembolso falhou: LC-20261207-7K2Q9M — 12,50 €');
  for (const f of ['O reembolso de 12,50 € falhou, e o cliente não recebeu o dinheiro: ficou contigo. Devolve-o de outra forma, por exemplo por MB WAY.', '912 345 678', 'ana.sousa@exemplo.pt', 'Pagamento: MB WAY · Stripe: pi_1']) {
    assert.ok(so(m.loja.texto).includes(f), `o texto não diz «${f}»`);
    assert.ok(so(textoDoHtml(m.loja.html)).includes(f), `o HTML não diz «${f}»`);
  }
});
