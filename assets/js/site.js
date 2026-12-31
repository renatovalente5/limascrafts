/* Limas'Crafts — o que mexe no site: o pedido (guardado só neste browser, o mesmo nas duas línguas), as opções da ficha,
   os separadores da loja (mudam no sítio), o envio do pedido e da encomenda por email ou pelo Instagram, as
   fotografias que passam na capa do início, as coisas que entram ao descer na página, e a lista das línguas e o menu do
   telemóvel (fecham com Escape e com um toque fora).
   Os textos saem na língua da página (<html lang>): português ou inglês. */
(function () {
  'use strict';
  var H = document.documentElement;
  var EN = /^en/.test(H.lang);
  var BASE = H.dataset.base || '';
  var EMAIL = H.dataset.email;
  var IG = H.dataset.ig;
  var API = H.dataset.api || '';   // o Worker das encomendas (só nas construções com pagamento no site)
  var CHAVE = 'limascrafts:pedido';
  var CHAVE_PAGAMENTO = 'limascrafts:checkout';   // a encomenda que está na página da Stripe: só neste separador, sem dados pessoais
  var CHAVE_DADOS = 'limascrafts:dados';   // o que se escreveu no pedido, de quem já foi pagar: só neste separador, até ficar paga
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var dinheiro = function (n) { return Number.isInteger(n) ? String(n) : n.toFixed(2); };
  var euros = EN
    ? function (n) { return '€' + dinheiro(n); }
    : function (n) { return dinheiro(n).replace('.', ',') + ' €'; };
  // «20 de dezembro» / «20 December», no dia de Lisboa
  var diaDeData = function (d) { return isNaN(d) ? '' : d.toLocaleDateString(EN ? 'en-GB' : 'pt-PT', { timeZone: 'Europe/Lisbon', day: 'numeric', month: 'long' }); };
  var aspas = function (nome) { return /[«“]/.test(nome) ? nome : (EN ? '“' + nome + '”' : '«' + nome + '»'); };
  var T = EN ? {
    pedido: function (n) { return n ? 'Your order, ' + n + (n === 1 ? ' piece' : ' pieces') : 'Your order, empty'; },
    unicaJa: 'This piece is one of a kind and is already in your order.',
    todasJa: function (m) { return m === 1 ? 'I only have one, and it is already in your order.' : 'The ' + m + ' I have are already in your order.'; },
    soTenho: function (m) { return 'I only have ' + m + ': your order now has ' + m + '.'; },
    juntei: function (n) { return 'Added ' + n + ' more to your order.'; },
    noPedido: function (nome) { return aspas(nome) + ' is in your order.'; },
    semPreco: 'price to be confirmed',
    unica: 'One of a kind',
    menos: 'One less',
    mais: 'One more',
    tirar: 'Remove',
    esgotada: 'Sold out — no longer available',
    comPreco: function (v) { return 'Pieces with a price: <strong>' + v + '</strong>. '; },
    restantes: 'I’ll confirm the price of the others and the shipping in my reply.',
    restantesSo: 'I’ll confirm the price of the others in my reply.',
    total: function (v) { return 'Total for the pieces: <strong>' + v + '</strong> (shipping not included).'; },
    portesNaResposta: 'I’ll confirm the shipping in my reply.',
    acima: function (kg) { return 'Over ' + kg + ', I’ll confirm the shipping in my reply.'; },
    pecas: function (v) { return 'Pieces: ' + v + '. '; },
    portes: function (para, v) { return 'Shipping ' + para + ': ' + v + '. '; },
    gratis: 'free',
    totalFinal: function (v) { return 'Total: <strong>' + v + '</strong>.'; },
    totalAtelier: function (v) { return 'Total: <strong>' + v + '</strong> (collected at the studio, no shipping).'; },
    linhaPortes: function (para, v) { return 'Shipping ' + para + ': ' + v; },
    linhaTotal: function (v) { return 'Total: ' + v; },
    fechoPagar: 'Could you tell me how to pay? Thank you!',
    fechoTotal: 'Could you tell me the total and how to pay? Thank you!',
    fechoPortes: 'Could you tell me the total with shipping and how to pay? Thank you!',
    atelier: 'I’ll collect it at the studio in Paderne',
    envio: 'send it to my address',
    mensagem: function (linhas, fd, entrega, fecho) {
      return 'Hello Clarisa! I’d like to order:\n\n' + linhas +
        '\n\nName: ' + (fd.get('nome') || '') + '\nTown and country: ' + (fd.get('local') || '') + '\nDelivery: ' + entrega +
        (fd.get('notas') ? '\nNotes: ' + fd.get('notas') : '') +
        '\n\n' + fecho;
    },
    assunto: "Order — Limas'Crafts",
    copiei: 'Your order is copied: paste it into the Instagram chat.',
    ideia: function (fd) {
      return 'Hello Clarisa!\n\nI’d like a custom piece:\n' + (fd.get('ideia') || '') +
        (fd.get('quando') ? '\n\nWhen for: ' + fd.get('quando') : '') + '\n\n' + (fd.get('nome') || '');
    },
    assuntoIdeia: 'Custom order',
    // ——— pagar no site ———
    esgotadaLinha: 'Sold out',
    reservada: 'Reserved: someone is paying for it; please try again shortly.',
    reservadaAte: function (dia) { return 'Reserved until ' + dia + '.'; },
    motivos: {
      'sem-peso': 'One of the pieces has no weight yet. Send me the order and I’ll reply with the shipping.',
      acima: 'The order is over the weight I can ship. Send me the order and we’ll sort it out.',
      'sem-preco': 'I don’t have the shipping for this weight yet. Send me the order and I’ll reply with the shipping.',
      'peca-sem-preco': 'One of the pieces has no price on the site. Send me the order and I’ll reply with the total.',
    },
    abrindo: 'Opening the payment page…',
    semRede: 'I couldn’t open the payment page (no internet connection?). Please try again shortly.',
    mbwayTelefone: 'MB WAY needs a Portuguese mobile number.',
    semResposta: 'I couldn’t open the payment page. Please try again shortly.',
    // ——— a página da encomenda ———
    verPedido: 'View order',
    verPecas: 'See the pieces',
    paga: function (id) { return 'Thank you! Order ' + id + ' is paid. I’ve emailed you a summary.'; },
    mbPague: 'Pay at a Multibanco machine or in your banking app.',
    mbEmail: 'I’ve also emailed you these details.',
    mbGuardada: function (dia, varias) { return (varias ? 'The pieces are' : 'The piece is') + ' held for you until ' + dia + '.'; },
    trocar: 'Pay another way',
    trocarNota: function (varias) { return 'Would you rather pay by card or MB WAY? I’ll cancel this reference and ' + (varias ? 'the pieces go' : 'the piece goes') + ' back to your order.'; },
    trocarFalhou: 'I couldn’t cancel the reference just now. Please try again shortly.',
    entidade: 'Entity',
    referencia: 'Reference',
    valor: 'Amount',
    validade: 'Valid until',
    naoFeito: function (um) { return 'The payment didn’t go through. ' + (um ? 'The piece is' : 'The pieces are') + ' still in your order.'; },
    cancelou: function (um) { return 'You cancelled the payment. ' + (um ? 'The piece is' : 'The pieces are') + ' still in your order.'; },
    porSaber: 'I couldn’t check whether the payment went through. If it did, I’ll email you a summary. If not, please try again shortly.',
    aConfirmar: 'Confirming the payment…',
    semConfirmacao: 'I haven’t had confirmation of the payment yet. As soon as it arrives, I’ll email you a summary.',
    naoEncontrei: 'I couldn’t find this order.',
    semDados: 'Your order appears here once you’ve placed it.',
    semLigacao: 'I couldn’t check the order just now. Please try again shortly.',
    anulada: 'This order has been cancelled.',
    reembolsada: 'The payment for this order has been refunded.',
  } : {
    pedido: function (n) { return n ? 'O pedido, ' + n + (n === 1 ? ' peça' : ' peças') : 'O pedido, vazio'; },
    unicaJa: 'Esta peça é única e já está no pedido.',
    todasJa: function (m) { return m === 1 ? 'Só tenho uma e já está no pedido.' : 'As ' + m + ' que tenho já estão no pedido.'; },
    soTenho: function (m) { return 'Só tenho ' + m + ': ficaram ' + m + ' no pedido.'; },
    juntei: function (n) { return 'Juntei mais ' + n + ' ao pedido.'; },
    noPedido: function (nome) { return aspas(nome) + ' está no pedido.'; },
    semPreco: 'preço a confirmar',
    unica: 'Peça única',
    menos: 'Menos uma',
    mais: 'Mais uma',
    tirar: 'Tirar',
    esgotada: 'Esgotada — já não está disponível',
    comPreco: function (v) { return 'Peças com preço: <strong>' + v + '</strong>. '; },
    restantes: 'Confirmo o preço das restantes e os portes na resposta.',
    restantesSo: 'Confirmo o preço das restantes na resposta.',
    total: function (v) { return 'Total das peças: <strong>' + v + '</strong> (sem portes).'; },
    portesNaResposta: 'Confirmo os portes na resposta.',
    acima: function (kg) { return 'Acima de ' + kg + ', confirmo os portes na resposta.'; },
    pecas: function (v) { return 'Peças: ' + v + '. '; },
    portes: function (para, v) { return 'Portes ' + para + ': ' + v + '. '; },
    gratis: 'grátis',
    totalFinal: function (v) { return 'Total: <strong>' + v + '</strong>.'; },
    totalAtelier: function (v) { return 'Total: <strong>' + v + '</strong> (levantamento no atelier, sem portes).'; },
    linhaPortes: function (para, v) { return 'Portes ' + para + ': ' + v; },
    linhaTotal: function (v) { return 'Total: ' + v; },
    fechoPagar: 'Pode dizer-me como pagar? Obrigado/a!',
    fechoTotal: 'Pode dizer-me o total e como pagar? Obrigado/a!',
    fechoPortes: 'Pode dizer-me o total com os portes e como pagar? Obrigado/a!',
    atelier: 'levanto no atelier, em Paderne',
    envio: 'envio para a minha morada',
    mensagem: function (linhas, fd, entrega, fecho) {
      return 'Olá Clarisa! Gostava de encomendar:\n\n' + linhas +
        '\n\nNome: ' + (fd.get('nome') || '') + '\nLocalidade: ' + (fd.get('local') || '') + '\nEntrega: ' + entrega +
        (fd.get('notas') ? '\nNotas: ' + fd.get('notas') : '') +
        '\n\n' + fecho;
    },
    assunto: "Pedido — Limas'Crafts",
    copiei: 'Copiei o pedido: cole-o na conversa do Instagram.',
    ideia: function (fd) {
      return 'Olá Clarisa!\n\nGostava de uma peça por encomenda:\n' + (fd.get('ideia') || '') +
        (fd.get('quando') ? '\n\nPara quando: ' + fd.get('quando') : '') + '\n\n' + (fd.get('nome') || '');
    },
    assuntoIdeia: 'Encomenda personalizada',
    // ——— pagar no site ———
    esgotadaLinha: 'Esgotada',
    reservada: 'Reservada: alguém está a pagá-la; volte a tentar daqui a pouco.',
    reservadaAte: function (dia) { return 'Reservada até ' + dia + '.'; },
    motivos: {
      'sem-peso': 'Uma das peças ainda não tem peso. Mande-me o pedido e respondo com os portes.',
      acima: 'O pedido passa do peso que consigo enviar. Mande-me o pedido e combinamos.',
      'sem-preco': 'Ainda não tenho os portes para este peso. Mande-me o pedido e respondo com os portes.',
      'peca-sem-preco': 'Uma das peças não tem preço no site. Mande-me o pedido e respondo com o total.',
    },
    abrindo: 'A abrir o pagamento…',
    semRede: 'Não consegui abrir o pagamento (sem ligação à internet?). Tente outra vez daqui a pouco.',
    mbwayTelefone: 'O MB WAY precisa de um telemóvel português.',
    semResposta: 'Não consegui abrir o pagamento. Tente outra vez daqui a pouco.',
    // ——— a página da encomenda ———
    verPedido: 'Ver o pedido',
    verPecas: 'Ver as peças',
    paga: function (id) { return 'Obrigada! A encomenda ' + id + ' está paga. Mandei-lhe um email com o resumo.'; },
    mbPague: 'Pague num multibanco ou na app do seu banco.',
    mbEmail: 'Mandei-lhe também estes dados por email.',
    mbGuardada: function (dia, varias) { return (varias ? 'As peças ficam guardadas' : 'A peça fica guardada') + ' até ' + dia + '.'; },
    trocar: 'Pagar de outra forma',
    trocarNota: function (varias) { return 'Prefere pagar com cartão ou MB WAY? Cancelo esta referência e ' + (varias ? 'as peças voltam' : 'a peça volta') + ' ao seu pedido.'; },
    trocarFalhou: 'Não consegui cancelar a referência agora. Tente outra vez daqui a pouco.',
    entidade: 'Entidade',
    referencia: 'Referência',
    valor: 'Valor',
    validade: 'Validade',
    naoFeito: function (um) { return 'O pagamento não chegou a ser feito. ' + (um ? 'A peça continua' : 'As peças continuam') + ' no seu pedido.'; },
    cancelou: function (um) { return 'Cancelou o pagamento. ' + (um ? 'A peça continua' : 'As peças continuam') + ' no seu pedido.'; },
    porSaber: 'Não consegui ver se o pagamento ficou feito. Se pagou, mando-lhe um email com o resumo. Se não, tente outra vez daqui a pouco.',
    aConfirmar: 'A confirmar o pagamento…',
    semConfirmacao: 'Ainda não recebi a confirmação do pagamento. Quando chegar, mando-lhe um email com o resumo.',
    naoEncontrei: 'Não encontrei esta encomenda.',
    semDados: 'Aqui aparece a sua encomenda depois de a fazer.',
    semLigacao: 'Não consegui ver a encomenda agora. Tente outra vez daqui a pouco.',
    anulada: 'Esta encomenda foi anulada.',
    reembolsada: 'O pagamento desta encomenda foi devolvido.',
  };
  // as provas automáticas trocam estas duas (window.__abrirEmail / __abrirIg); no site abrem o email e o Instagram
  var abrirEmail = function (u) { if (window.__abrirEmail) window.__abrirEmail(u); else location.href = u; };
  var abrirIg = function (u) { if (window.__abrirIg) window.__abrirIg(u); else window.open(u, '_blank', 'noopener'); };

  // ——— a contagem das visitas: só no site a sério (o <body> traz data-contar, o /visita do Worker das encomendas). Uma
  // vez por página carregada, o caminho e o nome do sítio de onde a pessoa veio ('' sem referrer); sem cookies e sem nada
  // guardado no browser. Recarregar ou voltar atrás não é outra visita: a página diz o próprio site. Os browsers
  // comandados por programas (navigator.webdriver) não contam. Vem antes do resto, e nunca estraga a página. ———
  try {
    var contarEm = document.body && document.body.dataset.contar;
    if (contarEm && navigator.sendBeacon && !navigator.webdriver) {
      var veioDe = '';
      try {
        var chegou = (performance.getEntriesByType('navigation')[0] || {}).type;
        veioDe = /^(reload|back_forward)$/.test(chegou) ? location.hostname : document.referrer ? new URL(document.referrer).hostname : '';
      } catch (e) { veioDe = ''; }
      navigator.sendBeacon(contarEm, new Blob([JSON.stringify({ c: location.pathname, o: veioDe })], { type: 'text/plain' }));
    }
  } catch (e) { /* a contagem nunca estraga a página */ }

  // ——— aviso curto (role=status) ———
  var avisoT;
  function avisar(t) {
    var a = $('.aviso');
    if (!a) return;
    a.textContent = t;
    a.hidden = false;
    a.classList.add('aviso--visivel');
    clearTimeout(avisoT);
    avisoT = setTimeout(function () { a.classList.remove('aviso--visivel'); setTimeout(function () { a.hidden = true; }, 300); }, 3600);
  }

  // ——— o pedido ———
  function ler() { try { return JSON.parse(localStorage.getItem(CHAVE) || '[]') || []; } catch (e) { return []; } }
  function gravar(l) { try { localStorage.setItem(CHAVE, JSON.stringify(l)); } catch (e) { /* sem armazenamento */ } contar(); }
  // Quantas se podem pedir de uma peça: o «maximo» do pecas.json (ou o data-maximo da ficha); sem ele, 1 numa peça
  // única e 20 nas outras, como antes. As opções de uma peça contam juntas.
  function maximoDe(p) { return typeof p.maximo === 'number' && p.maximo >= 1 ? p.maximo : (p.unica ? 1 : 20); }
  function noPedido(l, id) { return l.reduce(function (s, i) { return s + (i.id === id ? i.qtd || 1 : 0); }, 0); }
  function umaPeca() { return ler().reduce(function (n, i) { return n + (i.qtd || 1); }, 0) === 1; }
  function contar() {
    var n = ler().reduce(function (s, i) { return s + (i.qtd || 1); }, 0);
    $$('[data-pedido-contador]').forEach(function (c) { c.textContent = n; c.hidden = n < 1; });
    $$('[data-pedido-ligacao]').forEach(function (a) { a.setAttribute('aria-label', T.pedido(n)); });
  }

  // ——— a ficha: fotografias, opções, quantidade e «Juntar ao pedido» ———
  function mostrarFoto(nome) {
    var g = $('[data-galeria]');
    var alvo = g && nome && $('[data-foto-nome="' + nome + '"]', g);
    if (alvo) alvo.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }

  $$('form[data-peca]').forEach(function (f) {
    var unica = f.dataset.unica === '1';
    var maximo = maximoDe({ maximo: parseInt(f.dataset.maximo, 10), unica: unica });
    var q = $('input[name="quantidade"]', f);
    var legenda = $('[data-opcao-escolhida]', f);
    $$('input[name="opcao"]', f).forEach(function (r) {
      r.addEventListener('change', function () {
        if (legenda) legenda.textContent = r.dataset.rotulo;
        if (r.dataset.foto) mostrarFoto(r.dataset.foto);
      });
    });
    if (q) {
      var acerta = function (d) { var v = Math.max(1, Math.min(maximo, (parseInt(q.value, 10) || 1) + d)); q.value = v; };
      $('[data-menos]', f).addEventListener('click', function () { acerta(-1); });
      $('[data-mais]', f).addEventListener('click', function () { acerta(1); });
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var op = $('input[name="opcao"]:checked', f);
      var quer = maximo <= 1 || !q ? 1 : Math.max(1, parseInt(q.value, 10) || 1);
      var l = ler();
      var cabe = Math.max(0, maximo - noPedido(l, f.dataset.peca));
      var item = { id: f.dataset.peca, opcao: op ? op.value : null, qtd: Math.min(quer, cabe) };
      var j = l.find(function (i) { return i.id === item.id && i.opcao === item.opcao; });
      if (!cabe) { avisar(unica ? T.unicaJa : T.todasJa(maximo)); }
      else {
        if (j) j.qtd = (j.qtd || 1) + item.qtd; else l.push(item);
        gravar(l);
        avisar(quer > cabe ? T.soTenho(maximo) : j ? T.juntei(item.qtd) : T.noPedido(f.dataset.nome));
      }
      var ok = $('[data-juntado]', f);
      if (ok) ok.hidden = false;
    });
  });

  // ——— a página do pedido ———
  var P = $('[data-pedido]');
  if (P) {
    var lista = $('[data-pedido-lista]', P), vazio = $('[data-pedido-vazio]', P), form = $('[data-pedido-form]', P), total = $('[data-pedido-total]', P);
    var dados = $('[data-pedido-dados]', P), fecho = $('[data-pedido-fecho]', P);
    var catalogo = null;
    var PAGAR = Boolean(API) && form.hasAttribute('data-pagamento');   // o pedido paga-se no site (a conta decide, a cada mudança)
    // O que impede de pagar uma peça agora (peça → frase): o /disponivel ao abrir (`disp`, por peça) e o que o /checkout
    // recusou (`forcadas`). Uma peça que saiu do site (escondida) sai do pedido em silêncio; uma esgotada fica, mas não conta.
    var disp = {}, forcadas = {};
    var diaDe = function (iso) { return diaDeData(new Date(iso)); };
    var foraDe = function (l) {
      var fora = {};
      l.forEach(function (i) {
        var p = catalogo[i.id], d = disp[i.id];
        if (!p || p.esgotada || fora[i.id]) return;
        if (d && maximoDe(p) - (d.reservadas || 0) - (d.vendidas || 0) < noPedido(l, i.id)) {
          fora[i.id] = (d.vendidas || 0) >= maximoDe(p) ? T.esgotadaLinha : d.multibanco && diaDe(d.ate) ? T.reservadaAte(diaDe(d.ate)) : T.reservada;
        } else if (forcadas[i.id]) fora[i.id] = forcadas[i.id];
      });
      return fora;
    };
    var disponiveis = function (l) { var fora = foraDe(l); return l.filter(function (i) { return !catalogo[i.id].esgotada && !fora[i.id]; }); };
    // ——— os portes por peso: a tabela vem no data-portes do formulário e a conta é a de src/lib/portes.mjs
    // (assets/js/portes.js → window.LimasPortes). Sem a conta, sem a tabela ou sem o peso de alguma peça, os portes
    // confirmam-se na resposta, como antes. Os portes grátis (uma zona com «gratis_a_partir») contam com o preço das
    // peças, por isso cada peça leva o peso, a quantidade e o preço. ———
    var TABELA = null;
    try { TABELA = form.dataset.portes ? JSON.parse(form.dataset.portes) : null; } catch (e) { TABELA = null; }
    var zonasBox = $('[data-pedido-zonas]', form);
    var escolha = function (nome) { var r = $('input[name="' + nome + '"]:checked', form); return r ? r.value : null; };
    var zonaDe = function (id) { return TABELA && id ? TABELA.zonas.find(function (z) { return z.id === id; }) || null : null; };
    var kg = function (g) { var v = g / 1000; var s = Number.isInteger(v) ? String(v) : v.toFixed(1); return (EN ? s : s.replace('.', ',')) + ' kg'; };
    var portesDe = function (d) {
      if (escolha('entrega') === 'atelier') return { estado: 'atelier' };
      var z = zonaDe(escolha('zona'));
      if (!z || !window.LimasPortes) return { estado: 'sem-tabela' };
      var r = window.LimasPortes.calcularPortes(TABELA, d.map(function (i) { return { peso: catalogo[i.id].peso, qtd: i.qtd, preco: catalogo[i.id].preco }; }), z.id);
      r.para = z.para;
      return r;
    };
    var contas = function (d) {
      return {
        semPreco: d.some(function (i) { return typeof catalogo[i.id].preco !== 'number'; }),
        soma: d.reduce(function (s, i) { var p = catalogo[i.id].preco; return s + (typeof p === 'number' ? p * i.qtd : 0); }, 0),
        portes: portesDe(d),
      };
    };
    // ——— pagar no site: a conta em cêntimos (a do Worker, que cobra), e o que o formulário pede a cada conta ———
    // `ajuste`: os portes e o total que o /checkout deu (409 «preços»), para esta entrega, esta zona e ESTAS linhas
    // (`linhasChave`); mudar uma delas, ou as linhas que contam (uma que sai), volta à conta da página, com os preços de
    // cada peça que o Worker deu.
    var ajuste = null;
    var linhasChave = function (d) { return d.map(function (i) { return i.id + '|' + (i.opcao || '') + '|' + i.qtd; }).join(','); };
    var contaPagar = function (d) {
      if (!window.LimasPortes || !TABELA) return null;
      var entrega = escolha('entrega'), zona = escolha('zona');
      var r = window.LimasPortes.contasDoPedido(TABELA, d.map(function (i) { var p = catalogo[i.id]; return { preco: p.preco, peso: p.peso, qtd: i.qtd }; }), entrega, zona);
      if (r.pagavel && ajuste && ajuste.entrega === entrega && ajuste.zona === zona && ajuste.linhas === linhasChave(d)) {
        r.total = ajuste.total; r.portes = ajuste.portes; r.subtotal = ajuste.total - ajuste.portes;
      }
      return r;
    };
    // os campos servem a «pagar» ou à «mensagem» (o email e o Instagram), com envio ou no atelier, e na UE: o data-so
    var ligarCampos = function () {
      var envio = escolha('entrega') !== 'atelier';
      var ok = { pagar: form.dataset.modo === 'pagar', mensagem: form.dataset.modo === 'mensagem', envio: envio, ue: envio && escolha('zona') === 'ue' };
      $$('[data-so]', form).forEach(function (el) {
        var on = el.dataset.so.split(' ').every(function (c) { return ok[c]; });
        el.hidden = !on;
        if (el.tagName === 'FIELDSET') el.disabled = !on;
        else $$('input, select, textarea', el).forEach(function (x) { x.disabled = !on; });
      });
    };
    var bPagar = $('[data-pagar]', form), bEmail = $('[data-enviar="email"]', form), bIg = $('[data-enviar="instagram"]', form);
    var motivoP = $('[data-pedido-motivo]', form), avisoP = $('[data-pedido-aviso]', form);
    // paga-se no site quando a conta fecha (ou só falta a zona); senão ficam os botões de sempre, com a frase do porquê
    var decidir = function (d) {
      var r = d.length ? contaPagar(d) : null;
      var modo = r && (r.pagavel || r.motivo === 'sem-zona') ? 'pagar' : 'mensagem';
      var motivo = modo === 'mensagem' && r ? T.motivos[r.motivo] || '' : '';
      form.dataset.modo = modo;
      ligarCampos();
      bPagar.hidden = modo !== 'pagar';
      bEmail.hidden = bIg.hidden = modo !== 'mensagem';
      motivoP.textContent = motivo;
      motivoP.hidden = !motivo;
      $$('input[name="zona"]', form).forEach(function (z) { z.required = Boolean(r && r.motivo === 'sem-zona'); });
    };
    var desenharTotal = function () {
      var d = disponiveis(ler().filter(function (i) { return catalogo[i.id]; }));
      if (zonasBox) zonasBox.hidden = escolha('entrega') === 'atelier';
      if (PAGAR) decidir(d);
      if (!d.length) { total.innerHTML = ''; return; }
      var c = contas(d), p = c.portes;
      var comPreco = c.soma ? T.comPreco(euros(c.soma)) : '';
      var cp = PAGAR ? contaPagar(d) : null;
      if (cp && cp.pagavel) {
        var z = zonaDe(escolha('zona'));
        total.innerHTML = cp.portesInfo === null
          ? T.totalAtelier(euros(cp.total / 100))
          : T.pecas(euros(cp.subtotal / 100)) + T.portes(z ? z.para : '', cp.portes ? euros(cp.portes / 100) : T.gratis) + T.totalFinal(euros(cp.total / 100));
      } else if (p.estado === 'atelier') total.innerHTML = c.semPreco ? comPreco + T.restantesSo : T.totalAtelier(euros(c.soma));
      else if (p.estado === 'ok' || p.estado === 'gratis') {
        var v = p.estado === 'gratis' ? T.gratis : euros(p.preco);
        total.innerHTML = c.semPreco
          ? comPreco + T.portes(p.para, v) + T.restantesSo
          : T.pecas(euros(c.soma)) + T.portes(p.para, v) + T.totalFinal(euros(c.soma + p.preco));
      } else {
        total.innerHTML = c.semPreco ? comPreco + T.restantes
          : T.total(euros(c.soma)) + ' ' + (p.estado === 'acima' ? T.acima(kg(p.maximo)) : T.portesNaResposta);
      }
    };
    form.addEventListener('change', function (e) {
      if (catalogo && (e.target.name === 'entrega' || e.target.name === 'zona')) { ajuste = null; desenharTotal(); }
    });
    var acertar = function (l) {
      var usadas = {}, mudou = false;
      var out = l.filter(function (i) {
        var p = catalogo[i.id];
        if (!p || p.esgotada) return true;
        var resta = maximoDe(p) - (usadas[i.id] || 0);
        if (resta < 1) { mudou = true; return false; }
        var q = Math.max(1, Math.min(i.qtd || 1, resta));
        if (q !== i.qtd) { i.qtd = q; mudou = true; }
        usadas[i.id] = (usadas[i.id] || 0) + q;
        return true;
      });
      if (mudou) gravar(out);
      return out;
    };
    var desenhar = function () {
      var l = acertar(ler()).filter(function (i) { return catalogo[i.id]; });
      var d = disponiveis(l), fora = foraDe(l);
      // as peças estão dentro do formulário: ele só se esconde com o pedido vazio; sem nenhuma peça que se possa pagar,
      // ficam as peças (com o «Tirar») e saem os dados e o fecho
      vazio.hidden = l.length > 0;
      form.hidden = l.length < 1;
      dados.hidden = fecho.hidden = d.length < 1;
      lista.innerHTML = l.map(function (i, k) {
        var p = catalogo[i.id];
        var o = p.opcoes && i.opcao ? p.opcoes.valores.find(function (v) { return v.id === i.opcao; }) : null;
        var f = (o && o.foto) || p.foto;
        if (p.esgotada) {
          return '<article class="item item--esgotada" data-k="' + k + '">' +
            '<a class="item__foto" href="' + p.url + '"><img src="' + f + '" width="96" height="120" alt=""></a>' +
            '<div class="item__texto"><a class="item__nome" href="' + p.url + '">' + escapar(p.nome) + '</a>' +
            (o ? '<span class="item__opcao">' + escapar(p.opcoes.rotulo) + ': ' + escapar(o.rotulo) + '</span>' : '') +
            '<span class="item__esgotada">' + T.esgotada + '</span></div>' +
            '<div class="item__acoes"><button type="button" class="item__tirar" data-k-tirar="' + k + '">' + T.tirar + '</button></div></article>';
        }
        var preco = fora[i.id] ? '<span class="item__esgotada">' + escapar(fora[i.id]) + '</span>'
          : '<span class="item__preco">' + (typeof p.preco === 'number' ? euros(p.preco * i.qtd) : '<span class="por-confirmar">' + T.semPreco + '</span>') + '</span>';
        return '<article class="item' + (fora[i.id] ? ' item--esgotada' : '') + '" data-k="' + k + '">' +
          '<a class="item__foto" href="' + p.url + '"><img src="' + f + '" width="96" height="120" alt=""></a>' +
          '<div class="item__texto"><a class="item__nome" href="' + p.url + '">' + escapar(p.nome) + '</a>' +
          (o ? '<span class="item__opcao">' + escapar(p.opcoes.rotulo) + ': ' + escapar(o.rotulo) + '</span>' : '') +
          (p.unica ? '<span class="item__opcao">' + T.unica + '</span>' : '') +
          preco + '</div>' +
          '<div class="item__acoes">' +
          (maximoDe(p) <= 1 ? '' : '<div class="quantidade quantidade--pequena"><button type="button" data-k-menos="' + k + '" aria-label="' + T.menos + '">−</button><span aria-live="polite">' + i.qtd + '</span><button type="button" data-k-mais="' + k + '" aria-label="' + T.mais + '"' + (noPedido(l, i.id) >= maximoDe(p) ? ' disabled' : '') + '>+</button></div>') +
          '<button type="button" class="item__tirar" data-k-tirar="' + k + '">' + T.tirar + '</button></div></article>';
      }).join('');
      desenharTotal();
    };
    // um só ouvinte na lista (os botões nascem de novo a cada desenho)
    lista.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-k-mais],[data-k-menos],[data-k-tirar]');
      if (!b) return;
      var ls = ler().filter(function (i) { return catalogo[i.id]; });
      var k = +(b.dataset.kMais || b.dataset.kMenos || b.dataset.kTirar);
      ajuste = null;
      delete forcadas[ls[k].id];
      if (b.dataset.kTirar !== undefined) ls.splice(k, 1);
      else if (b.dataset.kMais !== undefined) { if (noPedido(ls, ls[k].id) < maximoDe(catalogo[ls[k].id])) ls[k].qtd += 1; }
      else ls[k].qtd = Math.max(1, ls[k].qtd - 1);
      gravar(ls); desenhar();
    });
    // Quem volta da Stripe sem pagar com a seta do browser (o «Voltar» da página dela vai para a página da encomenda):
    // primeiro fecha-se a encomenda que ficou a meio, que segura as peças; só depois se vê o que está livre, e diz-se o que
    // aconteceu. Sem resposta não se pergunta: as peças da própria pessoa apareciam como reservadas por outra.
    // Só se sabe onde a pessoa está com a página parada: no iPhone, a que vem da memória volta ao topo e só uns 100 ms depois
    // desce para onde estava; a que se abre de novo só lá volta quando acaba de carregar. No máximo, espera-se 6 segundos.
    var parada = function () {
      return new Promise(function (ok) {
        var quieta = function () { setTimeout(ok, 300); };
        if (document.readyState === 'complete') { quieta(); return; }
        window.addEventListener('load', quieta, { once: true });
        setTimeout(ok, 6000);
      });
    };
    var verAMeio = function (fechar) {
      var quieta = parada();
      fechar.then(function (ficou) {
        if (ficou !== 'aberta') carregarDisponivel();
        if (ficou) quieta.then(function () { dizerVolta(ficou === 'fechada' ? T.cancelou(umaPeca()) : T.porSaber); });
      });
    };
    var aoAbrir = PAGAR ? fecharAMeio() : Promise.resolve('');
    fetch(BASE + '/pecas.json').then(function (r) { return r.json(); }).then(function (j) {
      catalogo = {}; j.forEach(function (p) { catalogo[p.id] = p; }); desenhar();
      verAMeio(aoAbrir);
    }).catch(function () { vazio.hidden = false; });
    // o que o livro das reservas diz das peças do pedido. Se falhar, a página segue sem avisos (o /checkout confere tudo)
    var carregarDisponivel = function () {
      if (!PAGAR || !catalogo) return;
      var ids = [];
      ler().forEach(function (i) { if (catalogo[i.id] && !catalogo[i.id].esgotada && ids.indexOf(i.id) < 0) ids.push(i.id); });
      if (!ids.length) return;
      fetch(API + '/disponivel?ids=' + ids.map(encodeURIComponent).join(','))
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.pecas && typeof j.pecas === 'object') { disp = j.pecas; desenhar(); } })
        .catch(function () { /* sem avisos */ });
    };

    var texto = function () {
      var fd = new FormData(form);
      var l = disponiveis(ler().filter(function (i) { return catalogo[i.id]; }));
      var linhas = l.map(function (i) {
        var p = catalogo[i.id];
        var o = p.opcoes && i.opcao ? p.opcoes.valores.find(function (v) { return v.id === i.opcao; }) : null;
        return '• ' + p.nome + (o ? ' (' + p.opcoes.rotulo + ': ' + o.rotulo + ')' : '') + ' × ' + i.qtd + (typeof p.preco === 'number' ? ' — ' + euros(p.preco * i.qtd) : '');
      });
      var c = contas(l), p = c.portes;
      var sabidos = p.estado === 'ok' || p.estado === 'gratis' || p.estado === 'atelier';   // os portes (ou não há portes)
      var fim = [];
      if (p.estado === 'ok' || p.estado === 'gratis') fim.push(T.linhaPortes(p.para, p.estado === 'gratis' ? T.gratis : euros(p.preco)));
      if (sabidos && !c.semPreco) fim.push(T.linhaTotal(euros(c.soma + (p.estado === 'ok' ? p.preco : 0))));
      var z = zonaDe(escolha('zona'));
      var entrega = p.estado === 'atelier' ? T.atelier : T.envio + (z ? ' (' + z.nome + ')' : '');
      return T.mensagem(linhas.join('\n') + (fim.length ? '\n\n' + fim.join('\n') : ''), fd, entrega,
        sabidos ? (c.semPreco ? T.fechoTotal : T.fechoPagar) : T.fechoPortes);
    };
    // ——— pagar no site: o POST /checkout (a página manda o total que mostra; o Worker refaz a conta e responde) ———
    // O MB WAY está sempre à vista, mas só serve com um telemóvel português (a mesma regra do Worker: 91, 92, 93 ou 96,
    // com ou sem o +351). Sem ele, a frase fica no telefone ao pagar, sem chamar o Worker.
    var telefone = $('input[name="telefone"]', form);
    var telefonePortugues = function (t) { return /^9[1236]\d{7}$/.test(String(t || '').replace(/[\s\-().]/g, '').replace(/^(\+351|00351)/, '')); };
    // Quem volta sem pagar abre o pedido de novo (o «Voltar» da Stripe passa pela página da encomenda; o Safari nem sempre
    // guarda esta), e os campos vinham vazios. O que se escreveu guarda-se ao ir pagar e, daí em diante, a cada mudança: uma
    // morada corrigida nunca volta à antiga. Os termos aceitam-se outra vez.
    var ESCRITOS = ['nome', 'email', 'telefone', 'nif', 'morada', 'cp', 'localidade', 'pais', 'notas'], ESCOLHIDOS = ['entrega', 'zona', 'pagamento'];
    var guardarDados = function () {
      var d = {};
      ESCRITOS.forEach(function (k) { if (form.elements[k]) d[k] = form.elements[k].value; });
      ESCOLHIDOS.forEach(function (k) { d[k] = escolha(k); });
      try { sessionStorage.setItem(CHAVE_DADOS, JSON.stringify(d)); } catch (err) { /* sem armazenamento */ }
    };
    var dadosGuardados = function () { try { return JSON.parse(sessionStorage.getItem(CHAVE_DADOS) || 'null'); } catch (err) { return null; } };
    if (PAGAR) {
      var d0 = dadosGuardados();
      if (d0) {
        ESCRITOS.forEach(function (k) { if (typeof d0[k] === 'string' && form.elements[k]) form.elements[k].value = d0[k]; });
        ESCOLHIDOS.forEach(function (k) { $$('input[name="' + k + '"]', form).forEach(function (x) { if (x.value === d0[k]) x.checked = true; }); });
      }
      form.addEventListener('change', function () { if (dadosGuardados()) guardarDados(); });
      // uma frase que o Worker deu a um campo sai quando a pessoa o muda
      var limparFrase = function (e) {
        $$('[name="' + e.target.name + '"]', form).forEach(function (x) { if (x.setCustomValidity) x.setCustomValidity(''); });
        if (e.target.name === 'pagamento' && telefone) telefone.setCustomValidity('');   // a frase do MB WAY só vale com ele
      };
      form.addEventListener('input', limparFrase);
      form.addEventListener('change', limparFrase);
    }
    var dizer = function (frase) {
      bPagar.parentNode.before(avisoP);
      avisoP.textContent = frase;
      avisoP.hidden = false;
      avisoP.scrollIntoView({ block: 'nearest' });
    };
    // O aviso a quem voltou sem pagar vê-se onde a pessoa está: no topo; ou, se voltou ao pé do botão de pagar, por cima dele
    // (com o resumo ao lado, preso ao ecrã, no princípio do resumo: numa janela baixa, o fundo dele não se vê).
    var dizerVolta = function (frase) {
      if (bPagar.disabled) return;   // já carregou outra vez em pagar
      var resumo = $('[data-pedido-resumo]', form);
      var noTopo = form.getBoundingClientRect().top >= (parseFloat(getComputedStyle(H).scrollPaddingTop) || 0);
      if (!noTopo && getComputedStyle(resumo).position !== 'sticky') {
        dizer(frase);
        bPagar.scrollIntoView({ block: 'nearest' });   // o aviso empurra-o para baixo: veem-se os dois
      } else {
        if (noTopo) form.before(avisoP); else resumo.prepend(avisoP);
        avisoP.textContent = frase;
        avisoP.hidden = false;
      }
      avisoP.scrollIntoView({ block: 'nearest' });
    };
    var rotuloPagar = bPagar && $('span', bPagar), textoPagar = rotuloPagar && rotuloPagar.textContent;
    var prontoPagar = function () { bPagar.disabled = false; rotuloPagar.textContent = textoPagar; };
    // o Worker recusou o pedido (409): preços novos (confirmar), uma peça que já não está livre, ou outro motivo
    var recusado = function (j, enviadas, entrega, zona) {
      if (j.motivo === 'precos' && Array.isArray(j.linhas) && Number.isInteger(j.total_cents)) {
        j.linhas.forEach(function (x) { if (x && catalogo[x.id] && typeof x.preco === 'number') catalogo[x.id].preco = x.preco; });
        ajuste = { entrega: entrega, zona: zona, linhas: linhasChave(enviadas), total: j.total_cents, portes: Number.isInteger(j.portes_cents) ? j.portes_cents : 0 };
        desenhar();
      } else if (Number.isInteger(j.linha) && enviadas[j.linha]) {
        forcadas[enviadas[j.linha].id] = j.motivo === 'reservada' ? T.reservada : T.esgotadaLinha;
        desenhar();
        if (j.motivo === 'reservada') carregarDisponivel();   // uma reserva de Multibanco diz até quando
      }
      dizer(j.erro || T.semResposta);
    };
    // o Worker recusou um campo (400): a frase fica nele
    var marcarCampo = function (j) {
      var x = form.elements[j.campo];
      if (x && !x.setCustomValidity && x.item) x = x.item(0);   // um grupo de bolinhas: a primeira
      if (!x || !x.setCustomValidity || x.disabled || x.type === 'hidden' || x.offsetParent === null) { dizer(j.erro); return; }
      x.setCustomValidity(j.erro);
      x.reportValidity();
    };
    var pagar = function () {
      avisoP.hidden = true;
      $$('input, select', form).forEach(function (x) { x.setCustomValidity(''); });
      if (!form.reportValidity()) return;
      if (escolha('pagamento') === 'mbway' && telefone && !telefonePortugues(telefone.value)) {
        telefone.setCustomValidity(T.mbwayTelefone);
        telefone.reportValidity();
        return;
      }
      var l = disponiveis(ler().filter(function (i) { return catalogo[i.id]; }));
      var c = l.length ? contaPagar(l) : null;
      if (!c || !c.pagavel) return;
      var entrega = escolha('entrega'), zona = escolha('zona');
      var valor = function (n) { var x = form.elements[n]; return x && !x.disabled ? String(x.value).trim() : ''; };
      var cliente = { nome: valor('nome'), email: valor('email'), telefone: valor('telefone') };
      ['morada', 'cp', 'localidade', 'pais', 'nif'].forEach(function (k) { if (valor(k)) cliente[k] = valor(k); });
      var corpo = {
        lingua: EN ? 'en' : 'pt',
        linhas: l.map(function (i) { return { id: i.id, opcao: i.opcao || null, qtd: i.qtd }; }),
        entrega: entrega, cliente: cliente, pagamento: escolha('pagamento'), termos: true, total_cents: c.total,
      };
      if (entrega === 'envio') corpo.zona = zona;
      if (valor('notas')) corpo.notas = valor('notas');
      bPagar.disabled = true;
      rotuloPagar.textContent = T.abrindo;
      // se a pessoa voltou da Stripe sem pagar, primeiro fecha-se essa encomenda (senão a reserva dela travava a peça)
      fecharAMeio().then(function () { return fetch(API + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }); })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { estado: r.status, j: j || {} }; }); })
        .then(function (x) {
          var j = x.j;
          if (x.estado === 200 && typeof j.url === 'string' && /^https?:\/\//.test(j.url)) {
            if (j.encomenda && j.chave) guardarAMeio(j.encomenda, j.chave);
            guardarDados();
            location.href = j.url;
            return;
          }
          prontoPagar();
          if (x.estado === 409) recusado(j, l, entrega, zona);
          else if (x.estado === 400 && j.campo) marcarCampo(j);
          else dizer(j.erro || T.semResposta);
        })
        .catch(function () { prontoPagar(); dizer(T.semRede); });
    };
    // ao voltar atrás para esta página (a memória do browser), o botão não fica em «A abrir o pagamento…»
    window.addEventListener('pageshow', function (e) {
      if (!PAGAR || !e.persisted) return;
      prontoPagar();
      verAMeio(fecharAMeio());
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (PAGAR && form.dataset.modo === 'pagar') { pagar(); return; }
      if (!form.reportValidity()) return;
      abrirEmail('mailto:' + EMAIL + '?subject=' + encodeURIComponent(T.assunto) + '&body=' + encodeURIComponent(texto()));
    });
    if (bIg) bIg.addEventListener('click', function () {
      if (!form.reportValidity()) return;
      var t = texto();
      var abrir = function () { abrirIg('https://ig.me/m/' + IG); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { avisar(T.copiei); abrir(); }, function () { abrir(); });
      } else { abrir(); }
    });
  }
  // ——— a encomenda: para onde a Stripe devolve a pessoa (?e=&c=&s= depois de pagar; ?cancelado=&c= no «Voltar») ———
  // O Worker só diz o que a pessoa já sabe: sem email, telefone nem morada.
  var Q = $('section[data-encomenda]');
  if (Q && API) {
    var corpoQ = $('[data-encomenda-corpo]', Q), qs = new URLSearchParams(location.search);
    var PAGAS = ['paga', 'pronta', 'enviada', 'entregue'];
    var ligacaoPedido = '<p><a class="botao botao--principal" href="' + BASE + (EN ? '/order/' : '/pedido/') + '">' + T.verPedido + '</a></p>';
    var ligacaoLoja = '<p><a class="botao botao--secundario" href="' + BASE + (EN ? '/shop/' : '/loja/') + '">' + T.verPecas + '</a></p>';
    var mostrar = function (html) { corpoQ.innerHTML = html; };
    var visto = false;
    largarAMeio();   // chegou: o «Voltar» já não desiste
    // O cesto esvazia-se só no regresso da Stripe (o endereço leva a sessão, `s`; o do email não), numa encomenda paga ou
    // com a referência Multibanco, e uma só vez por encomenda: o email abre-se meses depois, com outro cesto à espera.
    var VISTAS = 'limascrafts:encomendas-vistas';
    var esvaziarUmaVez = function (id) {
      var l = [];
      try { l = JSON.parse(localStorage.getItem(VISTAS) || '[]'); } catch (err) { l = []; }
      if (!Array.isArray(l)) l = [];
      if (l.indexOf(id) >= 0) return;
      l.push(id);
      try { localStorage.setItem(VISTAS, JSON.stringify(l.slice(-20))); } catch (err) { /* sem armazenamento */ }
      gravar([]);
    };
    var desenharQ = function (e, tentativa, devolvida, chaveQ) {
      visto = true;
      var id = '<strong class="encomenda__numero">' + escapar(e.id) + '</strong>';
      var mb = e.estado === 'pendente' && e.multibanco;
      if (PAGAS.indexOf(e.estado) >= 0) { largarDados(); if (devolvida && e.estado === 'paga') esvaziarUmaVez(e.id); mostrar('<p>' + T.paga(id) + '</p>' + ligacaoLoja); }
      else if (mb) {
        if (devolvida) esvaziarUmaVez(e.id);
        // várias peças (a regra do email do Worker): mais de uma linha, ou uma linha com mais de uma unidade
        var varias = (e.linhas || []).length > 1 || (e.linhas || []).some(function (x) { return x.qtd > 1; });
        var dia = mb.validade ? diaQ(mb.validade) : '';
        // a referência como nos multibancos e no email: 123 456 789
        var ref = String(mb.referencia).replace(/\s/g, '').replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');
        var linhaMb = function (rotulo, valor) { return '<div><dt>' + rotulo + '</dt><dd>' + escapar(valor) + '</dd></div>'; };
        mostrar('<p>' + T.mbPague + '</p><dl class="multibanco">' + linhaMb(T.entidade, mb.entidade) + linhaMb(T.referencia, ref) +
          (Number.isInteger(mb.valor) ? linhaMb(T.valor, euros(mb.valor / 100)) : '') + (dia ? linhaMb(T.validade, dia) : '') + '</dl>' +
          '<p>' + T.mbEmail + (dia ? ' ' + T.mbGuardada(dia, varias) : '') + '</p>' +
          // «Pagar de outra forma»: só com a chave (o endereço da Stripe e o do email têm-na; o ?s= sozinho não)
          (chaveQ ? '<p>' + T.trocarNota(varias) + '</p><p><button type="button" class="botao botao--secundario" data-trocar>' + T.trocar + '</button></p>' +
            '<p data-trocar-erro role="status" hidden></p>' : '') + ligacaoLoja);
        var bt = chaveQ && $('[data-trocar]', corpoQ);
        if (bt) bt.addEventListener('click', function () { trocarPagamento(e, chaveQ, bt); });
      }
      else if (e.estado === 'expirou' || e.estado === 'falhou') mostrar('<p>' + T.naoFeito(umaPeca()) + '</p>' + ligacaoPedido);
      else if (e.estado === 'anulada') mostrar('<p>' + T.anulada + '</p>');
      else if (e.estado === 'reembolsada') mostrar('<p>' + T.reembolsada + '</p>');
      else mostrar('<p>' + (tentativa < 8 ? T.aConfirmar : T.semConfirmacao) + '</p>');
    };
    // A pessoa tem a referência Multibanco e quer pagar com cartão ou MB WAY: o Worker cancela a referência na Stripe e
    // solta a reserva; as peças da encomenda voltam ao pedido (juntas às que lá estiverem) e a pessoa vai para o pedido.
    // Pagou entretanto: mostra-se a encomenda paga. Sem a certeza de que a referência caiu: diz-se, e fica tudo como estava.
    var trocarPagamento = function (e, chaveQ, bt) {
      var erro = $('[data-trocar-erro]', corpoQ);
      bt.disabled = true;
      if (erro) erro.hidden = true;
      desistir(chaveQ.e, chaveQ.c, true).then(function (j) {
        if (j && (j.estado === 'expirou' || j.estado === 'falhou')) {
          var l = ler();
          (e.linhas || []).forEach(function (x) {
            if (!x || typeof x.id !== 'string') return;
            var op = x.opcao || null;
            var ja = l.find(function (i) { return i.id === x.id && (i.opcao || null) === op; });
            if (ja) ja.qtd = Math.max(ja.qtd || 1, x.qtd || 1); else l.push({ id: x.id, opcao: op, qtd: x.qtd || 1 });
          });
          gravar(l);
          location.href = BASE + (EN ? '/order/' : '/pedido/');
        } else if (j && (j.feita === true || j.estado !== 'pendente')) ver(chaveQ.consulta, 1);
        else {
          bt.disabled = false;
          if (erro) { erro.textContent = T.trocarFalhou; erro.hidden = false; }
        }
      });
    };
    var diaQ = function (segundos) { return diaDeData(new Date(segundos * 1000)); };
    // o webhook da Stripe chega em segundos: enquanto não chega, pergunta-se outra vez, até 8 vezes
    // Uma pergunta que falha (sem rede, ou um 5xx) conta como uma tentativa e volta-se a perguntar; ao fim das 8 a página
    // fecha com uma frase: «ainda não recebi» (se viu a encomenda pendente) ou o erro (se nunca teve resposta).
    var ver = function (consulta, tentativa) {
      var devolvida = /(^|&)s=/.test(consulta);
      var outraVez = function () { setTimeout(function () { ver(consulta, tentativa + 1); }, 2500 + tentativa * 1000); };
      fetch(API + '/encomenda?' + consulta)
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (e) {
          var qp = new URLSearchParams(consulta);
          desenharQ(e, tentativa, devolvida, qp.get('e') && qp.get('c') ? { e: qp.get('e'), c: qp.get('c'), consulta: consulta } : null);
          if (e.estado === 'pendente' && !e.multibanco && tentativa < 8) outraVez();
        })
        .catch(function (estado) {
          if (estado === 404 && !visto) { mostrar('<p>' + T.naoEncontrei + '</p>'); return; }
          if (tentativa < 8) outraVez();
          else mostrar('<p>' + (visto ? T.semConfirmacao : T.semLigacao) + '</p>');
        });
    };
    var e0 = qs.get('e'), c0 = qs.get('c'), s0 = qs.get('s'), cancelado = qs.get('cancelado');
    var enc = encodeURIComponent;
    if (cancelado && c0) {
      // a pessoa voltou da Stripe sem pagar: a página dela fecha-se e a encomenda fica sem efeito (sem emails). Até se saber
      // que se fechou, fica guardada: o pedido, aberto entretanto, fecha-a antes de ver o que está livre.
      guardarAMeio(cancelado, c0);
      desistir(cancelado, c0)
        .then(function (j) {
          if (!j || (j.estado === 'pendente' && j.feita !== true)) { mostrar('<p>' + T.porSaber + '</p>' + ligacaoPedido); return; }
          largarAMeio();
          // afinal ficou feita (pagou nesse instante, ou o Multibanco já tinha a referência): mostra-se a encomenda
          if (j.feita === true) ver('e=' + enc(cancelado) + '&c=' + enc(c0) + (typeof j.s === 'string' ? '&s=' + enc(j.s) : ''), 1);
          else mostrar('<p>' + T.cancelou(umaPeca()) + '</p>' + ligacaoPedido);
        });
    } else if (e0 && c0) ver('e=' + enc(e0) + '&c=' + enc(c0) + (s0 ? '&s=' + enc(s0) : ''), 1);
    else if (s0) ver('s=' + enc(s0), 1);
    else mostrar('<p>' + T.semDados + '</p>');
  }
  // POST /encomenda/desistir: texto simples (um pedido «simples» do CORS: nunca precisa de preflight, que com o keepalive não
  // está provado no WebKit nem no Firefox); o Worker lê o corpo como JSON seja qual for o tipo. → Promise do corpo, ou null.
  function desistir(e, c, trocar) {
    var corpo = trocar ? { e: e, c: c, trocar: true } : { e: e, c: c };
    return fetch(API + '/encomenda/desistir', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(corpo), keepalive: true })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  // ——— a encomenda que ficou a meio na página da Stripe ———
  function guardarAMeio(e, c) { try { sessionStorage.setItem(CHAVE_PAGAMENTO, JSON.stringify({ e: e, c: c })); } catch (err) { /* sem armazenamento */ } }
  function largarAMeio() { try { sessionStorage.removeItem(CHAVE_PAGAMENTO); } catch (err) { /* sem armazenamento */ } }
  function largarDados() { try { sessionStorage.removeItem(CHAVE_DADOS); } catch (err) { /* sem armazenamento */ } }
  // Fecha-a. → '' (não havia nenhuma); 'fechada'; ou 'aberta', sem resposta ou se a página da Stripe não se fechou: não se
  // sabe se ficou paga, e fica guardada para tentar outra vez. Se afinal ficou feita (pagou nesse instante, ou o Multibanco
  // já tinha a referência), a pessoa vai para a página da encomenda, com o número e a chave (o «Pagar de outra forma» precisa deles).
  var aFechar;   // sem valor aqui: a página do pedido, lá em cima, já a pode ter começado
  function fecharAMeio() {
    if (aFechar) return aFechar;
    var g = null;
    try { g = JSON.parse(sessionStorage.getItem(CHAVE_PAGAMENTO) || 'null'); } catch (err) { g = null; }
    if (!g || !g.e || !g.c) return Promise.resolve('');
    aFechar = desistir(g.e, g.c).then(function (j) {
      aFechar = null;
      if (j && j.feita === true) {
        location.replace(BASE + (EN ? '/order-status/' : '/encomenda/') + '?e=' + encodeURIComponent(g.e) + '&c=' + encodeURIComponent(g.c) + (typeof j.s === 'string' ? '&s=' + encodeURIComponent(j.s) : ''));
        return new Promise(function () {});   // a página vai sair: não há mais nada a fazer nela
      }
      if (!j || j.estado === 'pendente') return 'aberta';
      largarAMeio();
      return 'fechada';
    });
    return aFechar;
  }
  function escapar(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ——— encomenda personalizada: escreve o email ———
  $$('form[data-encomenda]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      abrirEmail('mailto:' + EMAIL + '?subject=' + encodeURIComponent(T.assuntoIdeia) + '&body=' + encodeURIComponent(T.ideia(new FormData(f))));
    });
  });

  // ——— as coisas aparecem ao descer (o Renato, 19 dez 2026: «quero que o site seja mais animado e as coisas apareçam
  // quando se desce na página»). O que está abaixo do ecrã quando a página abre fica à espera (.revelar) e entra a subir
  // e a acender quando chega ao ecrã (.revelado). As faixas que deslizam de lado entram inteiras, um cartão a seguir ao
  // outro (os que estão fora, à direita, nunca chegariam ao ecrã); nas grelhas, cada cartão entra quando chega. Os que
  // chegam juntos entram em escada, da esquerda para a direita, e do primeiro ao último nunca passa meio segundo.
  // O primeiro ecrã nunca se esconde (nada pisca nem espera pelo JavaScript); com «reduzir movimento» nada mexe; quando
  // acaba de entrar, o elemento fica sem classe nenhuma. Os separadores da loja voltam a olhar para o painel novo. ———
  var aoDescer = null;
  if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) && 'IntersectionObserver' in window) {
    var SOZINHOS = '.seccao__cabeca, .seccao > .seccao__titulo, .prateleira__cabeca, .painel__cabeca, .ola__foto, .ola__texto, .convite__dentro, .sobre__texto, .ideia, .condicoes, .atelier';
    var UM_A_UM = '.cats > li, .grelha > *, .exemplos > li, .galeria__fotos > li, .passos > li, .canais > *';
    var FILAS = '.faixa';
    var ALVOS = SOZINHOS + ', ' + UM_A_UM + ', ' + FILAS;
    var ESCADA = 90, ESCADA_MAX = 540; // ms entre um e o seguinte; do primeiro ao último dos que chegam juntos
    var noEcraDeLado = function (el) { var r = el.getBoundingClientRect(); return r.left < innerWidth && r.right > 0; };
    var entrar = function (el, atraso) {
      if (atraso) el.style.setProperty('--atraso', atraso + 'ms');
      el.classList.add('revelado');
      var feito = false;
      var fim = function (e) {
        if (feito || (e && (e.target !== el || e.propertyName !== 'opacity'))) return;
        feito = true;
        el.removeEventListener('transitionend', fim);
        el.classList.remove('revelar', 'revelado');
        el.style.removeProperty('--atraso');
        if (!el.getAttribute('style')) el.removeAttribute('style');
      };
      el.addEventListener('transitionend', fim);
      setTimeout(fim, 1500 + atraso); // se o transitionend não vier (separador escondido, «reduzir movimento» a meio)
    };
    var io = new IntersectionObserver(function (entradas) {
      var chegaram = entradas.filter(function (en) { return en.isIntersecting; }).map(function (en) { return en.target; });
      if (!chegaram.length) return;
      chegaram.sort(function (a, b) {
        var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return ra.top - rb.top || ra.left - rb.left;
      });
      var lista = [];
      chegaram.forEach(function (el) {
        io.unobserve(el);
        if (el.matches(FILAS)) Array.prototype.push.apply(lista, Array.prototype.filter.call(el.children, function (f) { return f.classList.contains('revelar'); }));
        else lista.push(el);
      });
      var vistos = lista.filter(noEcraDeLado).length;
      var passo = vistos > 1 ? Math.min(ESCADA, ESCADA_MAX / (vistos - 1)) : 0;
      var k = 0;
      lista.forEach(function (el) {
        // os de uma faixa que estão fora do ecrã, à direita, entram com o último que se vê
        entrar(el, Math.round(passo * (noEcraDeLado(el) ? k++ : Math.max(vistos - 1, 0))));
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    aoDescer = {
      ver: function (raiz) {
        $$(ALVOS, raiz).forEach(function (el) {
          if (el.parentElement && el.parentElement.closest(ALVOS)) return; // dentro de outro: entra com ele
          var r = el.getBoundingClientRect();
          if (!r.width || r.top < innerHeight) return; // o que já se vê (ou não se desenha) nunca se esconde
          if (el.matches(FILAS)) {
            if (!el.children.length) return;
            Array.prototype.forEach.call(el.children, function (f) { f.classList.add('revelar'); });
          } else el.classList.add('revelar');
          io.observe(el);
        });
      },
      esquecer: function (raiz) { $$(ALVOS, raiz).forEach(function (el) { io.unobserve(el); }); },
    };
    // as medidas só contam com o CSS: o Safari pode correr este script antes de o CSS chegar, e numa página sem ele as
    // fotografias têm o tamanho do ficheiro e o que vai ficar no primeiro ecrã parece estar muito abaixo (escondia-se e
    // entrava logo ao abrir); então espera pelo «load», quando o CSS já chegou
    var cssPronto = $$('link[rel="stylesheet"]').every(function (l) { return !!l.sheet; });
    if (cssPronto) aoDescer.ver(document);
    else window.addEventListener('load', function () { aoDescer.ver(document); });
  }

  // ——— os separadores da loja: trocam só o painel, sem saltar para o topo ———
  function trocar(href, empurrar) {
    var painel = $('[data-painel-loja]');
    if (!painel) { location.href = href; return; }
    painel.setAttribute('aria-busy', 'true');
    fetch(href).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (h) {
      var d = new DOMParser().parseFromString(h, 'text/html');
      var novo = $('[data-painel-loja]', d);
      if (!novo) throw 0;
      if (aoDescer) aoDescer.esquecer(painel);
      painel.innerHTML = novo.innerHTML;
      painel.removeAttribute('aria-busy');
      document.title = d.title;
      // as línguas (na lista e no menu) passam a apontar para a mesma categoria
      var linguas = {};
      $$('[data-lingua]', d).forEach(function (a) { linguas[a.getAttribute('data-lingua')] = a.getAttribute('href'); });
      $$('[data-lingua]').forEach(function (a) {
        var alvo = linguas[a.getAttribute('data-lingua')];
        if (alvo) a.setAttribute('href', alvo);
      });
      $$('[data-separadores] a').forEach(function (a) {
        if (a.getAttribute('href') === href) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      mostrarSeparador();
      if (aoDescer) aoDescer.ver(painel);
      if (empurrar) history.pushState({ loja: href }, '', href);
    }).catch(function () { location.href = href; });
  }
  $$('[data-separadores] a').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      trocar(a.getAttribute('href'), true);
    });
  });
  /** O separador atual à vista na fila (no telemóvel a fila desliza; só mexe na fila, nunca na página). */
  function mostrarSeparador() {
    $$('[data-separadores]').forEach(function (fila) {
      var a = $('a[aria-current]', fila);
      if (!a || fila.scrollWidth <= fila.clientWidth) return;
      var r = a.getBoundingClientRect(), rf = fila.getBoundingClientRect();
      if (r.left < rf.left || r.right > rf.right) fila.scrollLeft += r.left - rf.left - (rf.width - r.width) / 2;
    });
  }
  if ($('[data-separadores]')) {
    history.replaceState({ loja: location.pathname }, '', location.href);
    window.addEventListener('popstate', function (e) { if (e.state && e.state.loja) trocar(e.state.loja, false); });
    mostrarSeparador();
  }

  // ——— o cabeçalho: a lista das línguas (computador) e o menu (telemóvel) são <details> e abrem sem JS. Aqui fecham:
  // com Escape (o foco volta ao botão), com um toque fora, quando o foco sai deles e quando o ecrã muda de lado dos
  // 960 px; abrir um fecha o outro. ———
  var gavetas = $$('.topo details');
  function fechar(d, focar) {
    if (!d.open) return;
    d.open = false;
    if (focar) $('summary', d).focus();
  }
  gavetas.forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (d.open) gavetas.forEach(function (o) { if (o !== d) fechar(o); });
    });
    d.addEventListener('focusout', function (e) {
      if (e.relatedTarget && !d.contains(e.relatedTarget)) fechar(d);
    });
    // o fundo escuro por trás do menu é do próprio <details> (::before): um toque nele fecha o menu. Fecha no «click» e
    // não ao carregar, para o toque não seguir para o que estava por baixo.
    d.addEventListener('click', function (e) { if (e.target === d) fechar(d); });
  });
  // com o menu aberto, a faixa da hora do Safari do iPhone fica da cor da peça de cima do cabeçalho (.topo__borda, no CSS): a da
  // página, ou a do rodapé quando já é ele que passa ali por trás. Diz-se antes de o menu abrir, que é quando o Safari a lê.
  var movel = $('.menu-movel');
  if (movel) $('summary', movel).addEventListener('click', function () {
    $('.topo').classList.toggle('topo--no-rodape', $('.rodape').getBoundingClientRect().top < 0);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') gavetas.forEach(function (d) { fechar(d, true); });
  });
  // fora deles (a lista do computador não tem fundo): fecha logo ao carregar, e o clique segue para onde foi
  document.addEventListener('pointerdown', function (e) {
    gavetas.forEach(function (d) { if (d.open && !d.contains(e.target)) fechar(d); });
  });
  if (window.matchMedia) {
    var largura = matchMedia('(max-width: 960px)');
    var mudou = function () { gavetas.forEach(function (d) { fechar(d); }); };
    if (largura.addEventListener) largura.addEventListener('change', mudou);
    else if (largura.addListener) largura.addListener(mudou);
  }

  // ——— a capa do início: as fotografias dela passam por trás, uma de cada vez. A primeira vem na página; as outras
  // esperam no <template> e entram uma de cada vez (uma à frente da que se vê), só depois de a página carregar. Pára
  // quando a capa sai do ecrã ou o separador fica escondido; com «menos movimento», fica a primeira. ———
  var capa = $('[data-capa-fotos]');
  var molde = capa && $('template[data-capa-mais]', capa);
  if (molde && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    var porVir = $$('img', molde.content);
    var fotos = [$('.capa__foto', capa)];
    var aVista = 0, relogio = null, capaNoEcra = true;
    var juntarFoto = function () {
      if (porVir.length) fotos.push(capa.insertBefore(document.importNode(porVir.shift(), true), molde));
    };
    var passarFoto = function () {
      var seguinte = (aVista + 1) % fotos.length, nova = fotos[seguinte], antes = fotos[aVista];
      if (nova === antes || !nova.complete || !nova.naturalWidth) return; // ainda a chegar: fica para a próxima volta
      antes.classList.remove('is-vista');
      antes.classList.add('is-antes');
      nova.classList.add('is-vista');
      aVista = seguinte;
      setTimeout(function () { antes.classList.remove('is-antes'); }, 1800);
      if (aVista === fotos.length - 1) juntarFoto();
    };
    var mexerCapa = function () {
      var deve = capaNoEcra && !document.hidden;
      if (deve && !relogio) relogio = setInterval(passarFoto, 6000);
      if (!deve && relogio) { clearInterval(relogio); relogio = null; }
    };
    var comecarCapa = function () {
      juntarFoto();
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (e) { capaNoEcra = e[e.length - 1].isIntersecting; mexerCapa(); }).observe(capa);
      }
      document.addEventListener('visibilitychange', mexerCapa);
      mexerCapa();
    };
    if (document.readyState === 'complete') comecarCapa(); else window.addEventListener('load', comecarCapa);
  }

  // Uma página que ficou aberta (o separador que o telemóvel guarda) pode mostrar à venda uma peça que entretanto se
  // vendeu. Ao voltar a ela depois de um minuto fora, ou do «voltar» do browser, confere o pecas.json acabado de pedir e,
  // se alguma peça desta página mudou (vendeu-se ou voltou a haver), recarrega-a.
  var naPagina = $$('[data-id-peca]');
  if (naPagina.length && window.fetch) {
    var saiu = 0, aConferir = false;
    var conferirEsgotadas = function () {
      if (aConferir) return;
      aConferir = true;
      fetch(BASE + '/pecas.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : []; }).then(function (lista) {
        aConferir = false;
        var agora = {};
        lista.forEach(function (p) { agora[p.id] = p.esgotada ? '1' : '0'; });
        var mudou = naPagina.some(function (el) {
          var e = agora[el.dataset.idPeca];
          return e !== undefined && e !== el.dataset.esgotada;
        });
        if (mudou) window.location.reload();
      }).catch(function () { aConferir = false; });
    };
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') saiu = Date.now();
      else if (saiu && Date.now() - saiu > 60000) conferirEsgotadas();
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) conferirEsgotadas(); });
  }

  contar();
})();

/* ——— assinatura-r-digital 1.4.0: vem de ~/Websites/_ferramentas/assinatura-r-digital; atualiza-se com o instalar.mjs de lá ——— */
/* No iPhone, por trás da barra do Safari vê-se a página até ao fundo do ecrã; por baixo do fim dela, só a cor de fundo da página: a faixa parecia cortada.
   Ao chegar devagar, o fundo da página passa a ser o da faixa, e a cor de sempre fica por cima dele, numa imagem lisa: à vista não muda nada, e por baixo
   da faixa a cor segue. Mas o Safari mostra o fundo em tudo o que ainda não pintou, e mudá-lo obriga-o a pintar tudo: num impulso, o ecrã ficava escuro 0,1 s.
   Por isso, num impulso até ao fim, e com a página parada nele, a cor vem de uma tira fixa de 12 px, que o Safari estica até ao fundo do ecrã.
   Nos outros programas do iPhone, e com ele deitado, em que os lados também mostram o fundo, há só a tira, que entra quando a faixa a tapa. Por baixo da
   faixa vai mais um bocado da mesma cor, que só se vê no ressalto. Num rodapé em cartão não faz nada.
   Em todos os aparelhos, o <html> tem a classe assinatura-rd-rodape enquanto o rodapé está no ecrã, e assinatura-rd-vista enquanto está a faixa: com a
   primeira sai a barra de compra, com a segunda desviam-se os botões. O ponto e vírgula do princípio separa-o do que o site tiver antes. */
;(function () {
  var html = document.documentElement, body = document.body, faixa = document.querySelector('.assinatura-rd'), rodape, safari, tira, cauda, cimo, pagina = '', escrito, fechada = false, posta = false, dentro = false,
    suja = false, olhou = -1e3, prazo = 0, vez, desce = false, calmo = true, pressa = 0, sobe = 0, toques, andou, dedo, passos = [[0, 0]], seguidas = 0, impulso = 0, partida = 0, tocou = 0, entrada = 0, vem, calma;
  if (!faixa || !window.IntersectionObserver) return;
  rodape = faixa.closest('footer') || faixa;
  function diz(quem, classe) { new IntersectionObserver(function (es) { html.classList.toggle(classe, es[es.length - 1].isIntersecting); }).observe(quem); }
  diz(faixa, 'assinatura-rd-vista');
  if (!window.CSS || !CSS.supports('-webkit-touch-callout', 'none')) return diz(rodape, 'assinatura-rd-rodape'); // no iPhone é o ver() que a põe
  safari = /iPhone.+Version\/(2[6-9]|[3-9]\d)\./.test(navigator.userAgent); // o Safari com a barra por cima da página: desde o iOS 26
  // a cor de um elemento tal como se vê: o véu dele por cima do que tiver atrás
  function cor(e) {
    var soma = [0, 0, 0], falta = 1, c, n, k, i;
    for (; falta > .001; e = e && e.parentElement) {
      c = e === body && pagina || (e ? getComputedStyle(e).backgroundColor : 'rgb(255, 255, 255)');
      n = (c.match(/[\d.]+(?:e-?\d+)?/g) || []).map(Number); k = /^rgb/.test(c) ? 1 : /^color\(srgb /.test(c) ? 255 : 0;
      if (!k || n.length < 3) return '';
      if (n.length < 4) n[3] = 1;
      for (i = 0; i < 3; i++) soma[i] += n[i] * k * n[3] * falta;
      falta *= 1 - n[3];
    }
    return 'rgb(' + soma.map(Math.round).join(', ') + ')';
  }
  // o que está preso a uma altura do ecrã, de lado a lado: é a meio dela que o Safari lê
  function largo(e) { return e.offsetWidth >= innerWidth * .9; }
  function preso(e) { return largo(e) && /fixed|sticky/.test(getComputedStyle(e).position); }
  function presoEm(y) { for (var e = document.elementFromPoint(innerWidth / 2, y); e; e = e.parentElement) if (e !== tira && preso(e)) return e; }
  // A faixa da hora é ele que a pinta, com a cor do que estiver preso no cimo. Mas se essa cor for meio transparente, ou se houver desfoque, entra nela a do
  // fundo da página: enquanto essa for a da faixa, uma peça que não se vê, por cima do cabeçalho, dá-lhe a cor que lá estava. Por baixo de um menu aberto, não.
  // Num cabeçalho sem cor nenhuma ele não a pinta (vê-se a página a passar), e a peça não entra
  function doCimo() {
    var e = document.elementFromPoint(innerWidth / 2, 4), z = 'auto', turva, c, s;
    if (!presoEm(4)) e = [].find.call(document.querySelectorAll('header'), function (h) { var r = h.getBoundingClientRect(); return preso(h) && r.top < 4 && r.bottom > 4; }); // não se deixa tocar
    for (;; e = e.parentElement) {
      if (!e || e === body) return;
      s = getComputedStyle(e);
      if ((s.backdropFilter || s.webkitBackdropFilter || 'none') !== 'none') turva = true;
      else if (!c && largo(e) && !/, 0\)$/.test(s.backgroundColor)) c = e;
      if ((turva || c) && preso(e)) break;
    }
    if (!turva && /^rgb\(/.test(getComputedStyle(c).backgroundColor)) return;
    cimo.style.backgroundColor = cor(turva ? body : c);
    for (; e; e = e.parentElement) if ((s = getComputedStyle(e).zIndex) !== 'auto') z = s;
    cimo.style.zIndex = z; cimo.style.display = 'block';
  }
  // Por baixo do fim da página o Safari mostra a cor do <body> por cima da do <html>, e às imagens não liga: por isso a cor de sempre passa a imagem, no
  // <html>, que fica atrás de tudo
  function fundo(c) {
    var i = getComputedStyle(html).backgroundImage, d = c && cor(body), h = html.style, b = body.style;
    if (!c === !pagina || c && !d) return;
    cimo.style.display = 'none';
    if (c) { doCimo(); escrito = [h.backgroundColor, h.backgroundImage, b.backgroundColor]; }
    pagina = d;
    h.backgroundColor = c || escrito[0]; b.backgroundColor = c ? 'transparent' : escrito[2];
    h.backgroundImage = c ? (i === 'none' ? '' : i + ', ') + 'linear-gradient(' + d + ', ' + d + ')' : escrito[1];
  }
  // A tira entra na página e sai dela (display), e não só da vista: o Safari só torna a ler o que está fixo na borda de baixo quando uma peça fixa entra ou sai
  function por(c) {
    tira.style.display = 'none';
    if (!c) return;
    tira.getBoundingClientRect(); tira.style.backgroundColor = c; tira.style.display = 'block';
  }
  function presa() { return !!presoEm(innerHeight - 4); }
  // Uma barra de compra ou um aviso que saem a deslizar continuam a existir, e o Safari guardava a cor deles por trás da barra dele. Com o sítio livre, e fora
  // do ressalto (onde não lê), a tira entra um instante com a cor do que lá está a passar e sai: ele larga a cor, e torna a ver-se a página. Se ela for a
  // caminho do fim num impulso, espera: a tira vai entrar para ficar, e faz o mesmo
  function larga() {
    cancelAnimationFrame(vez); if (!posta) por(''); prazo = performance.now() + 2000;
    vez = requestAnimationFrame(function tenta() {
      if (!dentro || posta) return;
      if (presa() || pressa > 4 && entrada < 1 / 0 || scrollY > html.scrollHeight - innerHeight + .5) { if (performance.now() < prazo) vez = requestAnimationFrame(tenta); return; }
      por(cor([faixa, rodape].filter(function (e) { return e.getBoundingClientRect().top < innerHeight + 30; })[0] || body));
      vez = requestAnimationFrame(function () { if (posta) return; por(''); suja = presa(); if (suja) vez = requestAnimationFrame(tenta); });
    });
  }
  // De pé, no Safari, de onde vem a cor: 1 do fundo da página, 2 da tira, 0 de lado nenhum. Até 4 px por ms é o fundo, que só muda com o rodapé a entrar (ou
  // um pouco antes, se ele for baixo): o que aparece por pintar enquanto o Safari pinta tudo outra vez já é o rodapé, e não a página clara
  function sitio(falta, vista, ressalta) {
    var ja = posta ? 2 : pagina ? 1 : 0, livre = scrollY > 0 || !scrollY && (calmo || desce); // em cima, ao puxar a página para baixo, também se vê o fundo
    if (ressalta) return ja || 1; // aqui o Safari não lê a tira: não se troca nada
    if (calmo) return falta > 160 ? 0 : falta > 1 && livre ? 1 : 2;
    if (desce) return ja || (pressa > 4 ? performance.now() > entrada ? 2 : 0 : vista || falta < pressa * 150 + 130 ? 1 : 0);
    // a subir devagar, já é o fundo; num impulso, é a tira até o fim da página sair de trás da barra
    return !ja || falta > 160 ? 0 : livre && sobe < (posta ? .5 : 2) ? 1 : falta < 120 ? 2 : 0;
  }
  function ver() {
    var f = faixa.getBoundingClientRect(), topo = rodape.getBoundingClientRect().top, alto = html.scrollHeight, dePe = safari && innerHeight > innerWidth, t = performance.now(), tapada = f.top <= innerHeight - 11.5, c,
      fecha = f.bottom + scrollY >= alto - 1 && f.width >= html.clientWidth - 1, // a faixa tem de fechar a página, de lado a lado
      lugar = !fecha ? 0 : dePe ? sitio(f.bottom - innerHeight, topo - pressa * 40 < innerHeight, scrollY > alto - innerHeight + .5) : tapada ? 2 : 0, quer = lugar > 1,
      entra = dePe && quer || topo - pressa * 120 < innerHeight && (dentro || !dePe || pressa <= 4 || entrada === 1 / 0); // com a tira a caminho, é quando ela entrar
    if (safari && !suja && (entra !== dentro || t - olhou > 250)) { olhou = t; suja = presa(); }
    if (entra !== dentro) { // já, e não quando o observador avisar: a barra de compra tem de largar o sítio antes de o Safari ler
      html.classList.toggle('assinatura-rd-rodape', dentro = entra);
      if (suja && entra) larga();
    }
    c = fecha ? cor(faixa) : '';
    fundo(lugar === 1 ? c : '');
    if (fecha !== fechada || quer !== posta) { cauda.style.color = c; cauda.style.display = c ? 'block' : 'none'; } // a cauda está sempre posta: a meio de um impulso, o Safari já não a mostrava a tempo
    fechada = fecha;
    if (quer === posta) return;
    posta = quer; por(quer ? c : '');
    if (safari && !quer) { suja = presa(); if (suja && dentro) larga(); }
  }
  function peca(nome, onde) { var e = document.createElement('i'); e.className = 'assinatura-rd__' + nome; e.setAttribute('aria-hidden', 'true'); e.style.display = 'none'; return onde.appendChild(e); }
  tira = peca('tira', faixa); cauda = peca('cauda', faixa); cimo = peca('cimo', body);
  new IntersectionObserver(ver, { threshold: [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1] }).observe(rodape);
  addEventListener('resize', ver);
  // Num impulso forte, o Safari só diz por onde vai a página de 100 em 100 ms, ou menos vezes ainda: a primeira notícia já vinha do fim. Por isso conta-se com a
  // pressa e faz-se a conta às horas: um impulso a tantos px por ms ainda anda 499 vezes isso, sempre a abrandar. A tira entra com o rodapé, mas nunca mais de
  // 0,2 s nem menos de 0,11 s antes de a página chegar ao fim. Se afinal ela parar antes, volta tudo atrás; acabado de largar o dedo espera-se mais, que com o
  // telemóvel ocupado ela pode demorar a mexer-se
  function corre(v, largou) {
    var t = performance.now(), x, fim;
    function hora(d) { return d <= 0 ? t : d < x ? t + Math.log(x / (x - d)) * 499 : 1 / 0; } // a que horas já terá andado d px
    calmo = false; pressa = Math.max(0, Math.min(v, 12)); sobe = Math.max(0, -v); x = pressa * 499; fim = hora(faixa.getBoundingClientRect().bottom - innerHeight);
    entrada = Math.max(fim - 200, Math.min(fim - 110, hora(rodape.getBoundingClientRect().top - innerHeight)));
    ver(); clearTimeout(vem); clearTimeout(calma);
    if (entrada > t && entrada < t + 300) vem = setTimeout(ver, entrada - t + 5); // mais do que isto sem notícias é a página que ainda não arrancou
    calma = setTimeout(function () { clearTimeout(vem); calmo = true; pressa = sobe = 0; ver(); }, Math.abs(v) > 1 ? largou ? 1000 : 400 : 200);
  }
  // Sem dedo há pouco tempo, é a própria página que anda: ao deslizar, com um link do menu, avisa a cada desenho; um salto de uma vez só não tem pressa.
  // A pressa mede-se em 60 ms, ou na última notícia se vier de mais longe: entre duas seguidas, um atraso do telemóvel fazia-a parecer metade, ou o dobro.
  // Depois de um impulso do dedo há uma conta mais segura, que não depende das horas: por cada 499 px andados perdeu 1 px por ms. Vale a maior das duas
  addEventListener('scroll', function () {
    var t = performance.now(), u = passos[passos.length - 1], d = scrollY - u[1], w = impulso - (scrollY - partida) / 499, a, v;
    passos = passos.filter(function (x) { return x === u || t - x[0] < 60 && (u[1] - x[1]) * d > 0; }).concat([[t, scrollY]]);
    a = passos[0]; v = (scrollY - a[1]) / Math.max(16, Math.min(t - a[0], calmo ? 100 : 400)); // parada, não se sabe quando arrancou
    if (d && !toques && u[1] >= 0 && u[1] <= html.scrollHeight - innerHeight) desce = d > 0; // o regresso de um ressalto não conta
    if (!toques && t - Math.max(u[0], tocou) > 1500) dedo = false;
    seguidas = t - u[0] < 40 ? seguidas + 1 : 0;
    if (d && (dedo || seguidas > 1)) corre(w * impulso > 0 && w / v > 1 ? w : v); else ver();
  }, { passive: true });
  if (safari) ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (nome, i) {
    addEventListener(nome, function (e) {
      var y = i < 2 ? e.touches[0].clientY : 0, d, a; // o clientY, que é a posição do dedo no ecrã: o pageY e o screenY andam com a página
      if (i < 1) { toques = []; andou = false; dedo = true; impulso = 0; }
      if (i < 2) {
        toques = (toques || []).concat([[e.timeStamp, y]]).slice(-6); d = toques[0][1] - y;
        if (Math.abs(d) <= 10) return; // um dedo a tremer
        andou = true; desce = d > 0;
      }
      a = (toques || []).filter(function (x) { return e.timeStamp - x[0] < 100; }); if (i > 1) toques = null; tocou = performance.now(); partida = scrollY;
      dedo = i < 2 || i < 3 && andou; // um toque num link não é impulso: o salto que se segue é da própria página
      impulso = dedo && a[1] ? (a[0][1] - a[a.length - 1][1]) / Math.max(16, e.timeStamp - a[0][0]) : 0;
      if (andou) corre(impulso, i > 1);
    }, { passive: true });
  });
  // acabou de sair o que estava fixo por cima: o Safari tem de tornar a ler
  addEventListener('transitionend', function (e) {
    var q = e.target;
    if (q.nodeType !== 1 || getComputedStyle(q).position !== 'fixed') return;
    if (posta) por(cor(faixa));
    else if (safari && q.offsetWidth >= innerWidth * .9 && q.getBoundingClientRect().top > innerHeight / 2) { suja = true; larga(); }
  });
})();
/* ——— fim da assinatura-r-digital ——— */
