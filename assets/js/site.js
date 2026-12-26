/* Chama & Calma — o que mexe no site: o menu, a faixa do topo, o cesto (guardado só neste browser), a ficha
   (fotografias, escolhas, quantidade), o cesto e a encomenda (portes, código, total), os separadores e as ocasiões da
   loja (mudam no sítio), as filas que deslizam e os vídeos. */
/* As visitas do site: a página e de onde se veio, sem cookies nem nada guardado no browser. Recarregar ou voltar atrás não é outra visita. */
try { if (!navigator.webdriver) navigator.sendBeacon('/visita', JSON.stringify({ c: location.pathname, o: /^(reload|back_forward)$/.test((performance.getEntriesByType('navigation')[0] || {}).type) ? location.hostname : document.referrer ? new URL(document.referrer).hostname : '' })); } catch (e) { /* contar nunca estraga a página */ }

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
  // o que este browser lembra além do cesto: que a janela dos 5% já se viu, e que já se comprou aqui (o código da
  // primeira encomenda deixa de vir no campo e a janela não aparece)
  var VISTA = 'chamaecalma:boas-vindas', SEM_CODIGO = 'chamaecalma:sem-codigo';
  var lembrar = {
    ler: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    gravar: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } },
  };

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
  /* As contas (o subtotal, o desconto que vale, os portes e o total, em cêntimos) são as do Worker das encomendas:
     src/lib/contas.mjs, que o build põe em assets/js/contas.js (window.CCContas) nas páginas do cesto, da encomenda e
     do obrigado. O total que aqui se mostra é o que se paga. */
  var K = window.CCContas;
  var eurosC = function (c) { return euros(c / 100); };
  /** As linhas do cesto que se podem comprar: o produto continua na loja e tem preço. */
  function aVenda() { return ler().filter(function (i) { var p = loja.porId[i.id]; return p && typeof p.preco === 'number'; }); }
  function contasDe(l, entrega, codigo) {
    return K.contas({ linhas: l.map(function (i) { return { preco: loja.porId[i.id].preco, qtd: i.qtd }; }), loja: loja, entrega: entrega, codigo: codigo });
  }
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

  // ——— a janela dos 5% (a Joyce, 9 dez 2026): aparece uma vez, pouco depois de se abrir o site, e não volta; nem a quem
  // já comprou neste browser. Fecha no X, no «Continuar», no Escape e com um toque fora dela. ———
  var bv = $('dialog[data-boas-vindas]');
  if (bv && typeof bv.showModal === 'function' && !lembrar.ler(VISTA) && !lembrar.ler(SEM_CODIGO)) {
    var bvFechar = function () { if (bv.open) bv.close(); };
    $('[data-boas-vindas-fechar]', bv).addEventListener('click', bvFechar);
    $('[data-boas-vindas-continuar]', bv).addEventListener('click', bvFechar);
    // um toque no fundo (fora da caixa) chega ao próprio <dialog>: a caixa enche-o todo
    bv.addEventListener('click', function (e) { if (e.target === bv) bvFechar(); });
    setTimeout(function () {
      var cartao = $('#cupao-painel');
      if (lembrar.ler(VISTA) || (cartao && !cartao.hidden) || $('dialog[open]')) return;
      lembrar.gravar(VISTA, new Date().toISOString().slice(0, 10));
      bv.showModal();
      // o browser foca o X, e o Chrome desenha-lhe o anel do foco: o foco vai para o título (lido com o nome da janela)
      var bvTitulo = $('#boas-vindas-titulo', bv);
      if (bvTitulo) bvTitulo.focus({ preventScroll: true });
    }, 1500);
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
    // o máximo de palavras do texto (data-palavras, a Joyce, 9 dez 2026): contam-se como no Worker, o que está entre espaços
    var tf = $('input[name="texto"]', f);
    var maxPalavras = tf ? parseInt(tf.getAttribute('data-palavras'), 10) || 0 : 0;
    if (maxPalavras) tf.addEventListener('input', function () { tf.setCustomValidity(''); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var t = tf;
      if (t) t.value = t.value.trim();
      if (t && maxPalavras) t.setCustomValidity(t.value.split(/\s+/).filter(Boolean).length > maxPalavras ? 'Escreva no máximo ' + maxPalavras + (maxPalavras === 1 ? ' palavra.' : ' palavras.') : '');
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
      var l = aVenda();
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
          '<span class="item__unit">' + eurosC(K.cents(p.preco)) + (p.unidade ? ' / ' + escapar(p.unidade) : '') + '</span></div>' +
          '<div class="item__acoes"><div class="quantidade quantidade--pequena">' +
          '<button type="button" data-k-menos="' + k + '" aria-label="Menos uma"' + (i.qtd <= p.minimo ? ' disabled' : '') + '>−</button>' +
          '<span aria-live="polite">' + i.qtd + '</span>' +
          '<button type="button" data-k-mais="' + k + '" aria-label="Mais uma">+</button></div>' +
          '<strong class="item__preco">' + eurosC(K.cents(p.preco) * i.qtd) + '</strong>' +
          '<button type="button" class="item__tirar" data-k-tirar="' + k + '">Tirar</button></div></article>';
      }).join('');
      // no cesto ainda não há entrega nem código: só o desconto de quantidade
      var c = contasDe(l, null, false), lq = $('[data-linha-quantidade]', C);
      $$('[data-subtotal]', C).forEach(function (d) { d.textContent = eurosC(c.subtotal); });
      if (lq) {
        lq.hidden = !c.desconto;
        $('[data-quantidade-rotulo]', C).textContent = c.rotulo;
        $('[data-desconto-quantidade]', C).textContent = '−' + eurosC(c.desconto);
      }
    };
    C.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-k-mais],[data-k-menos],[data-k-tirar]');
      if (!b) return;
      var ls = aVenda();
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
  /* Com o Worker das encomendas (<html data-api>, docs/ENCOMENDAS.md), «Encomendar e pagar» abre a página segura da
     Stripe; sem ele (a pré-visualização), só avisa. A encomenda que se foi pagar e o que se escreveu ficam neste
     separador (sessionStorage): ao voltar da Stripe sem pagar, a encomenda fica sem efeito e os campos voltam. */
  var API = H.dataset.api || '';
  var PAGAMENTO = 'chamaecalma:pagamento', DADOS = 'chamaecalma:dados';
  var PAGAS = ['paga', 'pronta', 'enviada', 'entregue'];
  var enc = encodeURIComponent;
  var separador = {
    ler: function (k) { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    gravar: function (k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento: não se repõe */ } },
    largar: function (k) { try { sessionStorage.removeItem(k); } catch (e) { /* idem */ } },
  };
  var E = $('form[data-encomenda]');
  if (E) {
    var artigos = $('[data-encomenda-artigos]', E);
    var botao = $('[data-encomenda-botao]', E), botaoTexto = $('span', botao), textoBotao = botaoTexto.textContent;
    var erroEnvio = $('[data-encomenda-erro]', E), avisoPagamento = $('[data-aviso-pagamento]', E);
    var codigoOk = false;
    var entregaEscolhida = function () {
      var id = E.elements.entrega.value || loja.entregas[0].id;
      return loja.entregas.find(function (x) { return x.id === id; }) || loja.entregas[0];
    };
    var calcular = function () {
      var l = aVenda();
      var cheia = $('[data-encomenda-cheia]', E), vaz = $('[data-encomenda-vazia]', E);
      cheia.hidden = l.length < 1; vaz.hidden = l.length > 0;
      artigos.innerHTML = l.map(function (i) {
        var p = loja.porId[i.id];
        var e = escolhas(i);
        return '<li><img src="' + p.foto + '" width="54" height="72" alt=""><span><strong>' + escapar(p.nome) + '</strong>' +
          (e ? '<small>' + e + '</small>' : '') + (i.obs ? '<small>' + escapar(i.obs) + '</small>' : '') +
          '<small>' + i.qtd + ' × ' + eurosC(K.cents(p.preco)) + '</small></span><b>' + eurosC(K.cents(p.preco) * i.qtd) + '</b></li>';
      }).join('');
      var ent = entregaEscolhida();
      // os descontos não se somam: fica o maior (o de quantidade ou o do código)
      var c = contasDe(l, ent, codigoOk);
      $('[data-subtotal]', E).textContent = eurosC(c.subtotal);
      $('[data-linha-desconto]', E).hidden = !c.desconto;
      $('[data-desconto-rotulo]', E).textContent = c.rotulo;
      $('[data-desconto]', E).textContent = '−' + eurosC(c.desconto);
      var pz = $('[data-prazo-texto]', E);
      if (pz && loja.prazo) pz.textContent = c.unidades > loja.prazo.unidades ? loja.prazo.longo : loja.prazo.curto;
      $('[data-portes]', E).textContent = c.portes ? eurosC(c.portes) : 'Grátis';
      $('[data-total]', E).textContent = eurosC(c.total);
      $('[data-aviso-personalizado]', E).hidden = !l.some(function (i) { return loja.porId[i.id].personalizado; });
      // a morada só quando a entrega a pede
      var morada = $('[data-morada]', E);
      morada.hidden = !ent.morada;
      $$('input', morada).forEach(function (x) { x.required = !!ent.morada; x.disabled = !ent.morada; });
      $('[data-recolha]', E).hidden = !!ent.morada;
      return { linhas: l, entrega: ent, contas: c };
    };
    $$('input[name="entrega"]', E).forEach(function (r) { r.addEventListener('change', calcular); });
    var estado = $('[data-codigo-estado]', E);
    var frase = estado ? estado.textContent : '';
    var aplicarCodigo = function () {
      var c = (E.elements.codigo.value || '').trim().toUpperCase();
      codigoOk = !!c && c === String(loja.desconto.codigo).toUpperCase();
      var qp = K.pctQuantidade(loja.quantidade, aVenda().reduce(function (s, i) { return s + i.qtd; }, 0));
      estado.textContent = !c ? frase : !codigoOk ? 'Este código não existe.'
        : qp >= loja.desconto.percentagem ? 'Os descontos não se somam: fica o de quantidade, de ' + qp + '%.'
        : 'Código aplicado: ' + loja.desconto.percentagem + '% de desconto.';
      estado.classList.toggle('campo__ajuda--erro', !!c && !codigoOk);
      calcular();
      return !c || codigoOk;
    };
    $('[data-aplicar-codigo]', E).addEventListener('click', aplicarCodigo);
    E.elements.codigo.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); aplicarCodigo(); } });

    // os campos como o Worker os lê (os nomes do pedido → os do formulário)
    var CAMPOS = { nome: 'nome', email: 'email', telefone: 'telemovel', nif: 'nif', morada: 'morada', codigoPostal: 'cp', localidade: 'localidade' };
    var GUARDADOS = ['nome', 'email', 'telemovel', 'morada', 'cp', 'localidade', 'nif', 'codigo'];
    var v = function (n) { var x = E.elements[n]; return x ? (x.value || '').trim() : ''; };
    var dizerErro = function (t) { erroEnvio.textContent = t; erroEnvio.hidden = !t; };
    // um erro que o Worker põe num campo: a bolha do browser junto dele, até se escrever outra vez
    var marcarCampo = function (nome, t) {
      var x = E.elements[nome];
      if (!x || !x.setCustomValidity) return;
      x.setCustomValidity(t);
      x.reportValidity();
    };
    E.addEventListener('input', function (e) { if (e.target.setCustomValidity) e.target.setCustomValidity(''); });
    var pronto = function () { botao.disabled = false; botaoTexto.textContent = textoBotao; };

    E.addEventListener('submit', function (e) {
      e.preventDefault();
      if (botao.disabled || !loja) return;
      dizerErro('');
      if (!E.reportValidity()) return;
      // um código escrito e não aplicado aplica-se agora; um que não existe pára aqui
      if (!aplicarCodigo()) { E.elements.codigo.focus(); dizerErro('Este código não existe. Corrija-o ou apague-o.'); return; }
      if (!API) { avisar(E.dataset.previa || 'O pagamento ainda não está ligado.', 6000); return; }
      var feito = calcular(), ent = feito.entrega;
      if (!feito.linhas.length) return;
      var cliente = { nome: v('nome'), email: v('email'), telefone: v('telemovel') };
      if (v('nif')) cliente.nif = v('nif');
      if (ent.morada) { cliente.morada = v('morada'); cliente.codigoPostal = v('cp'); cliente.localidade = v('localidade'); }
      var pedido = {
        linhas: feito.linhas.map(function (i) { return { produto: i.id, cor: i.cor || '', aroma: i.aroma || '', texto: i.texto || '', obs: i.obs || '', qtd: i.qtd }; }),
        entrega: ent.id,
        pagamento: E.elements.pagamento.value,
        codigo: codigoOk ? v('codigo').toUpperCase() : '',
        cliente: cliente,
        total_cents: feito.contas.total,
      };
      botao.disabled = true;
      botaoTexto.textContent = 'A abrir o pagamento…';
      var estadoHttp = 0;
      fetch(API + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido) })
        .then(function (r) { estadoHttp = r.status; return r.json().catch(function () { return {}; }); })
        .then(function (j) {
          if (estadoHttp === 200 && j.url) {
            separador.gravar(PAGAMENTO, { e: j.encomenda, c: j.chave });
            var dados = { entrega: ent.id, pagamento: pedido.pagamento, codigoOk: codigoOk };
            GUARDADOS.forEach(function (k) { dados[k] = E.elements[k] ? E.elements[k].value : ''; });
            separador.gravar(DADOS, dados);
            location.assign(j.url);
            return;
          }
          pronto();
          if (estadoHttp === 409) {
            // os preços mudaram: o resumo volta a fazer-se com o loja.json de agora
            loja = null;
            carregarLoja().then(calcular).catch(function () {});
            dizerErro(j.erro || 'Os preços mudaram entretanto. Confirme o total e carregue outra vez em «Encomendar e pagar».');
          } else if (estadoHttp === 400 && j.campo === 'codigo') {
            codigoOk = false;
            lembrar.gravar(SEM_CODIGO, '1');  // já comprou: o código não volta a vir no campo
            // o código sai da caixa: lá, o «carregue outra vez» voltava a aplicá-lo e a recusa repetia-se sem fim
            E.elements.codigo.value = '';
            estado.textContent = j.erro || 'Este código já não vale.';
            estado.classList.add('campo__ajuda--erro');
            calcular();
            dizerErro((j.erro || 'Este código já não vale.') + ' Tirei o desconto: confirme o total e carregue outra vez em «Encomendar e pagar».');
          } else if (estadoHttp === 400 && CAMPOS[j.campo]) {
            dizerErro(j.erro || 'Confirme este campo.');
            marcarCampo(CAMPOS[j.campo], j.erro || 'Confirme este campo.');
          } else if (estadoHttp === 400 && j.campo === 'linhas') {
            loja = null;
            carregarLoja().then(calcular).catch(function () {});
            dizerErro(j.erro || 'Uma das velas do cesto mudou entretanto. Veja o cesto e carregue outra vez em «Encomendar e pagar».');
          } else if (estadoHttp === 429) {
            dizerErro('Foram muitos pedidos seguidos. Espere um minuto e carregue outra vez em «Encomendar e pagar».');
          } else {
            dizerErro(j.erro || 'Não consegui abrir o pagamento. Tente outra vez daqui a pouco, ou fale comigo pelo WhatsApp.');
          }
        })
        .catch(function () {
          pronto();
          dizerErro('Não consegui abrir o pagamento (sem ligação à internet?). Tente outra vez daqui a pouco.');
        });
    });

    /* De volta da Stripe sem pagar: o «Voltar» da página dela traz o número e a chave (?cancelado=&c=); o «voltar» do
       browser não traz nada, mas a encomenda ficou guardada neste separador. Nos dois casos, a página da Stripe fecha-se
       e a encomenda fica sem efeito (POST /encomenda/desistir, sem emails). Se afinal ficou feita (pagou nesse instante,
       ou o Multibanco já deu a referência), vai para o obrigado. */
    var deVoltaDaStripe = function () {
      var q = new URLSearchParams(location.search);
      var pelaMorada = q.get('cancelado') && q.get('c') ? { e: q.get('cancelado'), c: q.get('c') } : null;
      var pendente = pelaMorada || separador.ler(PAGAMENTO);
      if (q.has('cancelado')) history.replaceState(null, '', location.pathname);  // a chave não fica na barra
      separador.largar(PAGAMENTO);
      if (!pendente && !q.has('cancelado')) return false;
      var naoConcluido = function () {
        avisoPagamento.textContent = 'O pagamento não se concluiu e não se cobrou nada. Os seus dados estão aqui: confirme e carregue outra vez em «Encomendar e pagar».';
        avisoPagamento.hidden = false;
      };
      if (pendente && pendente.e && pendente.c && API) {
        fetch(API + '/encomenda/desistir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e: pendente.e, c: pendente.c }), keepalive: true })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            if (j && (j.feita === true || PAGAS.indexOf(j.estado) >= 0)) location.replace(BASE + '/encomenda/obrigado/?e=' + enc(pendente.e) + '&c=' + enc(pendente.c) + (typeof j.s === 'string' ? '&s=' + enc(j.s) : ''));
            else naoConcluido();
          })
          .catch(naoConcluido);
      } else naoConcluido();
      var dados = separador.ler(DADOS);
      if (!dados || typeof dados !== 'object') return false;
      GUARDADOS.forEach(function (k) { if (typeof dados[k] === 'string' && E.elements[k]) E.elements[k].value = dados[k]; });
      ['entrega', 'pagamento'].forEach(function (k) {
        var r = typeof dados[k] === 'string' && $$('input[name="' + k + '"]', E).find(function (x) { return x.value === dados[k]; });
        if (r) r.checked = true;
      });
      if (dados.codigoOk) aplicarCodigo();
      return true;
    };
    /* O código da primeira encomenda já vem no campo, com o desconto no total (a Joyce, 9 dez 2026). Não vem a quem já
       comprou neste browser (o obrigado de uma encomenda paga, ou o Worker recusou-o) nem a quem voltou da Stripe: aí os
       campos ficam como a pessoa os deixou, com ou sem o código. */
    var codigoPorOmissao = function () {
      var d = loja.desconto;
      if (!d || !d.codigo || E.elements.codigo.value || lembrar.ler(SEM_CODIGO)) return;
      E.elements.codigo.value = d.codigo;
      aplicarCodigo();
    };
    carregarLoja().then(function () { if (!deVoltaDaStripe()) codigoPorOmissao(); calcular(); }).catch(function () {});
    // ao voltar atrás para esta página (bfcache), ela volta como estava: com o botão em «A abrir o pagamento…»
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted || !loja) return;
      pronto();
      deVoltaDaStripe();
      calcular();
    });
  }

  // ——— o obrigado: como está a encomenda (o Worker só devolve o que a pessoa já sabe: sem email, telefone nem morada) ———
  var O = $('[data-obrigado]');
  if (O) {
    var oq = new URLSearchParams(location.search);
    var oCorpo = $('[data-obrigado-corpo]', O), oTitulo = $('[data-obrigado-titulo]', O);
    var oId = oq.get('e'), oChave = oq.get('c'), oSessao = oq.get('s');
    var oPedido = oId && oChave ? 'e=' + enc(oId) + '&c=' + enc(oChave) + (oSessao ? '&s=' + enc(oSessao) : '') : oSessao ? 's=' + enc(oSessao) : '';
    // a encomenda está feita: o cesto e o que a encomenda guardou para o «voltar» já não servem
    var feita = function () { gravar([]); separador.largar(PAGAMENTO); separador.largar(DADOS); };
    var espreita = '<p class="obrigado__nota">Se não vir o email na caixa de entrada, espreite no Spam ou no Lixo.</p>';
    var simples = function (n) { return '<p>Recebi a sua encomenda' + (n ? ' <strong class="obrigado__numero">' + escapar(n) + '</strong>' : '') + '. Mandei-lhe um email com o resumo.</p>' + espreita; };
    var voltar = '<p><a class="botao botao--principal" href="' + BASE + '/encomenda/">Voltar à encomenda</a></p>';
    var FECHADAS = {
      anulada: ['Esta encomenda foi anulada. Se tiver alguma dúvida, fale comigo.', ''],
      expirou: ['O pagamento não se concluiu e a encomenda ficou sem efeito. Não se cobrou nada.', voltar],
      falhou: ['O pagamento falhou e não se cobrou nada. Pode tentar outra vez.', voltar],
      reembolsada: ['O pagamento desta encomenda foi devolvido.', ''],
    };
    var desenharObrigado = function (e) {
      if (FECHADAS[e.estado]) {
        oTitulo.textContent = 'A sua encomenda';
        oCorpo.innerHTML = '<p>A encomenda <strong class="obrigado__numero">' + escapar(e.encomenda) + '</strong>: ' + FECHADAS[e.estado][0] + '</p>' + FECHADAS[e.estado][1];
        return;
      }
      feita();
      var pago = PAGAS.indexOf(e.estado) >= 0;
      if (pago) lembrar.gravar(SEM_CODIGO, '1');  // já comprou neste browser: o código da primeira encomenda não volta a vir
      var mb = e.estado === 'pendente' && e.multibanco;
      oTitulo.textContent = mb ? 'Falta pagar' : 'Obrigada!';
      var numero = '<strong class="obrigado__numero">' + escapar(e.encomenda) + '</strong>';
      var nome = e.cliente && e.cliente.nome ? escapar(e.cliente.nome) + ', recebi' : 'Recebi';
      var proximo = pago ? 'O pagamento entrou e mandei-lhe um email com o resumo.'
        : mb ? 'Falta pagar: use a referência Multibanco abaixo, no multibanco ou na app do seu banco. Quando o pagamento entrar, recebe a confirmação por email.'
          : 'Assim que o pagamento entrar, recebe a confirmação por email.';
      var validade = mb && mb.validade ? new Date(mb.validade * 1000).toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon', day: 'numeric', month: 'long' }) : '';
      // a referência como nos multibancos e no email: 123 456 789
      var referencia = mb ? String(mb.referencia).replace(/\s/g, '').replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3') : '';
      var caixaMB = mb ? '<dl class="obrigado__multibanco"><div><dt>Entidade</dt><dd>' + escapar(mb.entidade) + '</dd></div><div><dt>Referência</dt><dd>' + escapar(referencia) + '</dd></div><div><dt>Valor</dt><dd>' + eurosC(e.total_cents) + '</dd></div>' + (validade ? '<div><dt>Pagar até</dt><dd>' + escapar(validade) + '</dd></div>' : '') + '</dl>' : '';
      var entregaTexto = /^ctt/.test(e.entrega) ? '' : '<p>Quando estiver pronta, combino consigo o dia e a hora ' + (e.entrega === 'recolha' ? 'da recolha' : 'da entrega') + ' por WhatsApp.</p>';
      var linhas = (e.linhas || []).map(function (l) {
        return '<li><span><strong>' + escapar(l.nome) + '</strong>' + (l.escolhas && l.escolhas.length ? '<small>' + l.escolhas.map(escapar).join(' · ') + '</small>' : '') +
          '<small>' + l.qtd + (l.qtd === 1 ? ' unidade' : ' unidades') + '</small></span><b>' + eurosC(l.total_cents) + '</b></li>';
      }).join('');
      oCorpo.innerHTML = '<p>' + nome + ' a sua encomenda ' + numero + '.</p><p>' + proximo + '</p>' + caixaMB + (pago ? entregaTexto : '') + espreita +
        '<div class="obrigado__resumo"><ul class="encomenda__artigos obrigado__linhas">' + linhas + '</ul>' +
        '<dl class="totais"><div><dt>Subtotal</dt><dd>' + eurosC(e.subtotal_cents) + '</dd></div>' +
        (e.desconto && e.desconto.cents ? '<div><dt>' + escapar(e.desconto.rotulo) + '</dt><dd>−' + eurosC(e.desconto.cents) + '</dd></div>' : '') +
        '<div><dt>Portes</dt><dd>' + (e.portes_cents ? eurosC(e.portes_cents) : 'Grátis') + '</dd></div>' +
        '<div class="totais__total"><dt>Total</dt><dd>' + eurosC(e.total_cents) + '</dd></div></dl></div>';
    };
    var oUltimo = '';
    var verEncomenda = function (tentativa) {
      fetch(API + '/encomenda?' + oPedido).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }).then(function (e) {
        var marca = e.estado + (e.multibanco ? ':mb' : '');
        if (marca !== oUltimo) { oUltimo = marca; desenharObrigado(e); }
        // o webhook da Stripe chega em segundos: enquanto não chega, pergunta-se outra vez, umas poucas vezes
        if (e.estado === 'pendente' && !e.multibanco && tentativa < 8) setTimeout(function () { verEncomenda(tentativa + 1); }, 2500 + tentativa * 1000);
      }).catch(function (st) {
        if (oUltimo) return;  // já se mostrou a encomenda: fica como está
        // não existe (um endereço inventado, ou de outra encomenda): não diz que recebeu nada, e o cesto fica
        if (st === 404) { oTitulo.textContent = 'A sua encomenda'; oCorpo.innerHTML = '<p>Não encontrei esta encomenda. Se acabou de encomendar, tem o resumo no seu email.</p>'; return; }
        // sem rede: vinda da Stripe, só se chega aqui depois de pagar
        if (oSessao) feita();
        oCorpo.innerHTML = simples(oId);
      });
    };
    // aberta à mão (sem encomenda no endereço), não diz que recebeu nada
    if (!oPedido) { oTitulo.textContent = 'A sua encomenda'; oCorpo.innerHTML = '<p>Aqui aparece a sua encomenda logo depois de a fazer. Se já encomendou, tem o resumo no seu email.</p>'; }
    else if (!API) oCorpo.innerHTML = simples(oId);
    else verEncomenda(0);
    oTitulo.focus({ preventScroll: true });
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
  if (!C && !E && !O && ler().length) carregarLoja().catch(function () {});
})();

/* ——— assinatura-r-digital 1.3.1: vem de ~/Websites/_ferramentas/assinatura-r-digital; atualiza-se com o instalar.mjs de lá ——— */
/* No iPhone, por trás da barra do Safari via-se a cor da página, e a faixa parecia cortada. O Safari pinta essa zona com a cor do que estiver fixo no
   fundo do ecrã, mas não a lê enquanto a página ressalta no fim: por isso a cor entra mal o rodapé lá chega, numa tira de 12 px, e já está certa quando
   a faixa aparece. Por baixo da faixa vai mais um bocado da mesma cor, que só se vê no ressalto. Noutros programas do iPhone, sem essa zona, a tira só
   entra quando a faixa a tapa. O fundo da página não se muda, porque o Safari usa-o também na faixa da hora. Num rodapé em cartão não faz nada.
   Em todos os aparelhos, o <html> tem a classe assinatura-rd-rodape enquanto o rodapé está no ecrã, e assinatura-rd-vista enquanto está a faixa: com a
   primeira sai a barra de compra, com a segunda desviam-se os botões. O ponto e vírgula do princípio separa-o do que o site tiver antes. */
;(function () {
  var html = document.documentElement, faixa = document.querySelector('.assinatura-rd'), rodape, cedo, tira, cauda, fechada = false, posta = false, pressa = 0, toques, dedo, onde = 0, quando = 0, impulso = 0, largou = 0, calma;
  if (!faixa || !window.IntersectionObserver) return;
  rodape = faixa.closest('footer') || faixa;
  function diz(quem, classe) { new IntersectionObserver(function (es) { html.classList.toggle(classe, es[es.length - 1].isIntersecting); }).observe(quem); }
  diz(rodape, 'assinatura-rd-rodape'); diz(faixa, 'assinatura-rd-vista');
  if (!window.CSS || !CSS.supports('-webkit-touch-callout', 'none')) return;
  cedo = /iPhone.+Version\/(2[6-9]|[3-9]\d)\./.test(navigator.userAgent); // o Safari com a barra por cima da página: desde o iOS 26
  // a cor da faixa tal como se vê: o véu dela por cima do que tiver atrás
  function cor() {
    var soma = [0, 0, 0], falta = 1, e, c, n, k, i;
    for (e = faixa; falta > .001; e = e && e.parentElement) {
      c = e ? getComputedStyle(e).backgroundColor : 'rgb(255, 255, 255)';
      n = (c.match(/[\d.]+(?:e-?\d+)?/g) || []).map(Number); k = /^rgb/.test(c) ? 1 : /^color\(srgb /.test(c) ? 255 : 0;
      if (!k || n.length < 3) return '';
      if (n.length < 4) n[3] = 1;
      for (i = 0; i < 3; i++) soma[i] += n[i] * k * n[3] * falta;
      falta *= 1 - n[3];
    }
    return 'rgb(' + soma.map(Math.round).join(', ') + ')';
  }
  // entra na página e sai dela (display), e não só da vista: o Safari só torna a ler quando uma peça fixa entra ou sai
  function por(c) { tira.style.backgroundColor = c; tira.style.display = c ? 'block' : 'none'; }
  function ver() {
    // a faixa tem de fechar a página, de lado a lado. No Safari a tira entra já com 48 px de rodapé: com menos, via-se por baixo dos cantos redondos
    var f = faixa.getBoundingClientRect(), chao = rodape.getBoundingClientRect().top, c,
      fecha = f.bottom + scrollY >= html.scrollHeight - 1 && f.width >= html.clientWidth - 1,
      quer = fecha && (posta && pressa > 0 || (cedo ? chao - pressa * 120 : f.top) <= innerHeight - (cedo ? 48 : 12) + .5); // depois de entrar, fica enquanto a página descer: há notícias mal medidas, e a cor piscava
    if (fecha === fechada && quer === posta) return;
    c = fecha ? cor() : '';
    cauda.style.color = c; cauda.style.display = c ? 'block' : 'none'; // a cauda está sempre posta: a meio de um impulso, o Safari já não a mostrava a tempo
    if (quer !== posta) {
      html.classList.toggle('assinatura-rd-rodape', quer || chao < innerHeight); // já, e não quando o observador avisar: a barra de compra tem de largar o sítio antes de o Safari ler
      por(quer ? c : '');
    }
    fechada = fecha; posta = quer;
  }
  function peca(nome) { var e = document.createElement('i'); e.className = 'assinatura-rd__' + nome; e.setAttribute('aria-hidden', 'true'); return faixa.appendChild(e); }
  tira = peca('tira'); cauda = peca('cauda'); por(''); cauda.style.display = 'none';
  new IntersectionObserver(ver, { threshold: [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1] }).observe(rodape);
  addEventListener('resize', ver);
  // Enquanto encolhe a barra dele, o Safari só diz por onde vai a página de 100 em 100 ms. Num rodapé curto, com um impulso forte, a primeira notícia já
  // vinha do ressalto, tarde demais para ele ler. Por isso conta-se com a pressa do dedo, em px por ms: se o rodapé lá chega antes da notícia seguinte,
  // a cor entra já. Se afinal a página parar antes, sai. Logo depois de levantar o dedo vale a pressa dele: as primeiras notícias ainda vêm atrasadas
  function corre(v) { pressa = Math.max(0, Math.min(v, 12)); ver(); clearTimeout(calma); calma = setTimeout(function () { pressa = 0; if (!toques) dedo = false; ver(); }, 200); }
  addEventListener('scroll', function () {
    var t = performance.now(), v = (scrollY - onde) / Math.max(16, Math.min(t - quando, 100));
    onde = scrollY; quando = t;
    if (dedo && v) corre(t - largou < 200 ? Math.max(v, impulso) : v); else ver();
  }, { passive: true });
  if (cedo) ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (nome, i) {
    addEventListener(nome, function (e) {
      var a;
      if (i < 1) { toques = []; dedo = true; impulso = 0; }
      if (i < 2) { toques = (toques || []).concat([[e.timeStamp, e.touches[0].screenY]]).slice(-4); return; }
      a = toques; toques = null; largou = performance.now();
      if (i < 3 && a && a[1]) impulso = (a[0][1] - a[a.length - 1][1]) / Math.max(16, e.timeStamp - a[0][0]);
      dedo = impulso > .3; // um toque num link não é impulso: o salto que se segue é da própria página
      if (dedo) corre(impulso);
    }, { passive: true });
  });
  // acabou de sair o que estava fixo por cima (a barra de compra, o aviso dos cookies): a tira torna a entrar, para o Safari a ler
  addEventListener('transitionend', function (e) {
    if (posta && e.target.nodeType === 1 && getComputedStyle(e.target).position === 'fixed') { por(''); tira.getBoundingClientRect(); por(cor()); }
  });
})();
/* ——— fim da assinatura-r-digital ——— */
