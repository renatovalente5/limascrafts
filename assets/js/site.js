/* Limas'Crafts — o que mexe nas três propostas: o menu, o pedido (guardado só neste browser), as opções e as
   fotografias da ficha, os separadores da loja (mudam no sítio), o envio do pedido e da encomenda por email ou pelo
   Instagram, os vídeos e a barrinha das propostas (sai de cena no fim da página). */
(function () {
  'use strict';
  var H = document.documentElement;
  var BASE = H.dataset.base || '';
  var EMAIL = H.dataset.email;
  var IG = H.dataset.ig;
  var CHAVE = 'limascrafts:pedido';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var euros = function (n) { return (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')) + ' €'; };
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
  function contar() {
    var n = ler().reduce(function (s, i) { return s + (i.qtd || 1); }, 0);
    $$('[data-pedido-contador]').forEach(function (c) { c.textContent = n; c.hidden = n < 1; });
    $$('[data-pedido-ligacao]').forEach(function (a) { a.setAttribute('aria-label', n ? 'O pedido, ' + n + (n === 1 ? ' peça' : ' peças') : 'O pedido, vazio'); });
  }

  // ——— menu do telemóvel ———
  $$('[data-menu-abrir]').forEach(function (b) {
    var alvo = document.getElementById(b.getAttribute('aria-controls'));
    if (!alvo) return;
    b.addEventListener('click', function () {
      var aberto = b.getAttribute('aria-expanded') === 'true';
      b.setAttribute('aria-expanded', String(!aberto));
      alvo.classList.toggle('aberto', !aberto);
      H.classList.toggle('menu-aberto', !aberto);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && b.getAttribute('aria-expanded') === 'true') { b.click(); b.focus(); }
    });
  });

  // ——— o cabeçalho ao descer ———
  var rolado = false;
  function aoRolar() {
    var r = window.scrollY > 40;
    if (r !== rolado) { rolado = r; H.classList.toggle('rolado', r); }
  }
  window.addEventListener('scroll', aoRolar, { passive: true });
  aoRolar();

  // ——— a ficha: fotografias, opções, quantidade e «Juntar ao pedido» ———
  function mostrarFoto(nome) {
    var g = $('[data-galeria]');
    if (!g || !nome) return;
    var alvo = $('[data-foto-nome="' + nome + '"]', g);
    if (!alvo) return;
    if (g.hasAttribute('data-galeria-grelha')) { alvo.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' }); return; }
    $$('[data-foto-nome]', g).forEach(function (f) { f.hidden = f !== alvo; });
    $$('[data-mostra]', g).forEach(function (m) { m.setAttribute('aria-current', String(m.dataset.mostra === nome)); });
  }
  $$('[data-mostra]').forEach(function (m) { m.addEventListener('click', function () { mostrarFoto(m.dataset.mostra); }); });

  $$('form[data-peca]').forEach(function (f) {
    var unica = f.dataset.unica === '1';
    var q = $('input[name="quantidade"]', f);
    var legenda = $('[data-opcao-escolhida]', f);
    $$('input[name="opcao"]', f).forEach(function (r) {
      r.addEventListener('change', function () {
        if (legenda) legenda.textContent = r.dataset.rotulo;
        if (r.dataset.foto) mostrarFoto(r.dataset.foto);
      });
    });
    if (q) {
      var acerta = function (d) { var v = Math.max(1, Math.min(20, (parseInt(q.value, 10) || 1) + d)); q.value = v; };
      $('[data-menos]', f).addEventListener('click', function () { acerta(-1); });
      $('[data-mais]', f).addEventListener('click', function () { acerta(1); });
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var op = $('input[name="opcao"]:checked', f);
      var item = { id: f.dataset.peca, opcao: op ? op.value : null, qtd: unica ? 1 : Math.max(1, parseInt(q && q.value, 10) || 1) };
      var l = ler();
      var j = l.find(function (i) { return i.id === item.id && i.opcao === item.opcao; });
      if (j && unica) { avisar('Esta peça é única e já está no pedido.'); }
      else if (j) { j.qtd = Math.min(20, j.qtd + item.qtd); gravar(l); avisar('Juntei mais ' + item.qtd + ' ao pedido.'); }
      else { l.push(item); gravar(l); avisar((/«/.test(f.dataset.nome) ? f.dataset.nome : '«' + f.dataset.nome + '»') + ' está no pedido.'); }
      var ok = $('[data-juntado]', f);
      if (ok) ok.hidden = false;
    });
  });

  // ——— a página do pedido ———
  var P = $('[data-pedido]');
  if (P) {
    var lista = $('[data-pedido-lista]', P), vazio = $('[data-pedido-vazio]', P), form = $('[data-pedido-form]', P), total = $('[data-pedido-total]', P);
    var catalogo = null;
    var desenhar = function () {
      var l = ler().filter(function (i) { return catalogo[i.id]; });
      vazio.hidden = l.length > 0;
      form.hidden = l.length < 1;
      lista.innerHTML = l.map(function (i, k) {
        var p = catalogo[i.id];
        var o = p.opcoes && i.opcao ? p.opcoes.valores.find(function (v) { return v.id === i.opcao; }) : null;
        var f = (o && o.foto) || p.foto;
        var preco = typeof p.preco === 'number' ? euros(p.preco * i.qtd) : '<span class="por-confirmar">preço a confirmar</span>';
        return '<article class="item" data-k="' + k + '">' +
          '<a class="item__foto" href="' + p.url + '"><img src="' + f + '" width="96" height="120" alt=""></a>' +
          '<div class="item__texto"><a class="item__nome" href="' + p.url + '">' + escapar(p.nome) + '</a>' +
          (o ? '<span class="item__opcao">' + escapar(p.opcoes.rotulo) + ': ' + escapar(o.rotulo) + '</span>' : '') +
          (p.unica ? '<span class="item__opcao">Peça única</span>' : '') +
          '<span class="item__preco">' + preco + '</span></div>' +
          '<div class="item__acoes">' +
          (p.unica ? '' : '<div class="quantidade quantidade--pequena"><button type="button" data-k-menos="' + k + '" aria-label="Menos uma">−</button><span aria-live="polite">' + i.qtd + '</span><button type="button" data-k-mais="' + k + '" aria-label="Mais uma">+</button></div>') +
          '<button type="button" class="item__tirar" data-k-tirar="' + k + '">Tirar</button></div></article>';
      }).join('');
      var semPreco = l.some(function (i) { return typeof catalogo[i.id].preco !== 'number'; });
      var soma = l.reduce(function (s, i) { var p = catalogo[i.id].preco; return s + (typeof p === 'number' ? p * i.qtd : 0); }, 0);
      total.innerHTML = l.length ? (semPreco
        ? (soma ? 'Peças com preço: <strong>' + euros(soma) + '</strong>. ' : '') + 'Confirmo o preço das restantes e os portes na resposta.'
        : 'Total das peças: <strong>' + euros(soma) + '</strong> (sem portes).') : '';
      $$('[data-k-mais],[data-k-menos],[data-k-tirar]', lista).forEach(function (b) {
        b.addEventListener('click', function () {
          var ls = ler().filter(function (i) { return catalogo[i.id]; });
          var k = +(b.dataset.kMais || b.dataset.kMenos || b.dataset.kTirar);
          if (b.dataset.kTirar !== undefined) ls.splice(k, 1);
          else if (b.dataset.kMais !== undefined) ls[k].qtd = Math.min(20, ls[k].qtd + 1);
          else ls[k].qtd = Math.max(1, ls[k].qtd - 1);
          gravar(ls); desenhar();
        });
      });
    };
    fetch(BASE + '/pecas.json').then(function (r) { return r.json(); }).then(function (j) {
      catalogo = {}; j.forEach(function (p) { catalogo[p.id] = p; }); desenhar();
    }).catch(function () { vazio.hidden = false; });

    var texto = function () {
      var fd = new FormData(form);
      var l = ler().filter(function (i) { return catalogo[i.id]; });
      var linhas = l.map(function (i) {
        var p = catalogo[i.id];
        var o = p.opcoes && i.opcao ? p.opcoes.valores.find(function (v) { return v.id === i.opcao; }) : null;
        return '• ' + p.nome + (o ? ' (' + p.opcoes.rotulo + ': ' + o.rotulo + ')' : '') + ' × ' + i.qtd + (typeof p.preco === 'number' ? ' — ' + euros(p.preco * i.qtd) : '');
      });
      var entrega = fd.get('entrega') === 'atelier' ? 'levanto no atelier, em Paderne' : 'envio para a minha morada';
      return 'Olá Clarisa! Gostava de encomendar:\n\n' + linhas.join('\n') +
        '\n\nNome: ' + (fd.get('nome') || '') + '\nLocalidade: ' + (fd.get('local') || '') + '\nEntrega: ' + entrega +
        (fd.get('notas') ? '\nNotas: ' + fd.get('notas') : '') +
        '\n\nPode dizer-me o total com os portes e como pagar? Obrigado/a!';
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.reportValidity()) return;
      abrirEmail('mailto:' + EMAIL + '?subject=' + encodeURIComponent("Pedido — Limas'Crafts") + '&body=' + encodeURIComponent(texto()));
    });
    var bIg = $('[data-enviar="instagram"]', form);
    if (bIg) bIg.addEventListener('click', function () {
      if (!form.reportValidity()) return;
      var t = texto();
      var abrir = function () { abrirIg('https://ig.me/m/' + IG); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { avisar('Copiei o pedido: cole-o na conversa do Instagram.'); abrir(); }, function () { abrir(); });
      } else { abrir(); }
    });
  }
  function escapar(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ——— encomenda personalizada: escreve o email ———
  $$('form[data-encomenda]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(f);
      var corpo = 'Olá Clarisa!\n\nGostava de uma peça por encomenda:\n' + (fd.get('ideia') || '') +
        (fd.get('quando') ? '\n\nPara quando: ' + fd.get('quando') : '') + '\n\n' + (fd.get('nome') || '');
      abrirEmail('mailto:' + EMAIL + '?subject=' + encodeURIComponent('Encomenda personalizada') + '&body=' + encodeURIComponent(corpo));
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
    $$('[data-separadores-fila]').forEach(function (fila) {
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

  // ——— vídeos: só a tocar quando estão à vista; parados para quem pediu menos movimento ———
  var menos = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  $$('video[data-video]').forEach(function (v) {
    v.muted = true;
    if (menos) { v.removeAttribute('autoplay'); return; }
    var fonte = v.dataset.src;
    var carregado = false;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) {
          if (!carregado && fonte) { v.src = fonte; carregado = true; }
          var p = v.play(); if (p && p.catch) p.catch(function () {});
        } else { v.pause(); }
      });
    }, { threshold: 0.15 });
    if (document.readyState === 'complete') io.observe(v); else window.addEventListener('load', function () { io.observe(v); });
  });

  // ——— filas que deslizam (setas): um só ouvinte, para continuarem a funcionar depois de o painel da loja mudar ———
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-fila-seta]');
    if (!b) return;
    var fila = b.closest('[data-fila]');
    var faixa = fila && $('[data-fila-faixa]', fila);
    if (!faixa) return;
    faixa.scrollBy({ left: (b.dataset.filaSeta === 'esq' ? -1 : 1) * faixa.clientWidth * 0.8, behavior: menos ? 'auto' : 'smooth' });
  });

  // ——— a barrinha das propostas sai de cena quando a última linha do rodapé lhe chega ———
  var barra = $('.propostas');
  var ultima = $('[data-ultima-linha]');
  if (barra && ultima) {
    var ver = function () {
      var descanso = window.innerHeight - barra.offsetHeight - 16;
      var r = ultima.getBoundingClientRect();
      barra.classList.toggle('no-fim', r.bottom > descanso && r.top < window.innerHeight);
    };
    window.addEventListener('scroll', ver, { passive: true });
    window.addEventListener('resize', ver);
    ver();
  }

  contar();
})();
