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
      avisoPagamento.hidden = true;
      var estadoHttp = 0;
      fecharAMeio()
        .then(function () { return fetch(API + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido) }); })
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

    /* A encomenda que ficou a meio na página do pagamento fecha-se e fica sem efeito (POST /encomenda/desistir, sem
       emails). `a`: o número e a chave que o «Voltar» da Stripe traz; sem eles, a que ficou guardada neste separador.
       → '' (não havia nenhuma); 'fechada'; ou 'aberta', sem resposta ou se a página da Stripe não se fechou: não se sabe se
       ficou paga, e guarda-se para tentar outra vez ao pagar. Se afinal ficou feita (pagou nesse instante, ou o Multibanco
       já deu a referência), vai para o obrigado. Enquanto não se fecha, prende o código da primeira encomenda: por isso
       a encomenda nova espera por esta resposta. */
    var aFechar = null;
    var fecharAMeio = function (a) {
      a = a || separador.ler(PAGAMENTO);
      if (aFechar || !API || !a || !a.e || !a.c) return aFechar || Promise.resolve('');
      aFechar = fetch(API + '/encomenda/desistir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e: a.e, c: a.c }), keepalive: true })
        .then(function (r) { return r.ok ? r.json() : r.status === 404 ? {} : null; })
        .catch(function () { return null; })
        .then(function (j) {
          aFechar = null;
          var ficouFeita = j && (j.feita === true || PAGAS.indexOf(j.estado) >= 0);
          if (!j || (j.estado === 'pendente' && !ficouFeita)) { separador.gravar(PAGAMENTO, { e: a.e, c: a.c }); return 'aberta'; }
          separador.largar(PAGAMENTO);
          if (!ficouFeita) return 'fechada';
          location.replace(BASE + '/encomenda/obrigado/?e=' + enc(a.e) + '&c=' + enc(a.c) + (typeof j.s === 'string' ? '&s=' + enc(j.s) : ''));
          return new Promise(function () {});  // a página vai sair: não há mais nada a fazer nela
        });
      return aFechar;
    };
    /* O aviso a quem voltou sem pagar vê-se onde a pessoa está: no topo; ou, se voltou com a seta do browser ao pé do botão
       de pagar, por cima dele (com o resumo ao lado, preso ao ecrã, no princípio do resumo: numa janela baixa, o fundo dele
       não se vê). Só se sabe onde ela está com a página parada: no iPhone, a que vem da memória volta ao topo e só uns 100 ms
       depois desce para onde estava; a que se abre de novo só lá volta quando acaba de carregar. No máximo, espera-se 6
       segundos. */
    var parada = function () {
      return new Promise(function (ok) {
        var quieta = function () { setTimeout(ok, 300); };
        if (document.readyState === 'complete') { quieta(); return; }
        window.addEventListener('load', quieta, { once: true });
        setTimeout(ok, 6000);
      });
    };
    var topoDoAviso = avisoPagamento.nextElementSibling, resumo = erroEnvio.parentNode;
    var dizerVolta = function (t) {
      if (botao.disabled) return;  // já carregou outra vez em pagar
      var noTopo = E.getBoundingClientRect().top >= (parseFloat(getComputedStyle(H).scrollPaddingTop) || 0);
      var sitio = noTopo ? topoDoAviso : getComputedStyle(resumo).position === 'sticky' ? resumo.firstElementChild : erroEnvio;
      sitio.parentNode.insertBefore(avisoPagamento, sitio);
      avisoPagamento.textContent = t;
      avisoPagamento.hidden = false;
      if (sitio === erroEnvio) botao.scrollIntoView({ block: 'nearest' });  // o aviso empurra-o para baixo: veem-se os dois
      avisoPagamento.scrollIntoView({ block: 'nearest' });
    };
    /* De volta da Stripe sem pagar: o «Voltar» da página dela traz o número e a chave (?cancelado=&c=); o «voltar» do
       browser não traz nada, mas a encomenda ficou guardada neste separador. */
    var deVoltaDaStripe = function () {
      var quieta = parada();
      var q = new URLSearchParams(location.search);
      var pelaMorada = q.get('cancelado') && q.get('c') ? { e: q.get('cancelado'), c: q.get('c') } : null;
      var pendente = pelaMorada || separador.ler(PAGAMENTO);
      if (q.has('cancelado')) history.replaceState(null, '', location.pathname);  // a chave não fica na barra
      if (!pendente && !q.has('cancelado')) return false;
      Promise.all([fecharAMeio(pelaMorada), quieta]).then(function (r) {
        dizerVolta(r[0] === 'fechada' ? 'O pagamento não se concluiu e não se cobrou nada. Os seus dados estão aqui: confirme e carregue outra vez em «Encomendar e pagar».'
          : 'Não consegui ver se o pagamento ficou feito. Se pagou, recebe um email com o resumo. Se não, tente outra vez daqui a pouco.');
      });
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

/* ——— assinatura-r-digital 1.5.0: vem de ~/Websites/_ferramentas/assinatura-r-digital; atualiza-se com o instalar.mjs de lá ——— */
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
    suja = false, olhou = -1e3, prazo = 0, vez, desce = false, calmo = true, pressa = 0, sobe = 0, toques, andou, dedo, passos = [[0, 0]], seguidas = 0, impulso = 0, partida = 0, tocou = 0, entrada = 0, vem, calma,
    capa, menu, corDoMenu, atento, quadro, espera;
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
  // Um menu que vai de cima a baixo do ecrã fica com a cor que o Safari já tiver para a borda de baixo, em vez de lhe dar a dele: aberto no fim da página, ficava
  // por baixo dele uma barra da cor da faixa. E se só mudar de sítio ou de opacidade, sem entrar na página nem sair dela, o Safari nem torna a ler. Por isso,
  // depois de cada toque olha-se para a borda e, no desenho em que o menu lá chega, entra por cima dele uma peça da cor dele, que não se vê nem se deixa tocar:
  // a essa o Safari lê-a sempre. Quando o menu já não se vê, a peça sai, e ele torna a ler o que lá estava.
  // O visto() diz se um menu chega à borda, a meio dela, e se tem mais do que tanto de opacidade. O elementFromPoint não chega para isso: num <dialog>, também dá
  // com o véu que ele põe à volta, e não dá com um menu que, ao fechar, já não se deixa tocar
  function visto(e, tanto) {
    var r = e.getBoundingClientRect(), s = getComputedStyle(e), x = innerWidth / 2, y = innerHeight - 4;
    if (r.left > x || r.right < x || r.top > y || r.bottom < y || s.visibility !== 'visible') return;
    if (s.clipPath !== 'none' && s.pointerEvents !== 'none' && !e.contains(document.elementFromPoint(x, y))) return; // um que se feche em círculo larga a borda antes de sair
    for (y = 1; e; e = e.parentElement) y *= getComputedStyle(e).opacity;
    return y > tanto;
  }
  function alto(e) { return e.offsetHeight > innerHeight * .8; }
  function tapa() {
    for (var e = document.elementFromPoint(innerWidth / 2, innerHeight - 4), c, s; e; e = e.parentElement) {
      s = getComputedStyle(e);
      if (!c && e.offsetWidth > innerWidth / 2 && /^rgb\(|^color\([^/]+$|[,/] 0?\.9\d*\)$/.test(s.backgroundColor)) c = e; // um véu, que deixa ver a página, não conta
      // preso ao ecrã, ou pendurado de um cabeçalho que o está; uma secção que pare a meio da página (sticky, da altura do ecrã) não é um menu
      if (c && (s.position === 'fixed' || s.position === 'sticky' && !alto(e) && alto(c))) return (alto(e) || alto(c)) && visto(c, .5) && { menu: c, cor: cor(c) };
    }
  }
  // Por cima de um <dialog> só fica o que está dentro dele (um popover também ficaria, mas o Safari não o lê). O estilo vai aqui, para o do menu não lhe chegar
  function cobre(c) {
    corDoMenu = c;
    if (capa) capa.remove();
    if (!c) return;
    capa = peca('capa', menu.closest('dialog') || body);
    capa.style.cssText = ['all:initial', 'position:fixed', 'inset:auto 0 0', 'z-index:2147483647', 'height:12px', 'pointer-events:none', '-webkit-background-clip:text', 'background-clip:text', 'background-color:' + c, ''].join('!important;');
  }
  function olha() {
    var t = tapa();
    if (t && t.cor) { if (t.menu !== menu || t.cor !== corDoMenu) { menu = t.menu; cobre(t.cor); } } else if (menu && !visto(menu, .05)) { menu = null; cobre(''); }
    clearTimeout(espera); cancelAnimationFrame(quadro);
    if (performance.now() < atento) quadro = requestAnimationFrame(olha); else if (menu) espera = setTimeout(olha, 150); // com ele aberto, para o caso de se fechar sem um toque
  }
  if (safari) addEventListener('click', function () { atento = performance.now() + 1500; cancelAnimationFrame(quadro); quadro = requestAnimationFrame(olha); }, true);
  // acabou de sair o que estava fixo por cima: o Safari tem de tornar a ler
  addEventListener('transitionend', function (e) {
    var q = e.target;
    if (q.nodeType !== 1 || getComputedStyle(q).position !== 'fixed') return;
    if (posta) por(cor(faixa));
    else if (safari && q.offsetWidth >= innerWidth * .9 && q.getBoundingClientRect().top > innerHeight / 2) { suja = true; larga(); }
  });
})();
/* ——— fim da assinatura-r-digital ——— */
