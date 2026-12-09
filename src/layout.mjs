// O esqueleto de todas as páginas: <head>, cabeçalho e rodapé.
import { CFG, MARCA, EMAIL, esc, asset, absoluto, absolutoAsset, instagramUrl, icone } from './util.mjs';

/** O botão dos 5% (a Joyce pediu-o a 4 dez: «durante toda a experiência do cliente pelo site enquanto vê os produtos»).
 *  Fica em baixo, à esquerda; abre um cartão pequeno com o código e «Copiar». Não aparece na encomenda (lá há o campo
 *  do código) e, no início, só depois dos botões da capa (o site.js esconde-o enquanto estão à vista). */
function cupao(pg) {
  const d = MARCA.desconto;
  if (!d || !d.codigo || pg.id === 'encomenda' || pg.id === 'obrigado') return '';
  return `<div class="cupao${pg.inicio ? ' cupao--escondido' : ''}" data-cupao>
  <div class="cupao__painel" id="cupao-painel" role="dialog" aria-labelledby="cupao-titulo" hidden>
    <button class="cupao__fechar" type="button" aria-label="Fechar" data-cupao-fechar>${icone('fechar')}</button>
    <p class="cupao__titulo" id="cupao-titulo">${esc(d.frase)}</p>
    <p class="cupao__texto" role="status" data-cupao-texto>Já vai aplicado no fim da encomenda.</p>
    <button class="cupao__codigo" type="button" data-cupao-copiar="${esc(d.codigo)}"><span>${esc(d.codigo)}</span><span class="cupao__copiar" data-cupao-estado>Copiar</span></button>
  </div>
  <button class="cupao__botao" type="button" aria-expanded="false" aria-controls="cupao-painel" aria-label="${esc(d.frase)}: ver o código" data-cupao-abrir><span aria-hidden="true">${d.percentagem}%</span></button>
</div>`;
}

/** A janela dos 5% da primeira visita (a Joyce, 9 dez 2026): o site.js abre-a uma vez. Vai onde vai o botão dos 5%
    (a encomenda tem o campo do código, já com ele, e o obrigado vem depois dela). */
function boasVindas(pg) {
  const d = MARCA.desconto;
  if (!d || !d.codigo || pg.id === 'encomenda' || pg.id === 'obrigado') return '';
  return `<dialog class="boas-vindas" data-boas-vindas aria-labelledby="boas-vindas-titulo">
  <div class="boas-vindas__caixa">
    <button class="boas-vindas__fechar" type="button" aria-label="Fechar" data-boas-vindas-fechar>${icone('fechar')}</button>
    <span class="boas-vindas__selo" aria-hidden="true">${icone('presente')}</span>
    <h2 class="boas-vindas__titulo" id="boas-vindas-titulo" tabindex="-1">${esc(d.frase)}</h2>
    <p class="boas-vindas__texto">O desconto já vai aplicado no fim da encomenda.</p>
    <button class="botao botao--principal botao--largo boas-vindas__continuar" type="button" data-boas-vindas-continuar>Continuar</button>
  </div>
</dialog>`;
}

/** As páginas que fazem as contas da encomenda (o assets/js/contas.js, que o build gera, vai antes do site.js). */
const CONTAS = new Set(['cesto', 'encomenda', 'obrigado']);

export function documento(v, pg) {
  const nome = MARCA.nome;
  const titulo = pg.inicio ? `${nome} · Velas personalizadas feitas à mão` : `${pg.titulo} · ${nome}`;
  const descricao = pg.descricao || MARCA.descricao;
  const imagem = pg.imagem || absolutoAsset(`/assets/marca/partilha-${CFG.variante}.jpg`);
  const indexar = !CFG.previa && pg.indexar !== false;
  const ld = (pg.ld || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n');
  const q = `?v=${CFG.versao}`;
  return `<!doctype html>
<html lang="pt-PT" class="v-${CFG.variante}" data-base="${esc(CFG.base)}"${CFG.api ? ` data-api="${esc(CFG.api)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
${indexar ? `<link rel="canonical" href="${absoluto(pg.caminho)}">` : '<meta name="robots" content="noindex, nofollow">'}
<meta property="og:type" content="${pg.produto ? 'product' : 'website'}">
<meta property="og:locale" content="pt_PT">
<meta property="og:site_name" content="${esc(nome)}">
<meta property="og:title" content="${esc(pg.inicio ? nome : pg.titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${absoluto(pg.caminho)}">
<meta property="og:image" content="${imagem}">
<meta property="og:image:width" content="${pg.imagemW || 1200}">
<meta property="og:image:height" content="${pg.imagemH || 630}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${v.tema}">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="${asset('/assets/marca/favicon.ico')}" sizes="48x48">
<link rel="icon" href="${asset('/assets/marca/simbolo-icone.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${asset('/assets/marca/icone-180.png')}">
${v.fontes.map((f) => `<link rel="preload" href="${asset('/assets/fontes/' + f)}" as="font" type="font/woff2" crossorigin>`).join('\n')}
${(pg.preload || []).join('\n')}
<link rel="stylesheet" href="${asset('/assets/fontes/fontes.css')}${q}">
<link rel="stylesheet" href="${asset('/assets/css/comum.css')}${q}">
<link rel="stylesheet" href="${asset(`/assets/css/${CFG.variante}.css`)}${q}">
${CONTAS.has(pg.id) ? `<script src="${asset('/assets/js/contas.js')}${q}" defer></script>\n` : ''}<script src="${asset('/assets/js/site.js')}${q}" defer></script>
${ld}
</head>
<body class="pg-${esc(pg.id)}${pg.classe ? ' ' + pg.classe : ''}" data-pagina="${esc(pg.id)}">
<a class="saltar" href="#conteudo">Saltar para o conteúdo</a>
${v.cabecalho(pg)}
<main id="conteudo">
${pg.corpo}
</main>
${v.rodape(pg)}
${cupao(pg)}
${boasVindas(pg)}
<div class="aviso" role="status" aria-live="polite" hidden></div>
</body>
</html>
`;
}

/** Os dados estruturados da página inicial (o negócio e o site). */
export function ldInicio() {
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: MARCA.nome, url: absoluto('/') },
    {
      '@context': 'https://schema.org', '@type': 'Store', name: MARCA.nome, url: absoluto('/'),
      image: absolutoAsset(`/assets/marca/partilha-${CFG.variante}.jpg`), logo: absolutoAsset('/assets/marca/icone-512.png'),
      slogan: MARCA.frase, email: EMAIL,
      address: { '@type': 'PostalAddress', addressLocality: 'Agualva-Cacém', addressRegion: 'Lisboa', addressCountry: 'PT' },
      sameAs: [instagramUrl()],
    },
  ];
}
