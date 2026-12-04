// Proposta B «Calma»: o verde seco e o bege, tudo arredondado e calmo (Varela Round nos títulos, Nunito no texto).
// Cabeçalho com o logótipo ao centro e o menu dos dois lados; capa num cartão de cantos redondos com o vídeo (no
// telemóvel, o vídeo é o fundo do cartão); categorias em círculos; loja com a coluna das categorias à esquerda;
// ficha com as fotografias a deslizar e as escolhas em grupos; rodapé verde de cantos redondos.
import {
  MARCA, ANO, esc, url, foto, icone, logotipo, video, posterUrl, VIDEOS, categorias, produtosDe, destaques, preco, urlCategoria,
} from './util.mjs';
import { AVISO, GARANTIAS, QUEM, livro, redesHtml } from './conteudo.mjs';
import {
  cartaoProduto, filtroOcasioes, grelhaProdutos, formularioProduto, etiqueta, NAV, atual, cestoLigacao, menuBotao, gaveta,
  migalhasProduto, rodapeColunas, separadores,
} from './partes.mjs';
import { cabecaDePagina, cesto, encomenda, sobre, ajuda, contactos, legal, erro, galeria } from './comuns.mjs';

const capaVideo = () => (VIDEOS['capa-vela'] ? 'capa-vela' : Object.keys(VIDEOS)[0]);
const TITULO = 'Uma vela. Um aroma. Um momento.';
const FRASE = 'Velas de cera de soja feitas à mão por mim, com o nome, a cor e o aroma que escolher.';

function cabecalho(pg) {
  const nav = NAV();
  const sobreVideo = pg.inicio;
  const item = (n) => `<li><a href="${n.href}"${atual(pg, n) ? ' aria-current="page"' : ''}>${esc(n.t)}</a></li>`;
  return `<header class="cab${sobreVideo ? ' cab--sobre-video' : ''}">
  <div class="cab__dentro contentor">
    <div class="cab__esq">${menuBotao('gaveta')}<ul class="nav">${nav.slice(0, 3).map(item).join('')}</ul></div>
    <a class="cab__logo" href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('logo', { classe: 'cab__logo-cor', alt: '' })}${sobreVideo ? logotipo('logo-branco', { classe: 'cab__logo-branco', alt: '' }) : ''}</a>
    <div class="cab__dir"><ul class="nav">${nav.slice(3).map(item).join('')}</ul>${cestoLigacao()}</div>
  </div>
</header>
${gaveta(pg, { logo: logotipo('logo', { classe: 'gaveta__logo', alt: MARCA.nome }) })}`;
}

function rodape() {
  return `<footer class="rodape">
  <div class="rodape__caixa">
    <div class="rodape__dentro contentor">
      <div class="rodape__marca">
        <a href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('logo-branco', { classe: 'rodape__logo', alt: '' })}</a>
        <p>${esc(MARCA.frase)}</p>
        ${redesHtml('rodape__redes')}
      </div>
      ${rodapeColunas()}
    </div>
    <div class="rodape__fim contentor" data-ultima-linha>
      <p>© ${ANO} ${esc(MARCA.nome)}</p>
      <ul><li><a href="${url('/termos/')}">Termos</a></li><li><a href="${url('/privacidade/')}">Privacidade</a></li><li>${livro()}</li></ul>
    </div>
  </div>
</footer>`;
}

function inicio() {
  const v = capaVideo();
  const natal = produtosDe('natal');
  const fila = (natal.length ? natal : destaques()).slice(0, 8);
  return `<section class="capa" aria-label="Apresentação">
  <div class="capa__video">${v ? video(v) : ''}</div>
  <div class="capa__veu" aria-hidden="true"></div>
  <div class="capa__texto contentor">
    <a class="capa__aviso" href="${AVISO.href}">${icone('estrela')}<span>${esc(AVISO.texto)}</span></a>
    <h1>${esc(TITULO)}</h1>
    <p class="capa__frase">${esc(FRASE)}</p>
    <div class="capa__botoes">
      <a class="botao botao--claro" href="${url('/loja/')}">Ver a loja</a>
      <a class="botao botao--contorno-claro" href="${url('/loja/personalizados/')}">Personalizar uma vela</a>
    </div>
  </div>
</section>

<section class="seccao contentor" aria-labelledby="t-cats">
  <h2 class="sr" id="t-cats">Categorias</h2>
  <ul class="bolas">
    ${categorias.map((c) => `<li><a class="bola" href="${urlCategoria(c)}"><span class="bola__foto">${foto(c.foto, { alt: '', sizes: '160px' })}</span><span class="bola__nome">${esc(c.curto)}</span></a></li>`).join('\n    ')}
  </ul>
</section>

<section class="seccao contentor" aria-labelledby="t-natal">
  <div class="seccao__cab">
    <h2 id="t-natal">Natal 2026</h2>
    <a class="ligacao-seta" href="${url('/loja/natal/')}">Ver tudo ${icone('seta')}</a>
  </div>
  <div class="fila" data-fila>
    <div class="fila__faixa" data-fila-faixa>
      ${fila.map((p) => cartaoProduto(p)).join('\n      ')}
    </div>
  </div>
</section>

<section class="seccao contentor" aria-labelledby="t-quem">
  <div class="quem">
    <div class="quem__foto">${foto(QUEM.foto, { alt: QUEM.alt, sizes: '160px' })}</div>
    <div class="quem__texto">
      <h2 id="t-quem">${esc(QUEM.titulo)}</h2>
      <p>${esc(QUEM.curto)}</p>
      <a class="ligacao-seta" href="${url('/sobre/')}">A minha história ${icone('seta')}</a>
    </div>
  </div>
</section>

<section class="seccao seccao--ultima contentor" aria-label="Porque escolher a Chama &amp; Calma">
  <ul class="garantias">
    ${GARANTIAS.map((g) => `<li><span class="garantias__icone">${icone(g.icone)}</span><span class="garantias__texto"><strong>${esc(g.t)}</strong><span>${esc(g.d)}</span></span></li>`).join('\n    ')}
  </ul>
</section>`;
}

function loja(c) {
  return `${cabecaDePagina(c ? c.nome : 'Loja', c ? c.frase : 'Velas feitas à mão em cera de soja: para oferecer, para eventos e para casa.')}
<div class="loja contentor">
  <aside class="loja__lado">
    ${separadores(c)}
  </aside>
  <div class="loja__painel" data-painel-loja>
    ${filtroOcasioes(c)}
    ${grelhaProdutos(c, { comEtiqueta: false })}
  </div>
</div>`;
}

function produto(p) {
  const mais = produtosDe(p.categoria).filter((x) => x.id !== p.id).slice(0, 8);
  return `<div class="ficha contentor">
  ${migalhasProduto(p)}
  <div class="ficha__colunas">
    ${galeria(p)}
    <div class="ficha__info">
      <div class="ficha__cab">
        <p class="ficha__etiqueta">${etiqueta(p)}</p>
        <h1>${esc(p.nome)}</h1>
        <p class="ficha__preco">${preco(p)}</p>
        <p class="ficha__frase">${esc(p.frase)}</p>
      </div>
      ${formularioProduto(p)}
    </div>
  </div>
</div>
${mais.length ? `<section class="seccao seccao--ultima contentor" aria-labelledby="t-mais">
  <div class="seccao__cab"><h2 id="t-mais">Também pode gostar</h2></div>
  <div class="fila" data-fila><div class="fila__faixa" data-fila-faixa>${mais.map((x) => cartaoProduto(x)).join('')}</div></div>
</section>` : ''}`;
}

export const variante = {
  nome: 'Calma',
  tema: '#f3ede3',
  fontes: ['varela-round.woff2', 'nunito.woff2'],
  cabecalho, rodape,
  preloadInicio: () => (capaVideo() ? [`<link rel="preload" as="image" href="${posterUrl(capaVideo())}" fetchpriority="high">`] : []),
  inicio, loja, produto, cesto, encomenda, sobre, ajuda, contactos, legal, erro,
};
