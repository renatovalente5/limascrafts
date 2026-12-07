/* Limas'Crafts — o que mexe no site: o pedido (guardado só neste browser, o mesmo nas duas línguas), as opções da ficha,
   os separadores da loja (mudam no sítio), o envio do pedido e da encomenda por email ou pelo Instagram, as
   fotografias que passam na capa do início, e a lista das línguas e o menu do telemóvel (fecham com Escape e com um
   toque fora).
   Os textos saem na língua da página (<html lang>): português ou inglês. */
(function () {
  'use strict';
  var H = document.documentElement;
  var EN = /^en/.test(H.lang);
  var BASE = H.dataset.base || '';
  var EMAIL = H.dataset.email;
  var IG = H.dataset.ig;
  var CHAVE = 'limascrafts:pedido';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var dinheiro = function (n) { return Number.isInteger(n) ? String(n) : n.toFixed(2); };
  var euros = EN
    ? function (n) { return '€' + dinheiro(n); }
    : function (n) { return dinheiro(n).replace('.', ',') + ' €'; };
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
  };
  // as provas automáticas trocam estas duas (window.__abrirEmail / __abrirIg); no site abrem o email e o Instagram
  var abrirEmail = function (u) { if (window.__abrirEmail) window.__abrirEmail(u); else location.href = u; };
  var abrirIg = function (u) { if (window.__abrirIg) window.__abrirIg(u); else window.open(u, '_blank', 'noopener'); };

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
    var catalogo = null;
    // uma peça que saiu do site (escondida) sai do pedido em silêncio; uma esgotada fica, mas não conta
    var disponiveis = function (l) { return l.filter(function (i) { return !catalogo[i.id].esgotada; }); };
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
    var desenharTotal = function () {
      var d = disponiveis(ler().filter(function (i) { return catalogo[i.id]; }));
      if (zonasBox) zonasBox.hidden = escolha('entrega') === 'atelier';
      if (!d.length) { total.innerHTML = ''; return; }
      var c = contas(d), p = c.portes;
      var comPreco = c.soma ? T.comPreco(euros(c.soma)) : '';
      if (p.estado === 'atelier') total.innerHTML = c.semPreco ? comPreco + T.restantesSo : T.totalAtelier(euros(c.soma));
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
      if (catalogo && (e.target.name === 'entrega' || e.target.name === 'zona')) desenharTotal();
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
      var d = disponiveis(l);
      vazio.hidden = l.length > 0;
      form.hidden = d.length < 1;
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
        var preco = typeof p.preco === 'number' ? euros(p.preco * i.qtd) : '<span class="por-confirmar">' + T.semPreco + '</span>';
        return '<article class="item" data-k="' + k + '">' +
          '<a class="item__foto" href="' + p.url + '"><img src="' + f + '" width="96" height="120" alt=""></a>' +
          '<div class="item__texto"><a class="item__nome" href="' + p.url + '">' + escapar(p.nome) + '</a>' +
          (o ? '<span class="item__opcao">' + escapar(p.opcoes.rotulo) + ': ' + escapar(o.rotulo) + '</span>' : '') +
          (p.unica ? '<span class="item__opcao">' + T.unica + '</span>' : '') +
          '<span class="item__preco">' + preco + '</span></div>' +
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
      if (b.dataset.kTirar !== undefined) ls.splice(k, 1);
      else if (b.dataset.kMais !== undefined) { if (noPedido(ls, ls[k].id) < maximoDe(catalogo[ls[k].id])) ls[k].qtd += 1; }
      else ls[k].qtd = Math.max(1, ls[k].qtd - 1);
      gravar(ls); desenhar();
    });
    fetch(BASE + '/pecas.json').then(function (r) { return r.json(); }).then(function (j) {
      catalogo = {}; j.forEach(function (p) { catalogo[p.id] = p; }); desenhar();
    }).catch(function () { vazio.hidden = false; });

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
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.reportValidity()) return;
      abrirEmail('mailto:' + EMAIL + '?subject=' + encodeURIComponent(T.assunto) + '&body=' + encodeURIComponent(texto()));
    });
    var bIg = $('[data-enviar="instagram"]', form);
    if (bIg) bIg.addEventListener('click', function () {
      if (!form.reportValidity()) return;
      var t = texto();
      var abrir = function () { abrirIg('https://ig.me/m/' + IG); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { avisar(T.copiei); abrir(); }, function () { abrir(); });
      } else { abrir(); }
    });
  }
  function escapar(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ——— encomenda personalizada: escreve o email ———
  $$('form[data-encomenda]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      abrirEmail('mailto:' + EMAIL + '?subject=' + encodeURIComponent(T.assuntoIdeia) + '&body=' + encodeURIComponent(T.ideia(new FormData(f))));
    });
  });

  // ——— os separadores da loja: trocam só o painel, sem saltar para o topo ———
  function trocar(href, empurrar) {
    var painel = $('[data-painel-loja]');
    if (!painel) { location.href = href; return; }
    painel.setAttribute('aria-busy', 'true');
    fetch(href).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (h) {
      var d = new DOMParser().parseFromString(h, 'text/html');
      var novo = $('[data-painel-loja]', d);
      if (!novo) throw 0;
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

  contar();
})();
