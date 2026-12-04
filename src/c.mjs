// Proposta C «Memória»: branco quente, cobre e dourado, na Onest; arrumação de revista.
// Cabeçalho limpo (logótipo à esquerda, menu em maiúsculas espaçadas); capa com o título grande e o vídeo ao alto ao
// lado (no telemóvel, o vídeo em cima, a toda a largura); categorias com o nome por cima da fotografia; a loja em
// filas por categoria; ficha com as fotografias em grelha e a compra fixa ao lado; rodapé claro com o selo.
import {
  MARCA, ANO, esc, url, foto, icone, logotipo, video, posterUrl, VIDEOS, categorias, produtosDe, destaques, preco, urlCategoria,
} from './util.mjs';
import { AVISO, GARANTIAS, QUEM, livro, redesHtml } from './conteudo.mjs';
import {
  cartaoProduto, filtroOcasioes, grelhaProdutos, formularioProduto, etiqueta, navHtml, cestoLigacao, menuBotao, gaveta,
  migalhasProduto, rodapeColunas, separadores,
} from './partes.mjs';
import { cabecaDePagina, cesto, encomenda, sobre, ajuda, contactos, legal, erro, galeria } from './comuns.mjs';

const capaVideo = () => Object.keys(VIDEOS)[2] || Object.keys(VIDEOS)[0];
const TITULO = 'Cheiros criam memórias.';
const FRASE = 'Velas de cera de soja feitas à mão, uma a uma, com o nome, a cor e o aroma de quem as vai receber.';

function cabecalho(pg) {
  const sobreVideo = pg.inicio;
  return `<header class="cab${sobreVideo ? ' cab--sobre-video' : ''}">
  <div class="cab__dentro contentor">
    <a class="cab__logo" href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('logo', { classe: 'cab__logo-cor', alt: '' })}${sobreVideo ? logotipo('logo-branco', { classe: 'cab__logo-branco', alt: '' }) : ''}</a>
    <nav class="cab__nav" aria-label="Principal">${navHtml(pg)}</nav>
    <div class="cab__acoes">${cestoLigacao()}${menuBotao('gaveta', 'cab__menu', 'Menu')}</div>
  </div>
</header>
${gaveta(pg, { logo: logotipo('logo', { classe: 'gaveta__logo', alt: MARCA.nome }) })}`;
}

function rodape() {
  return `<footer class="rodape">
  <div class="rodape__dentro contentor">
    <div class="rodape__marca">
      <a href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('selo', { classe: 'rodape__logo', alt: '' })}</a>
      <div>
        <p>${esc(MARCA.frase)}</p>
        ${redesHtml('rodape__redes')}
      </div>
    </div>
    ${rodapeColunas()}
  </div>
  <div class="rodape__fim contentor" data-ultima-linha>
    <p>© ${ANO} ${esc(MARCA.nome)}</p>
    <ul><li><a href="${url('/termos/')}">Termos</a></li><li><a href="${url('/privacidade/')}">Privacidade</a></li><li>${livro()}</li></ul>
  </div>
</footer>`;
}

function inicio() {
  const v = capaVideo();
  const natal = produtosDe('natal');
  const lista = (natal.length ? natal : destaques()).slice(0, 8);
  return `<section class="capa" aria-label="Apresentação">
  <div class="capa__video">${v ? video(v) : ''}</div>
  <div class="capa__veu" aria-hidden="true"></div>
  <div class="capa__texto contentor">
    <h1>${esc(TITULO)}</h1>
    <div class="capa__baixo">
      <p class="capa__frase">${esc(FRASE)}</p>
      <div class="capa__botoes">
        <a class="botao botao--claro" href="${url('/loja/')}">Ver a loja</a>
        <a class="ligacao-seta" href="${AVISO.href}">${esc(AVISO.texto)} ${icone('seta')}</a>
      </div>
    </div>
  </div>
</section>

<section class="seccao contentor" aria-labelledby="t-natal">
  <div class="seccao__cab">
    <h2 id="t-natal">Natal 2026</h2>
    <a class="ligacao-seta" href="${url('/loja/natal/')}">Ver tudo ${icone('seta')}</a>
  </div>
  <div class="fila" data-fila>
    <div class="fila__faixa" data-fila-faixa>
      ${lista.map((p) => cartaoProduto(p, { seta: false })).join('\n      ')}
    </div>
    <div class="fila__setas"><button type="button" data-fila-seta="esq" aria-label="Anteriores">${icone('esquerda')}</button><button type="button" data-fila-seta="dir" aria-label="Seguintes">${icone('direita')}</button></div>
  </div>
</section>

<section class="seccao contentor" aria-labelledby="t-cats">
  <div class="seccao__cab"><h2 id="t-cats">Para quem é?</h2></div>
  <div class="fila fila--quadros"><div class="fila__faixa quadros">
    ${categorias.map((c) => `<a class="quadro" href="${urlCategoria(c)}"><span class="quadro__foto">${foto(c.foto, { alt: '', sizes: '(min-width: 900px) 24vw, 70vw' })}</span><span class="quadro__nome">${esc(c.nome)} ${icone('seta')}</span></a>`).join('\n    ')}
  </div></div>
</section>

<section class="seccao contentor" aria-labelledby="t-quem">
  <figure class="citacao">
    <blockquote><p id="t-quem">Nenhuma vela é por acaso.</p></blockquote>
    <figcaption>
      ${foto(QUEM.foto, { alt: '', sizes: '64px', classe: 'citacao__foto' })}
      <span><strong>Joyce Rocha</strong><span>${esc(QUEM.curto.split('. ')[0])}.</span></span>
    </figcaption>
    <a class="ligacao-seta" href="${url('/sobre/')}">A minha história ${icone('seta')}</a>
  </figure>
</section>

<section class="seccao seccao--ultima contentor" aria-label="Porque escolher a Chama &amp; Calma">
  <ul class="garantias">
    ${GARANTIAS.map((g) => `<li>${icone(g.icone)}<strong>${esc(g.t)}</strong><span>${esc(g.d)}</span></li>`).join('\n    ')}
  </ul>
</section>`;
}

/** A loja «Tudo» em filas, uma por categoria; a página de uma categoria em grelha. */
function loja(c) {
  const corpo = c
    ? `${filtroOcasioes(c)}\n    ${grelhaProdutos(c, { comEtiqueta: false })}`
    : categorias.map((cat) => {
      const ps = produtosDe(cat.id);
      if (!ps.length) return '';
      return `<section class="loja__fila" aria-labelledby="t-${cat.id}">
      <div class="seccao__cab"><h2 id="t-${cat.id}">${esc(cat.nome)}</h2><a class="ligacao-seta" href="${urlCategoria(cat)}">Ver ${ps.length} ${icone('seta')}</a></div>
      <div class="fila" data-fila>
        <div class="fila__faixa" data-fila-faixa>${ps.slice(0, 10).map((p) => cartaoProduto(p, { seta: false })).join('')}</div>
        <div class="fila__setas"><button type="button" data-fila-seta="esq" aria-label="Anteriores">${icone('esquerda')}</button><button type="button" data-fila-seta="dir" aria-label="Seguintes">${icone('direita')}</button></div>
      </div>
    </section>`;
    }).join('\n    ');
  return `${cabecaDePagina(c ? c.nome : 'Loja', c ? c.frase : 'Velas feitas à mão em cera de soja: para oferecer, para eventos e para casa.')}
<div class="loja contentor">
  ${separadores(c)}
  <div class="loja__painel" data-painel-loja>
    ${corpo}
  </div>
</div>`;
}

function produto(p) {
  const mais = produtosDe(p.categoria).filter((x) => x.id !== p.id).slice(0, 8);
  return `<div class="ficha contentor">
  ${migalhasProduto(p)}
  <div class="ficha__colunas">
    ${galeria(p, { minis: false, sizes: '(min-width: 900px) 30vw, 100vw' })}
    <div class="ficha__info">
      <p class="ficha__etiqueta">${etiqueta(p)}</p>
      <h1>${esc(p.nome)}</h1>
      <p class="ficha__preco">${preco(p)}</p>
      <p class="ficha__frase">${esc(p.frase)}</p>
      ${formularioProduto(p)}
    </div>
  </div>
</div>
${mais.length ? `<section class="seccao seccao--ultima contentor" aria-labelledby="t-mais">
  <div class="seccao__cab"><h2 id="t-mais">Da mesma coleção</h2><a class="ligacao-seta" href="${urlCategoria(categorias.find((x) => x.id === p.categoria))}">Ver tudo ${icone('seta')}</a></div>
  <div class="fila" data-fila><div class="fila__faixa" data-fila-faixa>${mais.map((x) => cartaoProduto(x, { seta: false })).join('')}</div></div>
</section>` : ''}`;
}

export const variante = {
  nome: 'Memória',
  tema: '#fbf8f3',
  fontes: ['onest.woff2'],
  cabecalho, rodape,
  preloadInicio: () => (capaVideo() ? [`<link rel="preload" as="image" href="${posterUrl(capaVideo())}" fetchpriority="high">`] : []),
  inicio, loja, produto, cesto, encomenda, sobre: () => sobre(), ajuda, contactos, legal, erro,
};
