/* Chama & Calma — o que mexe no site: o menu, a faixa do topo, o cesto (guardado só neste browser), a ficha
   (fotografias, escolhas, quantidade), o cesto e a encomenda (portes, código, total), os separadores e as ocasiões da
   loja (mudam no sítio), as filas que deslizam e os vídeos. */
(function () {
  'use strict';
  var H = document.documentElement;
  var BASE = H.dataset.base || '';
  var CHAVE = 'chamaecalma:cesto';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var euros = function (n) { return n.toFixed(2).replace('.', ',') + ' €'; };
  var escapar = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var menos = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ——— aviso curto (role=status) ———
  var avisoT;
  function avisar(t, demora) {
    var a = $('.aviso');
    if (!a) return;
    a.textContent = t;
    a.hidden = false;
    requestAnimationFrame(function () { a.classList.add('aviso--visivel'); });
    clearTimeout(avisoT);
    avisoT = setTimeout(function () { a.classList.remove('aviso--visivel'); setTimeout(function () { a.hidden = true; }, 300); }, demora || 3600);
  }

  // ——— o cesto ———
  function ler() { try { return JSON.parse(localStorage.getItem(CHAVE) || '[]') || []; } catch (e) { return []; } }
  function gravar(l) { try { localStorage.setItem(CHAVE, JSON.stringify(l)); } catch (e) { /* sem armazenamento */ } contar(); }
  function contar() {
    var n = ler().reduce(function (s, i) { return s + (i.qtd || 1); }, 0);
    $$('[data-cesto-contador]').forEach(function (c) { c.textContent = n > 99 ? '99+' : n; c.hidden = n < 1; });
    $$('[data-cesto-ligacao]').forEach(function (a) { a.setAttribute('aria-label', n ? 'Cesto, ' + n + (n === 1 ? ' artigo' : ' artigos') : 'Cesto, vazio'); });
  }
  var loja = null;
  function carregarLoja() {
    if (loja) return Promise.resolve(loja);
    return fetch(BASE + '/loja.json').then(function (r) { return r.json(); }).then(function (j) {
      loja = j; loja.porId = {}; j.produtos.forEach(function (p) { loja.porId[p.id] = p; });
      // um produto que saiu da loja (ou mudou de endereço) sai também do cesto, para o contador não o contar
      var l = ler(), limpa = l.filter(function (i) { return loja.porId[i.id]; });
      if (limpa.length !== l.length) gravar(limpa);
      return loja;
    });
  }
  /** O desconto de quantidade: contam as unidades da encomenda toda; vale o maior escalão atingido. */
  function porQuantidade(l) {
    var u = l.reduce(function (s, i) { return s + i.qtd; }, 0);
    var d = (loja.quantidade || []).filter(function (x) { return u >= x.min; }).pop();
    return { unidades: u, percentagem: d ? d.percentagem : 0 };
  }
  /** pct % de um valor em euros, arredondado ao cêntimo (as contas fazem-se em cêntimos). */
  function parte(v, pct) { return Math.round(Math.round(v * 100) * pct / 100) / 100; }
  /** As escolhas de uma linha do cesto, em texto («Nome: Maria · Bege · Lavanda»). */
  function escolhas(i) {
    var partes = [];
    if (i.texto) partes.push('«' + escapar(i.texto) + '»');
    if (i.cor && loja.cores[i.cor]) partes.push(escapar(loja.cores[i.cor]));
    if (i.aroma && loja.aromas[i.aroma]) partes.push(escapar(loja.aromas[i.aroma]));
    return partes.join(' · ');
  }

  // ——— menu (gaveta) ———
  $$('[data-menu-abrir]').forEach(function (b) {
    var alvo = document.getElementById(b.getAttribute('aria-controls'));
    if (!alvo) return;
    var mudar = function (abrir) {
      b.setAttribute('aria-expanded', String(abrir));
      alvo.classList.toggle('aberto', abrir);
      H.classList.toggle('menu-aberto', abrir);
      if (abrir) { var p = $('a, button', alvo); if (p) setTimeout(function () { p.focus({ preventScroll: true }); }, 60); }
    };
    b.addEventListener('click', function () { mudar(b.getAttribute('aria-expanded') !== 'true'); });
    $$('[data-menu-fechar]', alvo).forEach(function (f) { f.addEventListener('click', function () { mudar(false); b.focus(); }); });
    alvo.addEventListener('click', function (e) { if (e.target === alvo) { mudar(false); } });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && b.getAttribute('aria-expanded') === 'true') { mudar(false); b.focus(); }
    });
  });

  // ——— o cabeçalho ao descer ———
  var rolado = false;
  function aoRolar() {
    var r = window.scrollY > 24;
    if (r !== rolado) { rolado = r; H.classList.toggle('rolado', r); }
  }
  window.addEventListener('scroll', aoRolar, { passive: true });
  aoRolar();

  // ——— a faixa do topo: o aviso do Natal sai no dia seguinte ao prazo; --faixa-h é a parte dela que fica presa por
  // cima do cabeçalho (no telemóvel, a linha do Natal sobe com a página e não conta) ———
  var topo = $('.topo'), faixaTopo = $('.faixa');
  if (faixaTopo) {
    $$('[data-ate]', faixaTopo).forEach(function (a) {
      if (new Date() <= new Date(a.getAttribute('data-ate') + 'T23:59:59')) return;
      a.remove();
      if (topo) topo.classList.remove('topo--com-prazo');
    });
    var medirFaixa = function () {
      var prazo = topo ? parseFloat(getComputedStyle(topo).getPropertyValue('--prazo-h')) || 0 : 0;
      H.style.setProperty('--faixa-h', Math.max(0, faixaTopo.offsetHeight - prazo) + 'px');
    };
    medirFaixa();
    if ('ResizeObserver' in window) new ResizeObserver(medirFaixa).observe(faixaTopo); else window.addEventListener('resize', medirFaixa);
  }

  // ——— o botão dos 5%: abre o cartão com o código e «Copiar»; some enquanto se veem os botões da capa ou a última
  // linha do rodapé (não tapa nada) ———
  var cupao = $('[data-cupao]');
  if (cupao) {
    var cAbrir = $('[data-cupao-abrir]', cupao), cPainel = $('#cupao-painel'), cCodigo = $('[data-cupao-copiar]', cupao);
    var cEstado = $('[data-cupao-estado]', cupao), cTexto = $('[data-cupao-texto]', cupao), cTextoOrig = cTexto.textContent, cT;
    var mudarCupao = function (abrir, foco) {
      cPainel.hidden = !abrir;
      cAbrir.setAttribute('aria-expanded', String(abrir));
      if (abrir) cCodigo.focus({ preventScroll: true });
      else if (foco) cAbrir.focus({ preventScroll: true });
    };
    cAbrir.addEventListener('click', function () { mudarCupao(cPainel.hidden); });
    $('[data-cupao-fechar]', cupao).addEventListener('click', function () { mudarCupao(false, true); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !cPainel.hidden) mudarCupao(false, true); });
    document.addEventListener('click', function (e) { if (!cPainel.hidden && !cupao.contains(e.target)) mudarCupao(false); });
    var copiarAntigo = function (c) {
      var t = document.createElement('textarea');
      t.value = c; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      t.remove();
      return ok;
    };
    cCodigo.addEventListener('click', function () {
      var c = cCodigo.getAttribute('data-cupao-copiar');
      var dizer = function (ok) {
        cEstado.textContent = ok ? 'Copiado' : 'Copiar';
        cTexto.textContent = ok ? 'Copiado. Cole-o no fim da encomenda.' : 'Escreva ' + c + ' no fim da encomenda.';
        clearTimeout(cT);
        cT = setTimeout(function () { cEstado.textContent = 'Copiar'; cTexto.textContent = cTextoOrig; }, 4000);
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(c).then(function () { dizer(true); }, function () { dizer(copiarAntigo(c)); });
      else dizer(copiarAntigo(c));
    });
    var tapar = $$('.capa__botoes, .rodape__fim');
    if (tapar.length && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (x) { x.target.__visto = x.isIntersecting; });
        var esconder = tapar.some(function (el) { return el.__visto; });
        cupao.classList.toggle('cupao--escondido', esconder);
        if (esconder && !cPainel.hidden) mudarCupao(false);
      });
      tapar.forEach(function (el) { io.observe(el); });
    } else cupao.classList.remove('cupao--escondido');
  }

  // ——— a ficha: fotografias ———
  $$('[data-galeria]').forEach(function (g) {
    var faixa = $('[data-galeria-faixa]', g);
    var pontos = $$('[data-galeria-ponto]', g);
    var minis = $$('[data-mostra]', g);
    var marcar = function (k) {
      pontos.forEach(function (p, j) { p.setAttribute('aria-current', String(j === k)); });
      minis.forEach(function (m, j) { m.setAttribute('aria-current', String(j === k)); });
    };
    var ir = function (k) {
      var alvo = faixa && faixa.children[k];
      if (!alvo) return;
      faixa.scrollTo({ left: alvo.offsetLeft - faixa.offsetLeft, behavior: menos ? 'auto' : 'smooth' });
      marcar(k);
    };
    minis.concat(pontos).forEach(function (m) {
      m.addEventListener('click', function () { ir(+m.dataset.mostra || +m.dataset.galeriaPonto || 0); });
    });
    if (faixa) {
      var t;
      faixa.addEventListener('scroll', function () {
        clearTimeout(t);
        t = setTimeout(function () { marcar(Math.round(faixa.scrollLeft / Math.max(1, faixa.clientWidth))); }, 60);
      }, { passive: true });
    }
  });

  // ——— a ficha: escolhas, quantidade e «Adicionar ao cesto» ———
  $$('form[data-produto]').forEach(function (f) {
    var q = $('input[name="quantidade"]', f);
    var min = q ? +q.min || 1 : 1;
    $$('[data-escolha]', f).forEach(function (fs) {
      var leg = $('[data-escolhida]', fs);
      $$('input[type="radio"]', fs).forEach(function (r) {
        r.addEventListener('change', function () { if (leg) leg.textContent = r.dataset.rotulo; });
      });
    });
    if (q) {
      var acerta = function (d) { q.value = Math.max(min, Math.min(500, (parseInt(q.value, 10) || min) + d)); };
      $('[data-menos]', f).addEventListener('click', function () { acerta(-1); });
      $('[data-mais]', f).addEventListener('click', function () { acerta(1); });
      q.addEventListener('change', function () { acerta(0); });
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var t = $('input[name="texto"]', f);
      if (t) t.value = t.value.trim();
      if (!f.reportValidity()) return;
      var v = function (n) { var x = f.elements[n]; return x ? (x.value || '').trim() : ''; };
      var item = { id: f.dataset.produto, texto: v('texto'), cor: v('cor'), aroma: v('aroma'), obs: v('obs'), qtd: Math.max(min, parseInt(q && q.value, 10) || min) };
      var l = ler();
      var igual = l.find(function (i) { return i.id === item.id && i.texto === item.texto && i.cor === item.cor && i.aroma === item.aroma && i.obs === item.obs; });
      if (igual) igual.qtd = Math.min(500, igual.qtd + item.qtd); else l.push(item);
      gravar(l);
      var ok = $('[data-juntado]', f);
      if (ok) ok.hidden = false;
      avisar(igual ? 'Juntei mais ' + item.qtd + ' ao cesto.' : 'Está no cesto.');
    });
  });

  // ——— o cesto ———
  var C = $('[data-cesto]');
  if (C) {
    var lista = $('[data-cesto-lista]', C), vazio = $('[data-cesto-vazio]', C), resumo = $('[data-cesto-resumo]', C);
    var desenhar = function () {
      var l = ler().filter(function (i) { return loja.porId[i.id]; });
      vazio.hidden = l.length > 0;
      resumo.hidden = l.length < 1;
      lista.innerHTML = l.map(function (i, k) {
        var p = loja.porId[i.id];
        var e = escolhas(i);
        return '<article class="item">' +
          '<a class="item__foto" href="' + p.url + '" tabindex="-1" aria-hidden="true"><img src="' + p.foto + '" width="90" height="120" alt=""></a>' +
          '<div class="item__texto"><a class="item__nome" href="' + p.url + '">' + escapar(p.nome) + '</a>' +
          (e ? '<span class="item__escolhas">' + e + '</span>' : '') +
          (i.obs ? '<span class="item__obs">' + escapar(i.obs) + '</span>' : '') +
          '<span class="item__unit">' + euros(p.preco) + (p.unidade ? ' / ' + escapar(p.unidade) : '') + '</span></div>' +
          '<div class="item__acoes"><div class="quantidade quantidade--pequena">' +
          '<button type="button" data-k-menos="' + k + '" aria-label="Menos uma"' + (i.qtd <= p.minimo ? ' disabled' : '') + '>−</button>' +
          '<span aria-live="polite">' + i.qtd + '</span>' +
          '<button type="button" data-k-mais="' + k + '" aria-label="Mais uma">+</button></div>' +
          '<strong class="item__preco">' + euros(p.preco * i.qtd) + '</strong>' +
          '<button type="button" class="item__tirar" data-k-tirar="' + k + '">Tirar</button></div></article>';
      }).join('');
      var soma = l.reduce(function (s, i) { return s + loja.porId[i.id].preco * i.qtd; }, 0);
      $$('[data-subtotal]', C).forEach(function (d) { d.textContent = euros(soma); });
      var q = porQuantidade(l), dq = parte(soma, q.percentagem), lq = $('[data-linha-quantidade]', C);
      if (lq) {
        lq.hidden = !dq;
        $('[data-quantidade-rotulo]', C).textContent = 'Desconto de quantidade (' + q.percentagem + '%)';
        $('[data-desconto-quantidade]', C).textContent = '−' + euros(dq);
      }
    };
    C.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-k-mais],[data-k-menos],[data-k-tirar]');
      if (!b) return;
      var ls = ler().filter(function (i) { return loja.porId[i.id]; });
      var k = +(b.dataset.kMais || b.dataset.kMenos || b.dataset.kTirar);
      if (!ls[k]) return;
      var minimo = loja.porId[ls[k].id].minimo || 1;
      if (b.dataset.kTirar !== undefined) { ls.splice(k, 1); avisar('Tirei do cesto.'); }
      else if (b.dataset.kMais !== undefined) ls[k].qtd = Math.min(500, ls[k].qtd + 1);
      else ls[k].qtd = Math.max(minimo, ls[k].qtd - 1);
      gravar(ls); desenhar();
    });
    carregarLoja().then(desenhar).catch(function () { vazio.hidden = false; });
  }

  // ——— a encomenda ———
  var E = $('form[data-encomenda]');
  if (E) {
    var artigos = $('[data-encomenda-artigos]', E);
    var codigoOk = false;
    var calcular = function () {
      var l = ler().filter(function (i) { return loja.porId[i.id]; });
      var cheia = $('[data-encomenda-cheia]', E), vaz = $('[data-encomenda-vazia]', E);
      cheia.hidden = l.length < 1; vaz.hidden = l.length > 0;
      artigos.innerHTML = l.map(function (i) {
        var p = loja.porId[i.id];
        var e = escolhas(i);
        return '<li><img src="' + p.foto + '" width="54" height="72" alt=""><span><strong>' + escapar(p.nome) + '</strong>' +
          (e ? '<small>' + e + '</small>' : '') + (i.obs ? '<small>' + escapar(i.obs) + '</small>' : '') +
          '<small>' + i.qtd + ' × ' + euros(p.preco) + '</small></span><b>' + euros(p.preco * i.qtd) + '</b></li>';
      }).join('');
      var soma = l.reduce(function (s, i) { return s + loja.porId[i.id].preco * i.qtd; }, 0);
      var ent = loja.entregas.find(function (x) { return x.id === (E.elements.entrega.value || loja.entregas[0].id); }) || loja.entregas[0];
      // os descontos não se somam: fica o maior (o de quantidade ou o do código)
      var q = porQuantidade(l), pc = codigoOk ? loja.desconto.percentagem : 0, pct = Math.max(pc, q.percentagem);
      var desc = parte(soma, pct);
      $('[data-subtotal]', E).textContent = euros(soma);
      $('[data-linha-desconto]', E).hidden = !desc;
      $('[data-desconto-rotulo]', E).textContent = (pc > q.percentagem ? 'Código ' + loja.desconto.codigo : 'Desconto de quantidade') + ' (' + pct + '%)';
      $('[data-desconto]', E).textContent = '−' + euros(desc);
      var pz = $('[data-prazo-texto]', E);
      if (pz && loja.prazo) pz.textContent = q.unidades > loja.prazo.unidades ? loja.prazo.longo : loja.prazo.curto;
      $('[data-portes]', E).textContent = ent.preco ? euros(ent.preco) : 'Grátis';
      $('[data-total]', E).textContent = euros(soma - desc + ent.preco);
      $('[data-aviso-personalizado]', E).hidden = !l.some(function (i) { return loja.porId[i.id].personalizado; });
      // a morada só quando a entrega a pede
      var morada = $('[data-morada]', E);
      morada.hidden = !ent.morada;
      $$('input', morada).forEach(function (x) { x.required = !!ent.morada; x.disabled = !ent.morada; });
      $('[data-recolha]', E).hidden = !!ent.morada;
    };
    $$('input[name="entrega"]', E).forEach(function (r) { r.addEventListener('change', calcular); });
    var estado = $('[data-codigo-estado]', E);
    var frase = estado ? estado.textContent : '';
    $('[data-aplicar-codigo]', E).addEventListener('click', function () {
      var c = (E.elements.codigo.value || '').trim().toUpperCase();
      codigoOk = !!c && c === String(loja.desconto.codigo).toUpperCase();
      var qp = porQuantidade(ler().filter(function (i) { return loja.porId[i.id]; })).percentagem;
      estado.textContent = !c ? frase : !codigoOk ? 'Este código não existe.'
        : qp >= loja.desconto.percentagem ? 'Os descontos não se somam: fica o de quantidade, de ' + qp + '%.'
        : 'Código aplicado: ' + loja.desconto.percentagem + '% de desconto.';
      estado.classList.toggle('erro', !!c && !codigoOk);
      calcular();
    });
    E.elements.codigo.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('[data-aplicar-codigo]', E).click(); } });
    E.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!E.reportValidity()) return;
      avisar(E.dataset.previa || 'O pagamento ainda não está ligado.', 6000);
    });
    carregarLoja().then(calcular).catch(function () {});
  }

  // ——— a loja: os separadores trocam só o painel, sem saltar para o topo ———
  function trocar(href, empurrar) {
    var painel = $('[data-painel-loja]');
    var fila = $('[data-separadores]');
    var guardarLugar = function () {
      try {
        sessionStorage.setItem('cc-lugar', JSON.stringify({ para: new URL(href, location.href).pathname, topo: fila ? fila.getBoundingClientRect().top : 0, esq: fila ? $('[data-separadores-fila]', fila).scrollLeft : 0, t: Date.now() }));
      } catch (e) { /* sem armazenamento */ }
    };
    if (!painel || !window.fetch) { guardarLugar(); location.href = href; return; }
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
      ligarOcasioes();
      if (empurrar) history.pushState({ loja: href }, '', href);
    }).catch(function () { guardarLugar(); location.href = href; });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-separadores] a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    trocar(a.getAttribute('href'), true);
  });
  /** O separador atual à vista na fila (no telemóvel a fila desliza; só mexe na fila, nunca na página). */
  function mostrarSeparador() {
    if (H.hasAttribute('data-lugar-da-loja')) return;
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
    // a página veio de um separador sem fetch: repor o lugar enquanto as letras e as imagens chegam, até a pessoa mexer
    if (window.__ccLugar) {
      var parar = function () { window.__ccLugar = null; };
      ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (ev) { window.addEventListener(ev, parar, { once: true, passive: true }); });
      var repor = function () { if (window.__ccLugar) window.__ccLugar(); };
      repor(); window.addEventListener('load', repor);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(repor);
    }
  }

  // ——— as ocasiões: filtro na própria página (#casamento), sem página nova ———
  function ligarOcasioes() {
    var grupo = $('[data-ocasioes-filtro]');
    var grelha = $('[data-grelha]');
    if (!grupo || !grelha) return;
    var aplicar = function (id) {
      var b = id ? $('[data-ocasiao="' + id + '"]', grupo) : null;
      if (id && !b) id = '';
      $$('[data-ocasiao]', grupo).forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.ocasiao === id)); });
      var n = 0;
      $$('[data-ocasioes]', grelha).forEach(function (c) {
        var ok = !id || (' ' + c.dataset.ocasioes + ' ').indexOf(' ' + id + ' ') >= 0;
        c.hidden = !ok; if (ok) n += 1;
      });
      var v = $('[data-grelha-vazia]');
      if (v) v.hidden = n > 0;
    };
    if (!grupo.hasAttribute('data-ligado')) {
      grupo.setAttribute('data-ligado', '');
      $$('[data-ocasiao]', grupo).forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.dataset.ocasiao;
          aplicar(id);
          history.replaceState(history.state, '', id ? '#' + id : location.pathname + location.search);
        });
      });
    }
    aplicar(decodeURIComponent(location.hash.slice(1)));
  }
  ligarOcasioes();
  window.addEventListener('hashchange', ligarOcasioes);

  // ——— vídeos: arrancam depois do «load», só a tocar quando estão à vista; parados para quem pediu menos movimento ———
  function ligarVideos() {
    if (menos) return;
    $$('video[data-video]').forEach(function (v) {
      v.muted = true;
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && v.offsetParent !== null) {
            if (v.preload === 'none') { v.preload = 'auto'; }
            var p = v.play(); if (p && p.catch) p.catch(function () {});
          } else if (!v.paused) { v.pause(); }
        });
      }, { threshold: 0.1 });
      io.observe(v);
    });
  }
  if (document.readyState === 'complete') setTimeout(ligarVideos, 150);
  else window.addEventListener('load', function () { setTimeout(ligarVideos, 150); });

  // ——— filas que deslizam (setas) ———
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-fila-seta]');
    if (!b) return;
    var fila = b.closest('[data-fila]');
    var faixa = fila && $('[data-fila-faixa]', fila);
    if (!faixa) return;
    faixa.scrollBy({ left: (b.dataset.filaSeta === 'esq' ? -1 : 1) * faixa.clientWidth * 0.8, behavior: menos ? 'auto' : 'smooth' });
  });
  function setasDasFilas() {
    $$('[data-fila]').forEach(function (fila) {
      var faixa = $('[data-fila-faixa]', fila);
      if (!faixa) return;
      var ver = function () {
        var esq = $('[data-fila-seta="esq"]', fila), dir = $('[data-fila-seta="dir"]', fila);
        if (esq) esq.disabled = faixa.scrollLeft < 4;
        if (dir) dir.disabled = faixa.scrollLeft + faixa.clientWidth > faixa.scrollWidth - 4;
      };
      faixa.addEventListener('scroll', ver, { passive: true });
      window.addEventListener('resize', ver);
      ver();
    });
  }
  setasDasFilas();

  contar();
  // com coisas no cesto, as outras páginas também confirmam que ainda existem (o cesto e a encomenda já o fazem)
  if (!C && !E && ler().length) carregarLoja().catch(function () {});
})();
