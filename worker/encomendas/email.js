/* OS EMAILS DAS ENCOMENDAS, pela Cloudflare (o binding EMAIL). A forma e o envio são os da Chama & Calma; a língua é a
 * da Franja Kids: ao cliente, tudo na língua da encomenda (`enc.lingua`, pt ou en, pelo frasesDe do lingua.js: o
 * português é a chave, o inglês está no en.mjs); à loja, sempre em português.
 *
 * Texto E HTML com os mesmos factos, curtos. A dona fala na primeira pessoa e trata o cliente por «você» («Combino
 * consigo…»): nunca «nós» (em inglês, nunca «we»). Sem anexos, nem PDF nem inline (a Cloudflare entrega os inline
 * vazios): o logótipo e as fotografias das peças vão por endereço absoluto. As notas do cliente e o NIF só vão à loja.
 * A desistência não se empurra: uma frase, a ligação aos Termos e quem vende.
 *
 * Quem chama: o webhook da Stripe e o alarme (paga, multibanco, pagaDepoisDeAnulada, porMarcar, atencao e, no reembolso,
 * reembolsada ou reembolsoFalhou), a anulação das reservas (anulada) e o painel, pelo ecrã «Encomendas» (enviada, pronta e a
 * anulada com origem 'painel'; o painel manda a nota: o registo da encomenda enviada, o porquê da anulada). avisar() manda e devolve o que aconteceu a cada destinatário ({ em, cliente, loja }); o loja.json (a
 * empresa, o prazo e as fotografias) lê-se uma vez por aviso, e se falhar os emails vão na mesma, sem essas partes.
 *
 * ENDEREÇOS: o remetente é «Limas'Crafts» <FROM_EMAIL>; ao cliente, o «Responder para» é a loja; à loja, o cliente.
 */

import { documento, tabelaArtigos, ficha, botao, caixaMultibanco, caixaDeAviso, separador, bloco, h2, p, pequeno, ligacao, esc, linhas } from './email-html.js';
import { frasesDe, linguaValida, PAGINA_DA_ENCOMENDA } from './lingua.js';
import { nomeDoPais } from '../../src/lib/paises.mjs';
import { lerLoja } from './catalogo.js';
import { foiPaga } from './encomenda.js';

export const MARCA = "Limas'Crafts";
const PAGINA_DOS_TERMOS = Object.freeze({ pt: '/termos/', en: '/en/terms/' });

/* ---------------------------------------------------------------- dinheiro e datas */

/* Cêntimos: «12,50 €» em português, «€12.50» em inglês. */
export const eur = (c, lingua = 'pt') => {
  const n = (c / 100).toFixed(2);
  return linguaValida(lingua) === 'en' ? `€${n}` : `${n.replace('.', ',')} €`;
};

const MESES = {
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
/* Os números de uma data na hora de Lisboa (o en-GB só dá os números: os nomes dos meses são nossos). */
const FORMATO_LISBOA = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function partesDeLisboa(ms) {
  if (!Number.isFinite(ms)) return null;
  const o = Object.fromEntries(FORMATO_LISBOA.formatToParts(ms).map((x) => [x.type, x.value]));
  return { dia: Number(o.day), mes: Number(o.month), ano: Number(o.year), hora: o.hour, minuto: o.minute };
}
/* «7 de dezembro de 2026» / «7 December 2026», de um instante ISO. */
export function dataLonga(iso, lingua = 'pt') {
  const d = partesDeLisboa(Date.parse(iso));
  if (!d) return '';
  const l = linguaValida(lingua);
  return l === 'en' ? `${d.dia} ${MESES.en[d.mes - 1]} ${d.ano}` : `${d.dia} de ${MESES.pt[d.mes - 1]} de ${d.ano}`;
}
/* «14/12/2026 às 15:00» / «14/12/2026 at 15:00», de segundos desde 1970 (o expires_at da Stripe). */
export function dataEHora(segundos, lingua = 'pt') {
  const d = partesDeLisboa(segundos * 1000);
  if (!d) return '';
  const dois = (n) => String(n).padStart(2, '0');
  return frasesDe(lingua)('{data} às {hora}', { data: `${dois(d.dia)}/${dois(d.mes)}/${d.ano}`, hora: `${d.hora}:${d.minuto}` });
}

/* ---------------------------------------------------------------- de quem e para onde */

const siteUrl = (env) => String(env.SITE_URL || '').replace(/\/+$/, '');
const logoDe = (env) => env.LOGO_URL || `${siteUrl(env)}/assets/marca/logo-email.png`;
const dominioDe = (env) => siteUrl(env).replace(/^https?:\/\//, '');

/* A caixa da loja: o STORE_EMAIL, ou o empresa.email do loja.json. No ensaio (ENSAIO = "1"), SÓ o STORE_EMAIL dele (a
   caixa de testes, um segredo): sem ele, nenhum email à loja, e nunca a caixa verdadeira que o loja.json publicado traz. */
export const lojaDe = (env, loja) => {
  const propria = String(env.STORE_EMAIL || '').trim();
  if (String(env.ENSAIO || '').trim() === '1') return propria;
  return propria || String((loja && loja.empresa && loja.empresa.email) || '').trim();
};
export const remetenteDe = (env) => ({ email: String(env.FROM_EMAIL || '').trim(), name: MARCA });

/* ---------------------------------------------------------------- as peças comuns */

const METODOS = Object.freeze({ card: 'cartão', mb_way: 'MB WAY', multibanco: 'Multibanco' });
const PAGAMENTOS = Object.freeze({ cartao: 'cartão', mbway: 'MB WAY', multibanco: 'Multibanco' });
const metodoPT = (enc) => METODOS[(enc.stripe || {}).metodo] || PAGAMENTOS[enc.pagamento] || '—';
const pagamentoTexto = (enc) => `Pagamento: ${metodoPT(enc)} · Stripe: ${(enc.stripe || {}).payment_intent || '—'}`;

const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';
/* O país pelo nome, na língua de quem lê (Portugal não está na lista da UE: tem as suas zonas). */
const paisPorNome = (id, lingua) => (id === 'PT' ? 'Portugal' : nomeDoPais(id, linguaValida(lingua)) || id);
export const moradaDe = (c, lingua = 'pt') => [c.morada, [c.cp, c.localidade].filter(Boolean).join(' '), c.pais ? paisPorNome(c.pais, lingua) : ''].filter(Boolean).join(', ');

/* Mais de uma peça (mais de uma linha, ou uma linha com mais de uma unidade): as frases vão no plural. */
const variasPecas = (enc) => (enc.linhas || []).length > 1 || (enc.linhas || []).some((l) => l.qtd > 1);

/* O que o cliente e a loja vêem de cada peça: «2 × Caneca», a opção por baixo e o preço da linha; a loja vê ainda a
   fotografia que o loja.json tem para a peça (um endereço absoluto). */
function filasDe(enc, lingua, fotos = null) {
  return (enc.linhas || []).map((l) => ({
    nome: `${l.qtd} × ${l.nome}`,
    detalhe: l.opcao || '',
    valor: eur(l.qtd * l.preco, lingua),
    foto: fotos && typeof fotos[l.id] === 'string' && /^https:\/\//.test(fotos[l.id]) ? fotos[l.id] : null,
  }));
}
/* Os portes (só no envio) e o total. */
function totaisDe(enc, t, lingua) {
  return {
    extras: enc.entrega === 'envio' ? [[t('Portes'), enc.portes ? eur(enc.portes, lingua) : t('Grátis')]] : [],
    total: [t('Total'), eur(enc.total, lingua)],
  };
}
function pecasTexto(filas, totais, titulo) {
  return [
    titulo,
    ...filas.flatMap((f) => [`  ${f.nome} — ${f.valor}`, ...(f.detalhe ? [`      ${f.detalhe}`] : [])]),
    ...totais.extras.map(([k, v]) => `  ${k}: ${v}`),
    `  ${totais.total[0]}: ${totais.total[1]}`,
  ];
}

/* A ligação à página da encomenda (na língua dela). */
const ligacaoDaEncomenda = (env, enc) => (enc.chave ? `${siteUrl(env)}${PAGINA_DA_ENCOMENDA[linguaValida(enc.lingua)]}?e=${encodeURIComponent(enc.id)}&c=${encodeURIComponent(enc.chave)}` : null);

/* A entrega, numa frase: no envio, para onde vai; no atelier, que o dia se combina por mensagem. */
function entregaFrase(enc, t) {
  if (enc.entrega === 'atelier') return t('Levanta no atelier: combino consigo o dia por mensagem.');
  const morada = moradaDe(enc.cliente || {}, enc.lingua);
  return morada ? t('Envio: {morada}.', { morada }) : t('Envio.');
}

/* O fim do «Encomenda paga»: a livre resolução numa frase (sem a empurrar), a ligação aos Termos e quem vende. */
function condicoes(env, enc, t, loja) {
  const termos = `${siteUrl(env)}${PAGINA_DOS_TERMOS[linguaValida(enc.lingua)]}#livre-resolucao`;
  const e = (loja && loja.empresa) || {};
  // quem vende, com a morada (a confirmação por email tem de a dizer; vem do loja.json, como nos Termos)
  const morada = typeof e.morada === 'string' ? e.morada.trim() : '';
  const vendido = !e.nome ? ''
    : e.nif && morada ? t('Vendido por {nome}, NIF {nif}, {morada}.', { nome: e.nome, nif: e.nif, morada })
      : e.nif ? t('Vendido por {nome}, NIF {nif}.', { nome: e.nome, nif: e.nif }) : t('Vendido por {nome}.', { nome: e.nome });
  const frase = t('Tem 14 dias, a contar da receção, para desistir da compra.');
  const marca = '\u0001termos\u0001';
  const aCondicao = t('As condições estão nos {termos}.', { termos: marca });
  return {
    texto: [`${frase} ${t('As condições estão nos {termos}.', { termos: t('Termos') })} ${termos}`, ...(vendido ? [vendido] : [])],
    html: [`${esc(frase)} ${esc(aCondicao).replace(marca, ligacao(termos, t('Termos')))}`, ...(vendido ? [esc(vendido)] : [])],
  };
}

/* A referência Multibanco para mostrar: «123 456 789» (guarda-se como a Stripe a deu). */
const referenciaDe = (r) => { const d = String(r ?? '').replace(/\s/g, ''); return /^\d{9}$/.test(d) ? d.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : String(r ?? ''); };

/* ---------------------------------------------------------------- o email ao cliente */

/* O prazo do loja.json está escrito para entrar a meio de uma frase nos Termos (minúscula, sem ponto): no email vai
   como frase própria. */
function comoFrase(texto) {
  const t = String(texto).trim();
  if (!t) return '';
  const frase = t[0].toLocaleUpperCase() + t.slice(1);
  return /[.!?…]$/.test(frase) ? frase : `${frase}.`;
}


/* Inteiro: a saudação, a frase do aviso, a nota (se a houver), as peças, a entrega e o prazo (no «paga»), a referência
   Multibanco, o botão, as condições e o contacto. Nunca as notas nem o NIF do cliente. */
function emailCliente(env, enc, loja, { assunto, titulo, frase, nota = '', comEntrega = false, comCondicoes = false, multibanco = null }) {
  const lingua = linguaValida(enc.lingua);
  const t = frasesDe(lingua);
  const nome = primeiroNome((enc.cliente || {}).nome);
  const ola = nome ? t('Olá {nome},', { nome }) : t('Olá,');
  const subtitulo = t('Encomenda {id} · {data}', { id: enc.id, data: dataLonga(enc.criada, lingua) });
  const ver = ligacaoDaEncomenda(env, enc);
  const filas = filasDe(enc, lingua);
  const totais = totaisDe(enc, t, lingua);
  const entrega = comEntrega ? entregaFrase(enc, t) : '';
  const prazo = comEntrega && loja && loja.prazo && typeof loja.prazo[lingua] === 'string' ? comoFrase(loja.prazo[lingua]) : '';
  const cond = comCondicoes ? condicoes(env, enc, t, loja) : null;
  const mb = multibanco ? [
    [t('Entidade'), multibanco.entidade, true],
    [t('Referência'), referenciaDe(multibanco.referencia), true],
    [t('Valor'), eur(Number.isInteger(multibanco.valor) ? multibanco.valor : enc.total, lingua)],
    ...(multibanco.validade ? [[t('Válida até'), dataEHora(multibanco.validade, lingua)]] : []),
  ] : null;
  const contacto = t('Qualquer dúvida, responda a este email.');
  const texto = [
    ola,
    '',
    frase,
    ...(nota ? ['', nota] : []),
    '',
    ...pecasTexto(filas, totais, t('PEÇAS')),
    '',
    ...(entrega ? [t('ENTREGA'), `  ${entrega}`, ...(prazo ? [`  ${prazo}`] : []), ''] : []),
    ...(mb ? [t('PAGAR POR MULTIBANCO'), ...mb.map(([k, v]) => `  ${k}: ${v}`), ''] : []),
    ...(ver ? [`${t('Ver a encomenda')}: ${ver}`, ''] : []),
    ...(cond ? [...cond.texto, ''] : []),
    contacto,
    MARCA,
  ].join('\n');
  const corpo = [
    bloco(p(esc(ola)) + p(esc(frase), !nota) + (nota ? p(linhas(nota), true) : '')),
    tabelaArtigos({ filas, ...totais }),
    entrega ? bloco(h2(t('Entrega')) + p(esc(entrega), !prazo) + (prazo ? p(esc(prazo), true) : '')) : '',
    mb ? caixaMultibanco(mb) : '',
    ver ? botao(ver, t('Ver a encomenda')) : '',
    separador(),
    bloco((cond ? cond.html.map((x) => pequeno(x)).join('') : '') + pequeno(esc(contacto)) + pequeno(esc(MARCA), true), '14px 40px 0 40px'),
  ].join('');
  const rodape = t('Recebeu este email porque fez uma encomenda em {dominio}. É sobre a sua encomenda, não é publicidade.', { dominio: dominioDe(env) });
  const html = documento({ lingua, assunto, preheader: frase, titulo, subtitulo, corpo, logo: logoDe(env), marca: MARCA, rodape });
  return { assunto, texto, html };
}

/* ---------------------------------------------------------------- o email à loja (sempre em português) */

/* Uma linha de «Atenção» por cada peça que o pagamento apanhou já vendida ou em falta (a forma das saltadas: R19). */
export function atencoesDe(saltadas) {
  return (Array.isArray(saltadas) ? saltadas : []).flatMap((s) => {
    if (s.motivo === 'fora-de-venda') return [`Atenção: ${s.nome} já não estava à venda quando o pagamento entrou. Reembolsa ou combina com o cliente.`];
    if (s.motivo === 'faltam') return [`Atenção: ${s.nome}: havia ${s.havia ?? 0} e foram pagas ${s.qtd}. Reembolsa ou combina com o cliente.`];
    return [];
  });
}

const subtituloDaLoja = (enc) => `Encomenda ${enc.id} · ${dataLonga(enc.criada, 'pt')}`;
const RODAPE_DA_LOJA = 'Email automático da loja online. Responder a este email é responder ao cliente.';

/* Tudo o que a loja precisa para fazer a encomenda: as peças (com a fotografia, quando a há), a entrega, o cliente (o
   telefone e o email tocam-se, o NIF, as notas e a língua) e, no topo, os «Atenção». */
function emailLojaCompleto(env, enc, loja, { assunto, titulo, cabecalho, atencoes = [] }) {
  const c = enc.cliente || {};
  const filas = filasDe(enc, 'pt', loja && loja.fotos);
  const totais = totaisDe(enc, frasesDe('pt'), 'pt');
  const morada = enc.entrega === 'envio' ? moradaDe(c, 'pt') : '';
  const tel = String(c.telefone || '').replace(/[^\d+]/g, '');
  const entregaLinhas = enc.entrega === 'atelier'
    ? ['Levantamento no atelier: combinar o dia por mensagem.']
    : ['Envio', ...(morada ? [morada] : [])];
  const clientePares = [
    ['Nome', c.nome || '—'],
    ['Telefone', c.telefone || '—'],
    ['Email', c.email || '—'],
    ...(morada ? [['Morada', morada]] : []),
    ['NIF', c.nif || '(não indicado)'],
    ['Língua do cliente', linguaValida(enc.lingua) === 'en' ? 'Inglês' : 'Português'],
    ...(enc.notas ? [['Notas', enc.notas]] : []),
  ];
  const valorHtml = ([k, v]) => [k,
    k === 'Telefone' && tel ? ligacao(`tel:${tel}`, v)
      : k === 'Email' && c.email ? ligacao(`mailto:${c.email}`, v)
        : k === 'Notas' ? linhas(v) : esc(v)];
  const texto = [
    ...atencoes,
    ...(atencoes.length ? [''] : []),
    cabecalho,
    '',
    ...pecasTexto(filas, totais, 'PEÇAS'),
    '',
    'ENTREGA',
    ...entregaLinhas.map((x) => `  ${x}`),
    '',
    'CLIENTE',
    ...clientePares.map(([k, v]) => `  ${k}: ${String(v).replace(/\n/g, '\n    ')}`),
    '',
    pagamentoTexto(enc),
  ].join('\n');
  const corpo = [
    atencoes.length ? caixaDeAviso(atencoes) : '',
    bloco(p(esc(cabecalho), true)),
    tabelaArtigos({ filas, ...totais }),
    bloco(h2('Entrega') + entregaLinhas.map((x, i) => p(esc(x), i === entregaLinhas.length - 1)).join('')),
    bloco(h2('Cliente'), '20px 40px 0 40px'),
    ficha(clientePares.map((par) => valorHtml(par))),
    separador(),
    bloco(pequeno(esc(pagamentoTexto(enc)), true), '14px 40px 0 40px'),
  ].join('');
  const html = documento({ lingua: 'pt', assunto, preheader: atencoes[0] || cabecalho, titulo, subtitulo: subtituloDaLoja(enc), corpo, logo: logoDe(env), marca: MARCA, rodape: RODAPE_DA_LOJA });
  return { assunto, texto, html };
}

/* Um aviso curto à loja: os «Atenção» (se os houver), umas frases, a encomenda e o pagamento (para o encontrar na
   Stripe). */
function emailLojaCurto(env, enc, { assunto, titulo, atencoes = [], frases = [] }) {
  const c = enc.cliente || {};
  const encomenda = `Encomenda ${enc.id}: ${c.nome || '—'}, ${eur(enc.total, 'pt')}.`;
  const texto = [...atencoes, ...frases, '', encomenda, pagamentoTexto(enc)].filter((x, i, a) => !(x === '' && (i === 0 || a[i - 1] === ''))).join('\n');
  const corpo = [
    atencoes.length ? caixaDeAviso(atencoes) : '',
    frases.length ? bloco(frases.map((f, i) => p(esc(f), i === frases.length - 1)).join('')) : '',
    bloco(p(esc(encomenda)) + pequeno(esc(pagamentoTexto(enc)), true), '14px 40px 0 40px'),
  ].join('');
  const html = documento({ lingua: 'pt', assunto, preheader: atencoes[0] || frases[0] || encomenda, titulo, subtitulo: subtituloDaLoja(enc), corpo, logo: logoDe(env), marca: MARCA, rodape: RODAPE_DA_LOJA });
  return { assunto, texto, html };
}

/* ---------------------------------------------------------------- os avisos */

const nomesDe = (lista) => (Array.isArray(lista) ? lista : []).map((x) => (x && typeof x === 'object' ? x.nome : x)).filter(Boolean);

export const AVISOS = {
  paga: (env, enc, { loja }) => {
    const t = frasesDe(linguaValida(enc.lingua));
    const atencoes = atencoesDe(enc.verificacao && enc.verificacao.saltadas);
    const total = eur(enc.total, 'pt');
    return {
      cliente: emailCliente(env, enc, loja, {
        assunto: `${t('Encomenda paga')} — ${enc.id}`,
        titulo: t('Encomenda paga'),
        frase: t('Recebi o seu pagamento. Obrigada pela encomenda!'),
        comEntrega: true,
        comCondicoes: true,
      }),
      loja: emailLojaCompleto(env, enc, loja, {
        assunto: `${atencoes.length ? 'Atenção: ' : ''}Encomenda paga ${enc.id} — ${total}`,
        titulo: 'Encomenda paga',
        cabecalho: `Encomenda paga ${enc.id} — ${total}.`,
        atencoes,
      }),
    };
  },
  // A referência Multibanco: o pagamento ainda não entrou. Sem email à loja: ela sabe quando pagar.
  multibanco: (env, enc, { loja }) => {
    const t = frasesDe(linguaValida(enc.lingua));
    const mb = (enc.stripe || {}).multibanco;
    const guardada = mb && mb.validade
      ? (variasPecas(enc)
        ? t('As peças ficam guardadas até {validade}.', { validade: dataEHora(mb.validade, enc.lingua) })
        : t('A peça fica guardada até {validade}.', { validade: dataEHora(mb.validade, enc.lingua) }))
      : '';
    return {
      cliente: emailCliente(env, enc, loja, {
        assunto: `${t('Falta pagar')} — ${enc.id}`,
        titulo: t('Falta pagar'),
        frase: t('Para concluir a encomenda, pague a referência Multibanco abaixo. Assim que o pagamento entrar, mando-lhe um email.'),
        nota: guardada,
        multibanco: mb,
      }),
      loja: null,
    };
  },
  // Pelo painel (extras.origem === 'painel'): a frase diz se há dinheiro a devolver; extras.nota é o porquê, tal e qual.
  // Sem origem, a anulação das reservas, só com a frase de sempre.
  anulada: (env, enc, { loja, origem, nota }) => {
    const t = frasesDe(linguaValida(enc.lingua));
    const doPainel = origem === 'painel';
    const frase = doPainel
      ? (foiPaga(enc)
        ? t('A sua encomenda foi anulada. Como já estava paga, vou devolver-lhe o valor e mando-lhe um email quando estiver feito.')
        : t('A sua encomenda foi anulada: não precisa de pagar.'))
      : (variasPecas(enc)
        ? t('A sua encomenda foi anulada: as peças já não estão disponíveis e não precisa de pagar.')
        : t('A sua encomenda foi anulada: a peça já não está disponível e não precisa de pagar.'));
    return {
      cliente: emailCliente(env, enc, loja, {
        assunto: `${t('Anulada')} — ${enc.id}`,
        titulo: t('Encomenda anulada'),
        frase,
        nota: doPainel && typeof nota === 'string' ? nota.trim() : '',
      }),
      loja: null,
    };
  },
  // Pelo painel: a Clarisa marcou a encomenda como enviada. extras.nota é o número de registo (opcional).
  enviada: (env, enc, { loja, nota }) => {
    const t = frasesDe(linguaValida(enc.lingua));
    const registo = typeof nota === 'string' ? nota.trim() : '';
    const morada = moradaDe(enc.cliente || {}, enc.lingua);
    return {
      cliente: emailCliente(env, enc, loja, {
        assunto: `${t('Enviada')} — ${enc.id}`,
        titulo: t('Encomenda enviada'),
        frase: t('Enviei a sua encomenda para {morada}.', { morada }),
        nota: registo ? t('Registo: {registo}', { registo }) : '',
      }),
      loja: null,
    };
  },
  // Pelo painel: pronta para levantar no atelier.
  pronta: (env, enc, { loja }) => {
    const t = frasesDe(linguaValida(enc.lingua));
    return {
      cliente: emailCliente(env, enc, loja, {
        assunto: `${t('Pronta')} — ${enc.id}`,
        titulo: t('Encomenda pronta'),
        frase: t('A sua encomenda está pronta. Combino consigo o dia por mensagem.'),
      }),
      loja: null,
    };
  },
  // O reembolso feito (o charge.refunded total do webhook, venha do painel ou do Dashboard da Stripe): ao cliente e à
  // loja. O valor é o que a Stripe diz ter devolvido; sem ele, o total da encomenda.
  reembolsada: (env, enc, { loja }) => {
    const lingua = linguaValida(enc.lingua);
    const t = frasesDe(lingua);
    const devolvido = (enc.stripe || {}).reembolsado_cents;
    const valor = Number.isFinite(devolvido) && devolvido > 0 ? devolvido : enc.total;
    return {
      cliente: emailCliente(env, enc, loja, {
        assunto: `${t('Reembolso feito')} — ${enc.id}`,
        titulo: t('Reembolso feito'),
        frase: t('Devolvi {valor} ao meio de pagamento que usou. O banco pode demorar alguns dias a mostrá-lo.', { valor: eur(valor, lingua) }),
      }),
      loja: emailLojaCurto(env, enc, {
        assunto: `Reembolso feito: ${enc.id} — ${eur(valor)}`,
        titulo: 'Reembolso feito',
        frases: [`A Stripe devolveu ${eur(valor)} da encomenda ${enc.id} ao cliente.`, pagamentoTexto(enc)],
      }),
    };
  },
  // O reembolso que falhou depois de pedido (refund.failed): só à loja, com tudo do cliente, para lhe devolver o dinheiro
  // de outra forma. O cliente ouve-o dela.
  reembolsoFalhou: (env, enc, { loja }) => {
    const falhado = ((enc.stripe || {}).reembolsos_falhados || []).at(-1);
    const valor = eur(falhado ? falhado.valor_cents : enc.total);
    return {
      cliente: null,
      loja: emailLojaCompleto(env, enc, loja, {
        assunto: `O reembolso falhou: ${enc.id} — ${valor}`,
        titulo: 'O reembolso falhou',
        cabecalho: `O reembolso de ${valor} falhou, e o cliente não recebeu o dinheiro: ficou contigo. Devolve-o de outra forma, por exemplo por MB WAY.`,
      }),
    };
  },
  // Um pagamento que chega a uma encomenda já anulada não se festeja com o cliente: a loja é que tem de o devolver.
  pagaDepoisDeAnulada: (env, enc, { loja }) => ({
    cliente: null,
    loja: emailLojaCompleto(env, enc, loja, {
      assunto: `Pagamento numa encomenda anulada: ${enc.id} — ${eur(enc.total, 'pt')}`,
      titulo: 'Pagamento numa encomenda anulada',
      cabecalho: `O pagamento da encomenda ${enc.id} (${eur(enc.total, 'pt')}) entrou depois de a encomenda ser anulada. É preciso devolvê-lo: reembolsa-o na Stripe.`,
    }),
  }),
  // O painel não deixou gravar a venda há 1 hora (extras.pecas: os nomes; sem eles, as da encomenda). Não pede nada à
  // loja: enquanto a venda espera, o livro já bloqueia no site as peças pagas.
  porMarcar: (env, enc, extras) => {
    const nomes = nomesDe(extras.pecas);
    const pecas = (nomes.length ? nomes : nomesDe(enc.linhas)).join(', ');
    return {
      cliente: null,
      loja: emailLojaCurto(env, enc, {
        assunto: `Venda por marcar no painel: ${pecas} (${enc.id})`,
        titulo: 'Venda por marcar no painel',
        frases: [
          `Não consegui marcar no painel a venda de: ${pecas}.`,
          'Continuo a tentar e, até lá, o site não volta a vender o que foi pago.',
          'Não é preciso mexer no painel: a venda fica marcada assim que der.',
        ],
      }),
    };
  },
  // O «Atenção» sozinho (um pagamento que o alarme apanhou, sem o resto do email da loja).
  atencao: (env, enc, extras) => ({
    cliente: null,
    loja: emailLojaCurto(env, enc, { assunto: `Atenção: encomenda ${enc.id}`, titulo: 'Atenção', atencoes: atencoesDe(extras.saltadas) }),
  }),
};

/* As mensagens de um aviso, sem as mandar (os testes lêem-nas). `extras.loja`: o loja.json (ou null). */
export function mensagens(env, aviso, enc, extras = {}) {
  const f = AVISOS[aviso];
  return f ? f(env, enc, { ...extras, loja: extras.loja || null }) : { cliente: null, loja: null };
}

/* ---------------------------------------------------------------- o envio */

/* O «Responder para» só vai quando é outro endereço: igual ao destinatário (o ensaio, onde a loja e o cliente são a
   mesma caixa) é a marca das burlas, e o filtro manda-o para o Spam. */
export const responderPara = (para, responderA) => {
  const r = String(responderA || '').trim();
  return r && r.toLowerCase() !== String(para || '').trim().toLowerCase() ? r : undefined;
};

/* Pela Cloudflare (Email Sending, o binding EMAIL). Sem ele, ou sem remetente, não se manda nada e a encomenda fica
   na mesma: 'sem chave' / 'sem remetente' (não são falhas: a Stripe não tem de reentregar por isso). */
export async function enviar(env, { para, assunto, texto, html, responderA }) {
  if (!env.EMAIL || typeof env.EMAIL.send !== 'function') { console.log('email não enviado (sem o binding EMAIL):', assunto); return 'sem chave'; }
  const de = remetenteDe(env);
  if (!de.email) { console.error('email não enviado (sem FROM_EMAIL):', assunto); return 'sem remetente'; }
  try {
    await env.EMAIL.send({ from: de, to: para, subject: assunto, text: texto, html, replyTo: responderPara(para, responderA) });
    return 'enviado';
  } catch (e) {
    console.error('a Cloudflare recusou o email', e && e.code, assunto, e && e.message);
    return 'falhou';
  }
}

/* Manda os emails de um aviso e diz o que aconteceu a cada um: 'enviado' | 'falhou' | 'sem chave' | 'sem remetente' |
   'sem email' (o cliente) | 'sem destinatário' (a loja) | 'não se aplica' (o aviso não tem esse email).
   `extras.so` ({ cliente, loja }): num reenvio, só para os que falharam da outra vez. */
export async function avisar(env, aviso, enc, extras = {}) {
  let loja = null;
  try { loja = await lerLoja(env); } catch (e) { console.error('o loja.json não se leu (os emails vão sem as fotografias, o prazo e quem vende):', e && e.message); }
  const email = (enc.cliente || {}).email;
  const caixa = lojaDe(env, loja);
  const m = mensagens(env, aviso, enc, { ...extras, loja });
  const so = extras.so || null;
  const [cliente, paraLoja] = await Promise.all([
    (so && !so.cliente) || !m.cliente ? 'não se aplica'
      : !email ? 'sem email'
        : enviar(env, { para: email, ...m.cliente, responderA: caixa || undefined }),
    (so && !so.loja) || !m.loja ? 'não se aplica'
      : !caixa ? 'sem destinatário'
        : enviar(env, { para: caixa, ...m.loja, responderA: email || undefined }),
  ]);
  return { em: new Date().toISOString(), cliente, loja: paraLoja };
}

export const falhou = (r) => Boolean(r) && (r.cliente === 'falhou' || r.loja === 'falhou');

/* O resultado de um reenvio junto ao do envio anterior: o que já tinha ido fica como estava. */
export function juntarAvisos(antes, depois) {
  if (!antes) return depois;
  return { em: depois.em, cliente: antes.cliente === 'falhou' ? depois.cliente : antes.cliente, loja: antes.loja === 'falhou' ? depois.loja : antes.loja };
}
