// O site da Chama & Calma: a proposta A «Vinho», que a Joyce escolheu a 4 dez 2026 (a B e a C saíram nesse dia).
// O vinho, o creme e o dourado de que ela gosta, na Montserrat (a letra do logótipo). Por cima, presos ao topo, a
// faixa vinho (os 5% da primeira encomenda e o prazo do Natal) e o cabeçalho; capa com o vídeo a ecrã inteiro (no
// computador, três vídeos ao alto lado a lado, para ficarem nítidos); loja em grelha com pastilhas; ficha com a
// fotografia grande e as miniaturas por baixo; rodapé vinho com o logótipo de letras claras.
import {
  MARCA, ANO, esc, url, foto, icone, logotipo, video, posterUrl, VIDEOS, categorias, produtosDe, destaques, preco, urlCategoria,
  OPINIOES, fora, instagramUrl,
} from './util.mjs';
import { FAIXA, INICIO, GARANTIAS, QUEM, PAGINA_AROMAS, livro, redesHtml } from './conteudo.mjs';
import {
  cartaoProduto, cartaoCategoria, separadores, filtroOcasioes, grelhaProdutos, formularioProduto, etiqueta, navHtml,
  cestoLigacao, menuBotao, gaveta, migalhasProduto, rodapeColunas,
} from './partes.mjs';
import { cabecaDePagina, cesto, encomenda, obrigado, sobre, ajuda, contactos, legal, erro, galeria, aromas } from './comuns.mjs';
import { assinatura } from './assinatura-r-digital.mjs';

// A ordem que a Joyce pediu (4 dez): o coco com 2 pavios (o escuro, por baixo do título; no telemóvel é o único), os
// copos com os pauzinhos dos pavios e as margaridas (em vez da cera a verter: ela pediu-o às 20:01 e disse que fica este)
// e a vela das margaridas.
const capaVideos = () => { const v = ['capa-coco', 'capa-pavios', 'capa-margaridas'].filter((n) => VIDEOS[n]); return v.length ? v : Object.keys(VIDEOS).slice(0, 3); };

// A faixa: um texto mais curto no telemóvel, onde as duas ficam uma por cima da outra (a do Natal sobe com a página).
const faixa = () => `<div class="faixa">${FAIXA.map((f) => `<a href="${f.href}"${f.ate ? ` data-ate="${f.ate}"` : ''}>${f.curto
  ? `<span class="faixa__longo">${esc(f.longo)}</span><span class="faixa__curto">${esc(f.curto)}</span>`
  : `<span>${esc(f.longo)}</span>`} ${icone('seta')}</a>`).join('')}</div>`;

function cabecalho(pg) {
  const sobreVideo = pg.inicio;
  const classes = ['topo', sobreVideo && 'topo--sobre-video', FAIXA.some((f) => f.ate) && 'topo--com-prazo'].filter(Boolean).join(' ');
  return `<div class="${classes}">
${faixa()}
<header class="cab${sobreVideo ? ' cab--sobre-video' : ''}">
  <div class="cab__dentro contentor">
    <a class="cab__logo" href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('logo', { classe: 'cab__logo-cor', alt: '' })}${sobreVideo ? logotipo('logo-branco', { classe: 'cab__logo-branco', alt: '' }) : ''}</a>
    <nav class="cab__nav" aria-label="Principal">${navHtml(pg)}</nav>
    <div class="cab__acoes">${cestoLigacao()}${menuBotao('gaveta')}</div>
  </div>
</header>
</div>
${gaveta(pg, { logo: logotipo('logo', { classe: 'gaveta__logo', alt: MARCA.nome }) })}`;
}

// O que dizem os clientes: as mensagens mais recentes do destaque «Feedbacks» do Instagram dela, sem nomes.
function opinioes() {
  const o = OPINIOES;
  if (!o.lista.length) return '';
  return `<section class="seccao contentor opinioes" aria-labelledby="t-opinioes">
  <div class="seccao__cab"><h2 id="t-opinioes">${esc(o.titulo)}</h2></div>
  <div class="fila" data-fila>
    <div class="fila__faixa opinioes__lista" data-fila-faixa>
      ${o.lista.map((x) => `<figure class="opiniao"><blockquote><p>${esc(x.texto)}</p></blockquote><figcaption>${esc(x.sobre)}</figcaption></figure>`).join('\n      ')}
    </div>
    <div class="fila__setas" aria-hidden="true"><button type="button" data-fila-seta="esq" tabindex="-1">${icone('esquerda')}</button><button type="button" data-fila-seta="dir" tabindex="-1">${icone('direita')}</button></div>
  </div>
  <p class="opinioes__nota">${esc(o.nota)} ${fora(instagramUrl(), 'Ver no Instagram')}</p>
</section>`;
}

function rodape() {
  return `<footer class="rodape">
  <div class="rodape__dentro contentor">
    <div class="rodape__marca">
      <a href="${url('/')}" aria-label="${esc(MARCA.nome)}, página inicial">${logotipo('logo-branco', { classe: 'rodape__logo', alt: '' })}</a>
      <p>${esc(MARCA.frase)}</p>
      ${redesHtml('rodape__redes')}
    </div>
    ${rodapeColunas()}
  </div>
  <div class="rodape__fim contentor">
    <p>© ${ANO} ${esc(MARCA.nome)}</p>
    <ul><li><a href="${url('/termos/')}">Termos</a></li><li><a href="${url('/privacidade/')}">Privacidade</a></li><li>${livro()}</li></ul>
  </div>
  ${assinatura({ tom: 'escuro' })}
</footer>`;
}

function inicio() {
  const vs = capaVideos();
  const natal = produtosDe('natal');
  const fila = (natal.length ? natal : destaques()).slice(0, 8);
  return `<section class="capa" aria-label="Apresentação">
  <div class="capa__videos capa__videos--${vs.length}">
    ${vs.map((n, i) => `<div class="capa__video">${video(n, { classe: '', rotulo: '' }).replace('<video', `<video data-capa="${i}"`)}</div>`).join('\n    ')}
  </div>
  <div class="capa__veu" aria-hidden="true"></div>
  <div class="capa__texto contentor">
    <p class="capa__sobre"><span>${INICIO.sobretitulo.split(' · ').map((t, i) => (i ? `<span class="capa__sobre-mais"> · ${esc(t)}</span>` : esc(t))).join('')}</span></p>
    <h1>${esc(INICIO.titulo)}</h1>
    <p class="capa__frase">${esc(INICIO.frase)}</p>
    <div class="capa__botoes">
      <a class="botao botao--claro" href="${INICIO.botoes[0].href}">${esc(INICIO.botoes[0].t)}</a>
      <a class="botao botao--contorno-claro" href="${INICIO.botoes[1].href}">${esc(INICIO.botoes[1].t)}</a>
    </div>
  </div>
</section>

<section class="seccao contentor" aria-labelledby="t-ocasioes">
  <div class="seccao__cab"><h2 id="t-ocasioes">Para cada ocasião</h2></div>
  <div class="fila fila--categorias"><div class="fila__faixa categorias">
    ${categorias.map((c) => cartaoCategoria(c)).join('\n    ')}
  </div></div>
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
    <div class="fila__setas" aria-hidden="true"><button type="button" data-fila-seta="esq" tabindex="-1">${icone('esquerda')}</button><button type="button" data-fila-seta="dir" tabindex="-1">${icone('direita')}</button></div>
  </div>
</section>

<section class="seccao contentor quem" aria-labelledby="t-quem">
  <div class="quem__foto">${foto(QUEM.foto, { alt: QUEM.alt, sizes: '(min-width: 900px) 380px, 60vw' })}</div>
  <div class="quem__texto">
    <h2 id="t-quem" class="quem__ola">${esc(QUEM.titulo)}</h2>
    <p class="quem__frase">${esc(QUEM.frase)}</p>
    <p>${esc(QUEM.curto)}</p>
    <a class="ligacao-seta" href="${url('/sobre/')}">A minha história ${icone('seta')}</a>
  </div>
</section>

${opinioes()}

<section class="seccao seccao--ultima contentor" aria-label="Porque escolher a Chama &amp; Calma">
  <ul class="garantias">
    ${GARANTIAS.map((g) => `<li><span class="garantias__icone">${icone(g.icone)}</span><strong>${esc(g.t)}</strong><span>${esc(g.d)}</span></li>`).join('\n    ')}
  </ul>
</section>`;
}

function loja(c) {
  // nas velas de aroma, a ligação para «Conheça os nossos aromas»
  const ligacao = c?.id === 'aromas' ? { href: url('/aromas/'), t: PAGINA_AROMAS.titulo } : null;
  return `${cabecaDePagina(c ? c.nome : 'Loja', c ? c.frase : 'Velas feitas à mão em cera de soja: para oferecer, para eventos e para casa.', { ligacao })}
<div class="loja contentor">
  ${separadores(c)}
  <div class="loja__painel" data-painel-loja>
    ${filtroOcasioes(c)}
    ${grelhaProdutos(c)}
  </div>
</div>`;
}

function produto(p) {
  const mais = produtosDe(p.categoria).filter((x) => x.id !== p.id).slice(0, 8);
  return `<div class="ficha contentor">
  ${migalhasProduto(p)}
  <div class="ficha__colunas">
    ${galeria(p, { pontos: false })}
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
  <div class="seccao__cab"><h2 id="t-mais">Mais de ${esc(categorias.find((x) => x.id === p.categoria).nome)}</h2><a class="ligacao-seta" href="${urlCategoria(categorias.find((x) => x.id === p.categoria))}">Ver tudo ${icone('seta')}</a></div>
  <div class="fila" data-fila>
    <div class="fila__faixa" data-fila-faixa>${mais.map((x) => cartaoProduto(x)).join('')}</div>
    <div class="fila__setas" aria-hidden="true"><button type="button" data-fila-seta="esq" tabindex="-1">${icone('esquerda')}</button><button type="button" data-fila-seta="dir" tabindex="-1">${icone('direita')}</button></div>
  </div>
</section>` : ''}`;
}

export const variante = {
  nome: 'Vinho',
  tema: '#6b1f2c',
  fontes: ['montserrat.woff2'],
  cabecalho, rodape,
  preloadInicio: () => (capaVideos()[0] ? [`<link rel="preload" as="image" href="${posterUrl(capaVideos()[0])}" fetchpriority="high">`] : []),
  inicio, loja, produto, cesto, encomenda, obrigado, sobre, ajuda, contactos, legal, erro, aromas,
};
