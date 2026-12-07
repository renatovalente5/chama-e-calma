// As páginas comuns do site (o aspeto vem do CSS): a cabeça das páginas,
// o cesto, a encomenda, a ajuda, os contactos, as legais, a 404 e a galeria da ficha.
import { CFG, esc, url, icone, foto, AROMAS, produtos, urlProduto, precoTexto } from './util.mjs';
import { QUEM, AJUDA, CONTACTOS, ERRO, NOTA_PREVIA, PAGINA_AROMAS, canalHtml } from './conteudo.mjs';
import { miolosDoCesto, miolosDaEncomenda, fotosDoProduto } from './partes.mjs';

/** A cabeça de uma página: o título, a frase e, se houver, uma ligação com seta ({ href, t }). */
export function cabecaDePagina(titulo, frase, { classe = '', ligacao = null } = {}) {
  return `<header class="pagina-cab contentor${classe ? ' ' + classe : ''}">
  <h1>${esc(titulo)}</h1>
  ${frase ? `<p>${esc(frase)}</p>` : ''}
  ${ligacao ? `<a class="ligacao-seta" href="${ligacao.href}">${esc(ligacao.t)} ${icone('seta')}</a>` : ''}
</header>`;
}

/** «Conheça os nossos aromas»: cada aroma com a sua cor, a frase curta e, quando há, a vela de aroma dele. As misturas
 *  levam as duas cores («#cor1 #cor2» no catálogo). */
export function aromas() {
  const fundo = (cor) => {
    const c = String(cor || '').split(/\s+/).filter(Boolean);
    return c.length > 1 ? `linear-gradient(135deg, ${c[0]} 50%, ${c[1]} 50%)` : c[0] || 'var(--suave)';
  };
  return `${cabecaDePagina(PAGINA_AROMAS.titulo, PAGINA_AROMAS.frase)}
<div class="aromas contentor">
  <ul class="aromas__lista">
    ${AROMAS.map((a) => {
    const vela = produtos.find((p) => p.aroma === a.id);
    return `<li class="aroma" id="${esc(a.id)}">
      <span class="aroma__cor" style="--cor:${esc(fundo(a.cor))}" aria-hidden="true"></span>
      <div class="aroma__texto">
        <h2>${esc(a.nome)}</h2>
        ${a.descricao ? `<p>${esc(a.descricao)}</p>` : ''}
        ${vela ? `<a class="ligacao-seta" href="${urlProduto(vela)}">Ver a vela · ${precoTexto(vela)} ${icone('seta')}</a>` : ''}
      </div>
    </li>`;
  }).join('\n    ')}
  </ul>
</div>`;
}

export const cesto = () => `${cabecaDePagina('Cesto', '')}
<div class="contentor pagina-corpo">${miolosDoCesto()}</div>`;

export const encomenda = () => `${cabecaDePagina('Encomenda', '')}
<div class="contentor pagina-corpo">${miolosDaEncomenda().replace('<form class="encomenda"', `<form class="encomenda" data-previa="${esc(CFG.previa ? NOTA_PREVIA : '')}"`)}</div>`;

/** Depois da página de pagamento da Stripe: o site.js pergunta ao Worker como está a encomenda (?e=&c=&s=) e escreve
 *  aqui o resumo, a referência Multibanco que falta pagar, ou que o pagamento não se concluiu. */
export const obrigado = () => `<div class="obrigado contentor pagina-corpo" data-obrigado>
  <h1 tabindex="-1" data-obrigado-titulo>Obrigada!</h1>
  <div class="obrigado__corpo" data-obrigado-corpo aria-live="polite"><p>Um momento: estou a ver a sua encomenda…</p></div>
  <noscript><p>A confirmação da encomenda chega-lhe por email.</p></noscript>
</div>`;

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
