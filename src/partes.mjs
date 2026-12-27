// Pedaços de HTML que o site usa (o aspeto vem do CSS): o cartão
// de um produto, os separadores e as ocasiões da loja, o formulário da ficha (nome ou frase, cor, aroma, observações,
// quantidade), o cesto e a encomenda. O site.js liga-se a estes data-*.
import {
  MARCA, EMAIL, esc, url, foto, fotoUrl, preco, icone, categorias, categoria, ocasioes, ocasioesDe, produtosDe, urlProduto,
  urlCategoria, AROMAS, CORES, TODOS_AROMAS, TODAS_CORES, FOTOS, euros, produtos,
} from './util.mjs';
import {
  LINHAS_DA_FICHA, NOTA_OBSERVACOES, ENTREGAS, PAGAMENTOS, AVISO_PERSONALIZADO, BOTAO_ENCOMENDA, pagamentosTexto, idPagamento,
  PRAZO_ATE, PRAZO_CURTO, PRAZO_MAIS, descontosQuantidadeTexto, PAGINA_AROMAS, letraPequena,
} from './conteudo.mjs';

/** As linhas por baixo do botão da ficha; nos brindes, também o desconto de quantidade. */
const linhasDaFicha = (p) => (p.categoria === 'brindes'
  ? [...LINHAS_DA_FICHA, { icone: 'percentagem', html: `Desconto de quantidade: ${esc(descontosQuantidadeTexto())}` }]
  : LINHAS_DA_FICHA);

export const SIZES_CARTAO = '(min-width: 1100px) 24vw, (min-width: 700px) 31vw, 46vw';

/** A etiqueta por cima do nome: a categoria e o tamanho («Natal 2026 · 200 ml»). */
export const etiqueta = (p) => [categoria(p.categoria)?.curto, p.tamanho].filter(Boolean).map(esc).join(' · ');

/** O cartão de um produto: a fotografia, o nome e o preço. O cartão inteiro é a ligação (não compra: isso é na ficha). */
export function cartaoProduto(p, { classe = 'cartao', sizes = SIZES_CARTAO, prioridade = false, comEtiqueta = false, seta = true } = {}) {
  return `<a class="${classe}" href="${urlProduto(p)}" data-ocasioes="${esc((p.ocasioes || []).join(' '))}">
  <span class="${classe}__foto">${foto(p.fotos[0], { alt: '', sizes, prioridade })}</span>
  <span class="${classe}__texto">${comEtiqueta ? `<span class="${classe}__etiqueta">${etiqueta(p)}</span>` : ''}<span class="${classe}__nome">${esc(p.nome)}</span>${preco(p, { classe: `${classe}__preco` })}</span>${seta ? `<span class="${classe}__seta" aria-hidden="true">${icone('seta')}</span>` : ''}
</a>`;
}

/** O cartão de uma categoria: uma fotografia grande e só o nome. */
export function cartaoCategoria(c, { classe = 'categoria', sizes = '(min-width: 900px) 24vw, 44vw', prioridade = false } = {}) {
  return `<a class="${classe}" href="${urlCategoria(c)}">
  <span class="${classe}__foto">${foto(c.foto, { alt: '', sizes, prioridade })}</span>
  <span class="${classe}__nome">${esc(c.nome)}</span>
</a>`;
}

/** Os separadores das categorias: são páginas, mas a página fica onde estava (o site.js guarda o lugar). */
export function separadores(atual, { classe = 'separadores' } = {}) {
  const item = (href, nome, ativo) => `<a href="${href}"${ativo ? ' aria-current="page"' : ''}>${esc(nome)}</a>`;
  return `<nav class="${classe}" aria-label="Categorias da loja" data-separadores>
  <div class="${classe}__fila" data-separadores-fila>
    ${item(url('/loja/'), 'Tudo', !atual)}
    ${categorias.map((c) => item(urlCategoria(c), c.nome, atual?.id === c.id)).join('\n    ')}
  </div>
</nav>
<script>(function(){try{var l=JSON.parse(sessionStorage.getItem('cc-lugar')||'null');if(!l||l.para!==location.pathname||Date.now()-l.t>15000)return;document.documentElement.setAttribute('data-lugar-da-loja','');var f=document.querySelector('[data-separadores]');var r=function(){var d=f.getBoundingClientRect().top-l.topo;if(Math.abs(d)>1){document.documentElement.style.scrollBehavior='auto';window.scrollTo(0,window.scrollY+d);}var q=f.querySelector('[data-separadores-fila]');if(q)q.scrollLeft=l.esq;};r();window.__ccLugar=r;}catch(e){}})();</script>`;
}

/** As ocasiões (filtro na própria página: #casamento). Só as que têm produtos aqui. */
export function filtroOcasioes(cat, { classe = 'ocasioes' } = {}) {
  const lista = ocasioesDe(cat?.id);
  if (lista.length < 2) return '';
  return `<div class="${classe}" role="group" aria-label="Ocasiões" data-ocasioes-filtro>
  <button type="button" data-ocasiao="" aria-pressed="true">Todas</button>
  ${lista.map((o) => `<button type="button" data-ocasiao="${esc(o.id)}" id="${esc(o.id)}" aria-pressed="false">${esc(o.nome)}</button>`).join('\n  ')}
</div>`;
}

/** A grelha de produtos de uma categoria (ou de todas), com a mensagem para quando um filtro a esvazia. */
export function grelhaProdutos(cat, { classe = 'grelha', cartao = 'cartao', comEtiqueta = !cat } = {}) {
  const lista = cat ? produtosDe(cat.id) : produtos;
  return `<div class="${classe}" data-grelha>
  ${lista.map((p, i) => cartaoProduto(p, { classe: cartao, prioridade: i < 2, comEtiqueta })).join('\n  ')}
</div>
<p class="${classe}__vazio" data-grelha-vazia hidden>Ainda não há velas desta ocasião aqui. <a href="${url('/contactos/')}">Peça-me uma</a>.</p>`;
}

/** As fotografias de um produto, para as galerias das fichas. */
export function fotosDoProduto(p, { sizes = '(min-width: 900px) 50vw, 100vw' } = {}) {
  return p.fotos.map((f, i) => ({
    nome: f,
    img: foto(f, { alt: FOTOS[f]?.alt || (i === 0 ? p.nome : `${p.nome} (fotografia ${i + 1})`), sizes, prioridade: i === 0 }),
    mini: `<img src="${fotoUrl(f, 360)}" width="90" height="120" alt="" loading="lazy" decoding="async">`,
  }));
}

const aromasDe = (p) => (p.aromas === true ? AROMAS : Array.isArray(p.aromas) ? AROMAS.filter((a) => p.aromas.includes(a.id)) : []);
const coresDe = (p) => (Array.isArray(p.cores) ? CORES.filter((c) => p.cores.includes(c.id)) : []);

/** O id de uma forma de pagamento do loja.json («MB WAY» → mbway, «Multibanco» → multibanco, «cartão» → cartao), como o
 *  Worker das encomendas a conhece (docs/ENCOMENDAS.md §1); null para uma que a Stripe não faz. */
export { idPagamento };
const pagamentosComId = () => PAGAMENTOS.map((t) => ({ id: idPagamento(t), texto: t })).filter((p) => p.id);

/** O máximo de palavras do texto de um produto (texto.palavras, um inteiro positivo), ou 0 sem limite. A Joyce, 9 dez
    2026: nas travessas coração, «máximo 3 palavras». O site.js e o Worker das encomendas contam-nas da mesma maneira. */
const palavrasDe = (t) => (Number.isInteger(t?.palavras) && t.palavras > 0 ? t.palavras : 0);

/** O formulário da ficha: o texto (nome ou frase), a cor, o aroma, as observações, a quantidade e o botão. */
export function formularioProduto(p, { classe = 'compra' } = {}) {
  const t = p.texto;
  const n = palavrasDe(t);
  const nota = t ? [t.obrigatorio ? '' : 'opcional', n ? `até ${n} palavra${n === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') : '';
  const texto = t ? `<label class="campo">
      <span class="campo__rotulo">${esc(t.rotulo)}${nota ? ` <span class="opcional">(${nota})</span>` : ''}</span>
      <input name="texto" maxlength="${t.max || 40}"${n ? ` data-palavras="${n}"` : ''}${t.obrigatorio ? ' required' : ''} autocomplete="off" placeholder="${esc(t.exemplo || '')}">
      ${t.ajuda ? `<span class="campo__ajuda">${esc(t.ajuda)}</span>` : ''}
    </label>` : '';
  const cs = coresDe(p);
  const cores = cs.length ? `<fieldset class="${classe}__cores escolha-cor" data-escolha>
      <legend>Cor: <strong data-escolhida>${esc(cs[0].nome)}</strong></legend>
      <div class="pastilhas">
        ${cs.map((c, i) => `<label class="cor" title="${esc(c.nome)}"><input type="radio" name="cor" value="${esc(c.id)}" data-rotulo="${esc(c.nome)}"${i === 0 ? ' checked' : ''}><span style="--cor:${esc(c.hex)}" aria-hidden="true"></span><span class="sr">${esc(c.nome)}</span></label>`).join('\n        ')}
      </div>
    </fieldset>` : '';
  const as = aromasDe(p);
  const aromas = as.length ? `<fieldset class="${classe}__aromas escolha-aroma" data-escolha>
      <legend>Aroma: <strong data-escolhida>${esc(as[0].nome)}</strong></legend>
      <div class="pastilhas">
        ${as.map((a, i) => `<label class="pastilha"><input type="radio" name="aroma" value="${esc(a.id)}" data-rotulo="${esc(a.nome)}"${i === 0 ? ' checked' : ''}><span>${esc(a.nome)}</span></label>`).join('\n        ')}
      </div>
    </fieldset>` : '';
  const obs = p.observacoes === false ? '' : `<label class="campo">
      <span class="campo__rotulo">Observações <span class="opcional">(opcional)</span></span>
      <textarea name="obs" rows="2" maxlength="300" placeholder="${esc(p.categoria === 'brindes' ? 'Ex.: a data do evento, as cores da festa…' : 'Ex.: outra cor, uma data, alguma mensagem especial…')}"></textarea>
      <span class="campo__ajuda">${esc(NOTA_OBSERVACOES)}</span>
    </label>`;
  const min = p.minimo || 1;
  return `<form class="${classe}" data-produto="${esc(p.id)}" novalidate>
  ${texto}
  ${cores}
  ${aromas}
  ${obs}
  <div class="${classe}__acoes">
    <div class="quantidade" data-quantidade>
      <button type="button" data-menos aria-label="Menos uma">${icone('menos')}</button>
      <input type="number" name="quantidade" value="${min}" min="${min}" max="500" inputmode="numeric" aria-label="Quantidade">
      <button type="button" data-mais aria-label="Mais uma">${icone('mais')}</button>
    </div>
    <button class="botao botao--principal ${classe}__botao" type="submit">${icone('saco')}<span>Adicionar ao cesto</span></button>
  </div>
  <p class="${classe}__feito" data-juntado hidden role="status">${icone('certo')} <span>Está no cesto.</span> <a href="${url('/cesto/')}">Ver o cesto</a></p>
  <ul class="${classe}__linhas">
    ${linhasDaFicha(p).map((l) => `<li>${icone(l.icone)}<span>${l.html}</span></li>`).join('\n    ')}
  </ul>
  ${letraPequena(p)}
</form>`;
}

/** O cesto (enche-se pelo site.js a partir do loja.json desta proposta). */
export function miolosDoCesto({ classe = 'cesto' } = {}) {
  return `<div class="${classe}" data-cesto>
  <div class="${classe}__lista" data-cesto-lista aria-live="polite"></div>
  <div class="${classe}__vazio" data-cesto-vazio hidden>
    <p>O cesto está vazio.</p>
    <a class="botao botao--principal" href="${url('/loja/')}">Ver as velas</a>
  </div>
  <div class="${classe}__resumo" data-cesto-resumo hidden>
    <dl class="totais">
      <div><dt>Subtotal</dt><dd data-subtotal></dd></div>
      <div data-linha-quantidade hidden><dt data-quantidade-rotulo>Desconto de quantidade</dt><dd data-desconto-quantidade></dd></div>
      <div class="totais__nota"><dt>Portes</dt><dd>No passo seguinte</dd></div>
    </dl>
    <a class="botao botao--principal botao--largo" href="${url('/encomenda/')}">${icone('cadeado')}<span>Finalizar encomenda</span></a>
    <p class="${classe}__pagamentos">Pagamento por ${esc(pagamentosTexto())}.</p>
  </div>
</div>`;
}

/** A encomenda: os dados, a entrega com os portes de cada uma, o pagamento, o resumo e o botão. */
export function miolosDaEncomenda({ classe = 'encomenda' } = {}) {
  const radio = (nome, valor, conteudo, i) => `<label class="opcao"><input type="radio" name="${nome}" value="${esc(valor)}"${i === 0 ? ' checked' : ''} required>${conteudo}</label>`;
  const entregas = ENTREGAS.map((x, i) => radio('entrega', x.id, `<span class="opcao__texto"><strong>${esc(x.nome)}</strong><span>${esc(x.frase)}</span></span><b class="opcao__preco">${x.preco ? euros(x.preco) : 'Grátis'}</b>`, i)).join('\n      ');
  const pagamentos = pagamentosComId().map((p, i) => radio('pagamento', p.id, `<span class="opcao__texto"><strong>${esc(p.texto.charAt(0).toUpperCase() + p.texto.slice(1))}</strong></span>`, i)).join('\n      ');
  return `<form class="${classe}" data-encomenda novalidate>
  <div class="${classe}__vazio" data-encomenda-vazia hidden>
    <p>O cesto está vazio.</p>
    <a class="botao botao--principal" href="${url('/loja/')}">Ver as velas</a>
  </div>
  <p class="${classe}__voltou" data-aviso-pagamento role="status" hidden></p>
  <div class="${classe}__colunas" data-encomenda-cheia>
    <div class="${classe}__dados">
      <fieldset class="grupo">
        <legend>Os seus dados</legend>
        <label class="campo"><span class="campo__rotulo">Nome</span><input name="nome" autocomplete="name" required></label>
        <label class="campo"><span class="campo__rotulo">Email</span><input name="email" type="email" autocomplete="email" required><span class="campo__ajuda">Para a confirmação da encomenda.</span></label>
        <label class="campo"><span class="campo__rotulo">Telemóvel</span><input name="telemovel" type="tel" autocomplete="tel" inputmode="tel" required pattern="[0-9 +]{9,16}"><span class="campo__ajuda">Para o pagamento por MB WAY e para combinar a entrega.</span></label>
      </fieldset>
      <fieldset class="grupo">
        <legend>Entrega</legend>
        <div class="opcoes">
      ${entregas}
        </div>
        <div class="${classe}__morada" data-morada>
          <label class="campo"><span class="campo__rotulo">Morada</span><input name="morada" autocomplete="street-address" required></label>
          <div class="campo-par">
            <label class="campo"><span class="campo__rotulo">Código postal</span><input name="cp" autocomplete="postal-code" inputmode="numeric" placeholder="0000-000" required pattern="[0-9]{4}-?[0-9]{3}"></label>
            <label class="campo"><span class="campo__rotulo">Localidade</span><input name="localidade" autocomplete="address-level2" required></label>
          </div>
        </div>
        <p class="${classe}__recolha" data-recolha hidden>${icone('info')} Combino consigo o dia e a hora da recolha por WhatsApp.</p>
      </fieldset>
      <fieldset class="grupo">
        <legend>Pagamento</legend>
        <div class="opcoes opcoes--linha">
      ${pagamentos}
        </div>
      </fieldset>
      <fieldset class="grupo">
        <legend>Fatura <span class="opcional">(opcional)</span></legend>
        <label class="campo"><span class="campo__rotulo">NIF</span><input name="nif" inputmode="numeric" autocomplete="off" pattern="[0-9]{9}" maxlength="9"></label>
      </fieldset>
    </div>
    <aside class="${classe}__resumo" aria-label="Resumo da encomenda">
      <h2>Resumo</h2>
      <ul class="${classe}__artigos" data-encomenda-artigos></ul>
      <div class="${classe}__codigo">
        <label class="campo"><span class="campo__rotulo">Código de desconto</span>
          <span class="campo__junto"><input name="codigo" autocomplete="off" autocapitalize="characters"><button class="botao botao--secundario" type="button" data-aplicar-codigo>Aplicar</button></span>
        </label>
        <p class="campo__ajuda" data-codigo-estado aria-live="polite">${esc(MARCA.desconto.frase)}: ${esc(MARCA.desconto.codigo)}</p>
      </div>
      <dl class="totais">
        <div><dt>Subtotal</dt><dd data-subtotal></dd></div>
        <div data-linha-desconto hidden><dt data-desconto-rotulo>Desconto</dt><dd data-desconto></dd></div>
        <div><dt>Portes</dt><dd data-portes></dd></div>
        <div class="totais__total"><dt>Total</dt><dd data-total></dd></div>
      </dl>
      <p class="${classe}__aviso" data-prazo>${icone('relogio')} <span data-prazo-texto>${esc(PRAZO_CURTO)}.</span></p>
      <p class="${classe}__aviso" data-aviso-personalizado hidden>${icone('info')} <span>${esc(AVISO_PERSONALIZADO.replace(' (pode ver as condições).', ''))} (<a href="${url('/termos/#livre-resolucao')}">condições</a>).</span></p>
      <p class="${classe}__erro" data-encomenda-erro role="alert" hidden></p>
      <button class="botao botao--principal botao--largo" type="submit" data-encomenda-botao>${icone('cadeado')}<span>${esc(BOTAO_ENCOMENDA)}</span></button>
      <p class="${classe}__legal">Pode ver os <a href="${url('/termos/')}">termos e condições</a> e a <a href="${url('/privacidade/')}">política de privacidade</a>.</p>
    </aside>
  </div>
</form>`;
}

/** O loja.json: os preços e as escolhas para o cesto e a encomenda, e o que o Worker das encomendas confere antes de
 *  abrir o pagamento (o formato, versão 1, está em docs/ENCOMENDAS.md §1). */
export function lojaJson() {
  return {
    versao: 1,
    produtos: produtos.map((p) => ({
      id: p.id,
      nome: p.nome,
      categoria: categoria(p.categoria).curto,
      url: urlProduto(p),
      foto: fotoUrl(p.fotos[0], 360),
      preco: typeof p.preco === 'number' ? p.preco : null,
      unidade: p.unidade || null,
      personalizado: !!p.personalizado,
      minimo: p.minimo || 1,
      // o que a ficha deixa escolher (formularioProduto): só isto passa no Worker
      cores: coresDe(p).map((c) => c.id),
      aromas: aromasDe(p).map((a) => a.id),
      texto: p.texto ? { rotulo: p.texto.rotulo, max: p.texto.max || 40, obrigatorio: !!p.texto.obrigatorio, ...(palavrasDe(p.texto) ? { palavras: palavrasDe(p.texto) } : {}) } : null,
      obs: p.observacoes !== false,
    })),
    aromas: Object.fromEntries(TODOS_AROMAS.map((a) => [a.id, a.nome])),
    cores: Object.fromEntries(TODAS_CORES.map((c) => [c.id, c.nome])),
    entregas: ENTREGAS,
    pagamentos: pagamentosComId().map((p) => p.id),
    desconto: MARCA.desconto,
    // contam as unidades da encomenda toda; não se somam ao código: fica o maior
    quantidade: MARCA.quantidade,
    prazo: { unidades: MARCA.prazos.unidades, curto: `${PRAZO_CURTO}.`, longo: `${PRAZO_MAIS}.` },
    // quem vende, para os emails das encomendas (a morada não vai aqui)
    empresa: { nome: MARCA.empresa?.nome || '', nif: MARCA.empresa?.nif || '', email: EMAIL },
  };
}

export { ocasioes };

// ——— cabeçalho, gaveta, migalhas e rodapé: as peças (cada proposta arruma-as) ———
export const NAV = () => [
  { id: 'loja', t: 'Loja', href: url('/loja/') },
  { id: 'natal', t: 'Natal 2026', href: url('/loja/natal/') },
  { id: 'brindes', t: 'Brindes', href: url('/loja/brindes/') },
  { id: 'sobre', t: 'Sobre', href: url('/sobre/') },
  { id: 'ajuda', t: 'Ajuda', href: url('/ajuda/') },
];
/** A ligação do menu que corresponde à página (aria-current). */
export const atual = (pg, n) => (n.id === 'loja' && pg.id === 'loja' && !pg.sub) || (n.id === 'natal' && pg.sub === 'natal')
  || (n.id === 'brindes' && pg.sub === 'brindes') || n.id === pg.id;
export const navHtml = (pg, { classe = 'nav' } = {}) => `<ul class="${classe}">${NAV().map((n) => `<li><a href="${n.href}"${atual(pg, n) ? ' aria-current="page"' : ''}>${esc(n.t)}</a></li>`).join('')}</ul>`;

/** O cesto no cabeçalho: o ícone e o contador (o site.js enche-o). */
export const cestoLigacao = (classe = 'cab__cesto') => `<a class="${classe}" href="${url('/cesto/')}" data-cesto-ligacao aria-label="Cesto">${icone('saco')}<span class="contador" data-cesto-contador hidden>0</span></a>`;
export const menuBotao = (alvo, classe = 'cab__menu', rotulo = '') => `<button class="${classe}" type="button" aria-expanded="false" aria-controls="${alvo}" data-menu-abrir>${icone('menu')}<span${rotulo ? '' : ' class="sr"'}>${rotulo || 'Menu'}</span></button>`;

/** A gaveta do menu no telemóvel: as ligações, as categorias da loja e os contactos. */
export function gaveta(pg, { id = 'gaveta', classe = 'gaveta', logo = '' } = {}) {
  const loja = categorias.map((c) => `<li><a href="${urlCategoria(c)}"${pg.sub === c.id ? ' aria-current="page"' : ''}>${esc(c.nome)}</a></li>`).join('');
  return `<div class="${classe}" id="${id}" data-gaveta>
  <div class="${classe}__painel" role="dialog" aria-modal="true" aria-label="Menu">
    <div class="${classe}__topo">${logo}<button class="${classe}__fechar" type="button" data-menu-fechar>${icone('fechar')}<span class="sr">Fechar o menu</span></button></div>
    <nav aria-label="Menu">
      <p class="${classe}__titulo">Loja</p>
      <ul class="${classe}__lista">
        <li><a href="${url('/loja/')}"${pg.id === 'loja' && !pg.sub ? ' aria-current="page"' : ''}>Tudo</a></li>
        ${loja}
      </ul>
      <p class="${classe}__titulo">Chama &amp; Calma</p>
      <ul class="${classe}__lista ${classe}__lista--pequena">
        <li><a href="${url('/sobre/')}"${pg.id === 'sobre' ? ' aria-current="page"' : ''}>Sobre</a></li>
        <li><a href="${url('/ajuda/')}"${pg.id === 'ajuda' ? ' aria-current="page"' : ''}>Ajuda</a></li>
        <li><a href="${url('/contactos/')}"${pg.id === 'contactos' ? ' aria-current="page"' : ''}>Contactos</a></li>
      </ul>
    </nav>
  </div>
</div>`;
}

export const migalhasHtml = (itens) => `<nav class="migalhas" aria-label="Estou em"><ol>${itens.map(([nome, href], i) => `<li>${i < itens.length - 1 ? `<a href="${href}">${esc(nome)}</a>` : `<span aria-current="page">${esc(nome)}</span>`}</li>`).join('')}</ol></nav>`;
export const migalhasProduto = (p) => {
  const c = categoria(p.categoria);
  return migalhasHtml([['Início', url('/')], ['Loja', url('/loja/')], [c.nome, urlCategoria(c)], [p.nome, '']]);
};

/** As colunas do rodapé: a loja (com «Conheça os nossos aromas», que a Joyce pediu a 4 dez), a ajuda e as encomendas
 *  (por onde, entregas, pagamento). */
export function rodapeColunas({ classe = 'rodape' } = {}) {
  return `<div class="${classe}__col">
      <h2 class="${classe}__titulo">Loja</h2>
      <ul>${categorias.map((c) => `<li><a href="${urlCategoria(c)}">${esc(c.nome)}</a></li>`).join('')}<li><a href="${url('/aromas/')}">${esc(PAGINA_AROMAS.titulo)}</a></li></ul>
    </div>
    <div class="${classe}__col">
      <h2 class="${classe}__titulo">Ajuda</h2>
      <ul>
        <li><a href="${url('/ajuda/#encomendar')}">Como encomendar</a></li>
        <li><a href="${url('/ajuda/#entregas')}">Entregas e portes</a></li>
        <li><a href="${url('/ajuda/#trocas')}">Trocas e devoluções</a></li>
        <li><a href="${url('/ajuda/#cuidados')}">Cuidados com a vela</a></li>
        <li><a href="${url('/sobre/')}">Sobre</a></li>
        <li><a href="${url('/contactos/')}">Contactos</a></li>
      </ul>
    </div>
    <div class="${classe}__col ${classe}__col--encomendas">
      <h2 class="${classe}__titulo">Encomendas</h2>
      <ul class="${classe}__info">
        <li>${icone('relogio')}<span>${esc(PRAZO_ATE)}</span></li>
        <li>${icone('carrinha')}<span>CTT para todo o país ou em mão na Linha de Sintra</span></li>
        <li>${icone('cadeado')}<span>${esc(pagamentosTexto())}</span></li>
      </ul>
    </div>`;
}
