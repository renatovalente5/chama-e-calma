// As páginas que as três propostas fazem da mesma maneira (o aspeto vem do CSS de cada uma): a cabeça das páginas,
// o cesto, a encomenda, a ajuda, os contactos, as legais, a 404 e a galeria da ficha.
import { CFG, esc, url, icone, foto } from './util.mjs';
import { QUEM, AJUDA, CONTACTOS, ERRO, NOTA_PREVIA, canalHtml } from './conteudo.mjs';
import { miolosDoCesto, miolosDaEncomenda, fotosDoProduto } from './partes.mjs';

export function cabecaDePagina(titulo, frase, { classe = '' } = {}) {
  return `<header class="pagina-cab contentor${classe ? ' ' + classe : ''}">
  <h1>${esc(titulo)}</h1>
  ${frase ? `<p>${esc(frase)}</p>` : ''}
</header>`;
}

export const cesto = () => `${cabecaDePagina('Cesto', '')}
<div class="contentor pagina-corpo">${miolosDoCesto()}</div>`;

export const encomenda = () => `${cabecaDePagina('Encomenda', '')}
<div class="contentor pagina-corpo">${miolosDaEncomenda().replace('<form class="encomenda"', `<form class="encomenda" data-previa="${esc(CFG.previa ? NOTA_PREVIA : '')}"`)}</div>`;

export function sobre({ botao = 'botao botao--principal' } = {}) {
  return `<div class="sobre contentor">
  <div class="sobre__foto">${foto(QUEM.foto, { alt: QUEM.alt, sizes: '(min-width: 900px) 420px, 80vw', prioridade: true })}</div>
  <div class="sobre__texto">
    <h1>${esc(QUEM.titulo)}</h1>
    ${QUEM.texto.map((t) => `<p>${esc(t)}</p>`).join('\n    ')}
    <ul class="factos">
      ${QUEM.factos.map((f) => `<li><strong>${esc(f.t)}</strong><span>${esc(f.d)}</span></li>`).join('\n      ')}
    </ul>
    <a class="${botao}" href="${url('/loja/')}">Ver as velas</a>
  </div>
</div>`;
}

export function ajuda() {
  const s = AJUDA.seccoes();
  return `${cabecaDePagina(AJUDA.titulo, AJUDA.frase)}
<div class="ajuda contentor">
  <nav class="ajuda__indice" aria-label="Nesta página"><ul>${s.map((x) => `<li><a href="#${x.id}">${esc(x.t)}</a></li>`).join('')}</ul></nav>
  <div class="ajuda__seccoes texto">
    ${s.map((x) => `<section id="${x.id}" class="ajuda__seccao"><h2>${esc(x.t)}</h2>${x.html}</section>`).join('\n    ')}
  </div>
</div>`;
}

export function contactos() {
  return `${cabecaDePagina(CONTACTOS.titulo, CONTACTOS.frase)}
<div class="contactos contentor">
  <div class="canais">${CONTACTOS.canais().map((c) => canalHtml(c, 'canal')).join('')}</div>
  <p class="contactos__local">${icone('local')}<span>${esc(CONTACTOS.local)}</span></p>
</div>`;
}

export const legal = (doc) => `${cabecaDePagina(doc.titulo, doc.frase)}
<div class="contentor pagina-corpo"><div class="texto">${doc.html()}</div></div>`;

export const erro = () => `<div class="erro contentor">
  <h1>${esc(ERRO.titulo)}</h1>
  <p>${esc(ERRO.frase)}</p>
  <a class="botao botao--principal" href="${url('/loja/')}">Ir para a loja</a>
</div>`;

/** A galeria da ficha: as fotografias numa faixa que desliza; miniaturas (computador) e/ou pontos (telemóvel). */
export function galeria(p, { minis = true, pontos = true, classe = 'galeria', sizes } = {}) {
  const fs = fotosDoProduto(p, sizes ? { sizes } : undefined);
  const varias = fs.length > 1;
  return `<div class="${classe}" data-galeria>
      <div class="${classe}__faixa" data-galeria-faixa>
        ${fs.map((f) => `<figure class="${classe}__foto">${f.img}</figure>`).join('\n        ')}
      </div>
      ${varias && minis ? `<div class="${classe}__minis">${fs.map((f, i) => `<button type="button" data-mostra="${i}" aria-current="${i === 0}" aria-label="Fotografia ${i + 1}">${f.mini}</button>`).join('')}</div>` : ''}
      ${varias && pontos ? `<div class="${classe}__pontos" aria-hidden="true">${fs.map((f, i) => `<button type="button" data-galeria-ponto="${i}" aria-current="${i === 0}" tabindex="-1"></button>`).join('')}</div>` : ''}
    </div>`;
}
