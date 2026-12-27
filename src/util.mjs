// Peças pequenas do site: o conteúdo, caminhos, escapar texto, preços, imagens, ícones e o logótipo.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import * as R from './lib/regras.mjs';

const raiz = new URL('..', import.meta.url);
const ler = (f) => JSON.parse(readFileSync(new URL(f, raiz), 'utf8'));

// ——— o conteúdo (o formato está no cabeçalho de src/lib/regras.mjs; o painel edita-o) ———
export const MARCA = ler(R.FICHEIROS.loja);
/** O email que o site mostra (Contactos, rodapé, Termos, Privacidade e as ligações «mailto»): o dos dados legais, que
 *  a Joyce muda no painel («Dados da loja → Dados legais»); sem ele, o da loja (o loja.email, que o painel não muda). */
export const emailDe = (loja) => (typeof loja?.empresa?.email === 'string' && loja.empresa.email.trim()) || loja?.email;
export const EMAIL = emailDe(MARCA);
const CAT = ler(R.FICHEIROS.catalogo);
/** A descrição de cada fotografia de media/fotos ({ alt }). */
export const FOTOS = ler(R.FICHEIROS.fotos);
const TODOS = Object.fromEntries(readdirSync(new URL(`${R.PASTAS.produtos}/`, raiz)).filter((f) => f.endsWith('.json')).sort()
  .map((f) => [f.slice(0, -5), ler(`${R.PASTAS.produtos}/${f}`)]));
const NA_PASTA = readdirSync(new URL(`${R.PASTAS.fotos}/`, raiz)).filter((f) => /\.jpg$/i.test(f)).map((f) => f.replace(/\.jpg$/i, ''));
/** Os problemas do conteúdo, pelas regras: o src/build.mjs pára nos que «bloqueiam»; um produto com um que
 *  «neutraliza» não aparece no site (o painel não o deixa gravar assim). */
export const PROBLEMAS = R.problemas({ loja: MARCA, catalogo: CAT, produtos: TODOS, fotos: FOTOS, ficheiros: { fotos: NA_PASTA } });
const ESCONDIDOS = new Set(PROBLEMAS.filter((p) => p.classe === 'neutraliza').map((p) => p.chave.split(':')[1]));
/** O catálogo como o site o mostra: os produtos no site («publicado») pela «ordem», e os aromas e as cores à venda (um
 *  com «disponivel: false» sai das escolhas e da página dos aromas sem se apagar). */
export const CATALOGO = {
  categorias: CAT.categorias,
  ocasioes: CAT.ocasioes,
  aromas: CAT.aromas.filter(R.disponivel),
  cores: CAT.cores.filter(R.disponivel),
  produtos: Object.entries(TODOS).filter(([id, p]) => R.noSite(p) && !ESCONDIDOS.has(id))
    .map(([id, p]) => ({ id, ...p })).sort((a, b) => R.ordemDe(a) - R.ordemDe(b)),
};
/** Todos os aromas e todas as cores, também os que saíram de venda (os nomes do que já está nos cestos). */
export const TODOS_AROMAS = CAT.aromas;
export const TODAS_CORES = CAT.cores;
// As versões web das fotografias (python3 scripts/imagens.py: .cache/imagens/manifesto.json):
// { nome: { w, h, resumo, larguras, formatos, jpg, painel } }; cada versão chama-se <nome>-<resumo>-<largura>.webp.
const MANIFESTO = new URL('.cache/imagens/manifesto.json', raiz);
export const IMAGENS = existsSync(MANIFESTO) ? JSON.parse(readFileSync(MANIFESTO, 'utf8')).fotos : {};
export const VIDEOS = ler('content/videos.json');
export const OPINIOES = ler('content/opinioes.json');
export const ANO = 2026;

// A configuração da construção (src/build.mjs preenche-a a partir da linha de comandos).
// api: o endereço do Worker das encomendas (docs/ENCOMENDAS.md); vazio, o botão de pagar só avisa que não está ligado.
export const CFG = { variante: 'a', base: '', baseImg: '', site: 'http://127.0.0.1:8985', previa: true, versao: '1', api: '' };

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Ligação dentro do site: url('/loja/') → '/loja/' (com --base=/x, '/x/loja/'). */
export const url = (caminho = '/') => `${CFG.base}${caminho}`;
/** Ficheiro de assets/: asset('/assets/css/a.css'). */
export const asset = (caminho) => `${CFG.baseImg}${caminho}`;
export const absoluto = (caminho) => `${CFG.site}${CFG.base}${caminho}`;
export const absolutoAsset = (caminho) => `${CFG.site}${CFG.baseImg}${caminho}`;

/** O que a marca ainda não disse: aparece assim na pré-visualização (o teste --final impede que vá para o ar). */
export const porConfirmar = (o) => `<span class="por-confirmar">[por confirmar: ${esc(o)}]</span>`;
/** A morada dos Termos e da Privacidade. A morada completa só se pede à marca depois de o site estar pago (o Renato,
 *  9 dez 2026): até lá, a pré-visualização mostra a localidade, sem marcar a falta; o site final marca-a, e o
 *  «Conferir o que sai» com --final pára. */
export const moradaHtml = (empresa = MARCA.empresa || {}, { previa = CFG.previa, local = MARCA.local } = {}) => {
  const texto = (v) => (typeof v === 'string' ? v.trim() : '');
  if (texto(empresa.morada)) return esc(texto(empresa.morada));
  if (previa && texto(local)) return esc(texto(local));
  return porConfirmar('morada completa');
};

// ——— catálogo ———
export const produtos = CATALOGO.produtos;
const HOJE = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
// passado o prazo do Natal, a frase da categoria deixa de dizer «Encomendas até 18 de dezembro.»
export const categorias = CATALOGO.categorias.map((c) => (c.id === 'natal' && HOJE > (MARCA.natal?.fim || '9999')
  ? { ...c, frase: String(c.frase || '').replace(/\s*Encomendas até [^.]*\./i, '').trim() } : c));
export const ocasioes = CATALOGO.ocasioes;
export const AROMAS = CATALOGO.aromas;
export const CORES = CATALOGO.cores;
export const produto = (id) => produtos.find((p) => p.id === id);
export const categoria = (id) => categorias.find((c) => c.id === id);
export const ocasiao = (id) => ocasioes.find((o) => o.id === id);
export const produtosDe = (cat) => produtos.filter((p) => p.categoria === cat);
export const destaques = () => produtos.filter((p) => p.destaque);
export const urlProduto = (p) => url(`/produto/${p.id}/`);
export const urlCategoria = (c) => url(`/loja/${c.id}/`);
/** As ocasiões que têm produtos nesta categoria (ou em toda a loja), pela ordem do catálogo. */
export const ocasioesDe = (cat) => ocasioes.filter((o) => produtos.some((p) => (!cat || p.categoria === cat) && p.ocasioes.includes(o.id)));

export const euros = (n) => `${n.toFixed(2).replace('.', ',')} €`;
/** O preço de um produto: «15,99 €», «3,85 € / unid.» nos brindes, ou o aviso enquanto não houver preço. */
export function preco(p, { classe = 'preco' } = {}) {
  if (typeof p.preco !== 'number') return `<span class="${classe} ${classe}--falta">${porConfirmar('preço')}</span>`;
  return `<span class="${classe}">${euros(p.preco)}${p.unidade ? `<span class="${classe}__unid"> / ${esc(p.unidade)}</span>` : ''}</span>`;
}
export const precoTexto = (p) => (typeof p.preco === 'number' ? euros(p.preco) : '');

// ——— contactos: WhatsApp (só a ligação), email e redes ———
export const whatsappUrl = (texto = '') => `https://wa.me/${MARCA.whatsapp}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
export const instagramUrl = () => `https://www.instagram.com/${MARCA.instagram}/`;
export const mailto = (assunto) => `mailto:${EMAIL}?subject=${encodeURIComponent(assunto)}`;
/** Ligação para fora: abre num separador novo. */
export const fora = (href, conteudo, atributos = '') => `<a href="${esc(href)}" target="_blank" rel="noopener"${atributos ? ' ' + atributos : ''}>${conteudo}</a>`;

// ——— imagens ———
/** A versão web de uma fotografia: /assets/img/<nome>-<resumo>-<largura>.<formato> (o resumo muda com o original). */
const versao = (nome, m, w, formato = 'webp') => asset(`/assets/img/${nome}-${m.resumo}-${w}.${formato}`);
/** <img> responsivo de uma fotografia de media/fotos (webp nas larguras do manifesto das imagens). */
export function foto(nome, { alt = '', sizes = '100vw', classe = '', prioridade = false, atributos = '' } = {}) {
  const m = IMAGENS[nome];
  if (!m) throw new Error(`Imagem desconhecida: ${nome} (correr scripts/imagens.py)`);
  const srcset = m.larguras.map((w) => `${versao(nome, m, w)} ${w}w`).join(', ');
  const media = m.larguras.find((w) => w >= 700) || m.larguras.at(-1);
  const preguica = prioridade ? ' fetchpriority="high"' : ' loading="lazy"';
  return `<img${classe ? ` class="${classe}"` : ''} src="${versao(nome, m, media)}" srcset="${srcset}" sizes="${sizes}" width="${m.w}" height="${m.h}" alt="${esc(alt)}"${preguica} decoding="async"${atributos ? ' ' + atributos : ''}>`;
}
export const fotoUrl = (nome, w) => {
  const m = IMAGENS[nome];
  const larg = m.larguras.find((x) => x >= w) || m.larguras.at(-1);
  return versao(nome, m, larg);
};
export const jpgDe = (nome) => `${CFG.site}${versao(nome, IMAGENS[nome], IMAGENS[nome].jpg, 'jpg')}`;

/** Um vídeo de capa: mudo, em ciclo, com o poster do próprio <video> (o site.js só o arranca depois do «load»). */
// Ecrãs deitados (computador, tablet ao baixo): recebem a versão «paisagem» do vídeo, quando há.
export const DEITADO = '(min-aspect-ratio: 1/1)';
export function video(nome, { classe = '', rotulo = '', paisagem = false } = {}) {
  const v = VIDEOS[nome];
  if (!v) throw new Error(`Vídeo desconhecido: ${nome}`);
  const p = paisagem && v.paisagem;
  const aria = rotulo ? ` aria-label="${esc(rotulo)}"` : ' aria-hidden="true"';
  const fonte = `<source src="${asset(`/assets/video/${nome}.mp4`)}" type="video/mp4">`;
  if (!p) {
    return `<video${classe ? ` class="${classe}"` : ''} muted loop playsinline preload="none" poster="${posterUrl(nome)}" width="${v.w}" height="${v.h}" data-video${aria}>${fonte}</video>`;
  }
  // Com duas versões, o poster vai num <picture> por trás (o atributo «poster» não muda com o ecrã); o vídeo, sem
  // poster, fica transparente até ter o primeiro fotograma, que é igual ao poster.
  return `<picture class="video-poster"><source media="${DEITADO}" srcset="${posterUrl(nome, true)}" width="${p.w}" height="${p.h}"><img src="${posterUrl(nome)}" width="${v.w}" height="${v.h}" alt="" fetchpriority="high"></picture>`
    + `<video${classe ? ` class="${classe}"` : ''} muted loop playsinline preload="none" width="${v.w}" height="${v.h}" data-video${aria}>`
    + `<source media="${DEITADO}" src="${asset(`/assets/video/${nome}-paisagem.mp4`)}" type="video/mp4">${fonte}</video>`;
}
export const posterUrl = (nome, paisagem = false) => asset(`/assets/video/${nome}${paisagem ? '-paisagem' : ''}-poster.webp`);
/** As ligações «preload» do poster da capa (com a versão deitada, uma para cada forma de ecrã). */
export function preloadPoster(nome, { paisagem = false } = {}) {
  if (!nome || !VIDEOS[nome]) return [];
  if (!(paisagem && VIDEOS[nome].paisagem)) return [`<link rel="preload" as="image" href="${posterUrl(nome)}" fetchpriority="high">`];
  return [
    `<link rel="preload" as="image" href="${posterUrl(nome, true)}" media="${DEITADO}" fetchpriority="high">`,
    `<link rel="preload" as="image" href="${posterUrl(nome)}" media="not all and ${DEITADO}" fetchpriority="high">`,
  ];
}

// ——— o logótipo (feito por _cliente/ferramentas/marca.py) ———
const MEDIDAS_LOGO = (() => {
  const m = {};
  for (const t of ['logo', 'logo-branco', 'logo-vertical', 'logo-vertical-branco', 'selo', 'selo-branco', 'simbolo', 'simbolo-branco', 'simbolo-icone']) {
    try {
      const s = readFileSync(new URL(`assets/marca/${t}.svg`, raiz), 'utf8');
      const w = s.match(/ width="([\d.]+)"/);
      const h = s.match(/ height="([\d.]+)"/);
      if (w && h) m[t] = [Number(w[1]), Number(h[1])];
    } catch { /* não existe */ }
  }
  return m;
})();
export function logotipo(tipo = 'logo', { classe = 'logotipo', alt = MARCA.nome } = {}) {
  const [w, h] = MEDIDAS_LOGO[tipo] || [0, 0];
  return `<img class="${classe}" src="${asset(`/assets/marca/${tipo}.svg`)}" width="${Math.round(w)}" height="${Math.round(h)}" alt="${esc(alt)}">`;
}

// ——— ícones (traço 1,6; caixa 24) ———
const t = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
const ICONES = {
  saco: `<path d="M5.5 8.5h13l-1 10.6a1.6 1.6 0 0 1-1.6 1.4H8.1a1.6 1.6 0 0 1-1.6-1.4z" ${t}/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" ${t}/>`,
  menu: `<path d="M4 8h16M4 16h16" ${t}/>`,
  percentagem: `<path d="M18.5 5.5l-13 13" ${t}/><circle cx="7.5" cy="7.5" r="2.3" ${t}/><circle cx="16.5" cy="16.5" r="2.3" ${t}/>`,
  fechar: `<path d="M6 6l12 12M18 6L6 18" ${t}/>`,
  seta: `<path d="M5 12h14M13 6l6 6-6 6" ${t}/>`,
  setaEsq: `<path d="M19 12H5M11 6l-6 6 6 6" ${t}/>`,
  direita: `<path d="M9 6l6 6-6 6" ${t}/>`,
  esquerda: `<path d="M15 6l-6 6 6 6" ${t}/>`,
  baixo: `<path d="M6 9l6 6 6-6" ${t}/>`,
  mais: `<path d="M12 5v14M5 12h14" ${t}/>`,
  menos: `<path d="M5 12h14" ${t}/>`,
  certo: `<path d="M5 12.5l4.5 4.5L19 7.5" ${t}/>`,
  lixo: `<path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7" ${t}/>`,
  email: `<rect x="3.5" y="5.5" width="17" height="13" rx="2.5" ${t}/><path d="M4.5 7l7.5 6 7.5-6" ${t}/>`,
  instagram: `<rect x="3.5" y="3.5" width="17" height="17" rx="5" ${t}/><circle cx="12" cy="12" r="4" ${t}/><circle cx="17.2" cy="6.8" r="1" fill="currentColor"/>`,
  facebook: `<path d="M14.5 8.5h2V5.2c-.4 0-1.5-.2-2.8-.2-2.8 0-4.2 1.7-4.2 4.5v2H7v3.4h2.5V21h3.4v-6.1h2.7l.4-3.4h-3.1V9.8c0-.8.4-1.3 1.6-1.3z" fill="currentColor"/>`,
  tiktok: `<path d="M14 4v10.3a3.3 3.3 0 1 1-3.3-3.3M14 4c.4 2.3 2.1 4 4.5 4.3" ${t}/>`,
  whatsapp: `<path d="M4.5 19.5l1.1-3.6A7.5 7.5 0 1 1 8.4 18.6z" ${t}/><path d="M9.3 8.6c.2-.4.5-.5.8-.5h.5c.2 0 .4.1.5.4l.6 1.4c.1.2 0 .5-.1.6l-.5.6c.6 1.1 1.4 1.9 2.5 2.5l.6-.5c.2-.1.4-.2.6-.1l1.4.6c.3.1.4.3.4.5v.5c0 .3-.1.6-.5.8-1.6.9-6.6-2.9-6.8-6.8z" fill="currentColor"/>`,
  carrinha: `<path d="M3 7.5h10.5v8.5H3zM13.5 10.5h4l3 3v2.5h-7z" ${t}/><circle cx="7" cy="17.5" r="1.7" ${t}/><circle cx="17" cy="17.5" r="1.7" ${t}/>`,
  mao: `<path d="M12 20.5s-7-4.3-7-9.6A4.1 4.1 0 0 1 12 8.2a4.1 4.1 0 0 1 7 2.7c0 5.3-7 9.6-7 9.6z" ${t}/>`,
  local: `<path d="M12 20.5s6-5.6 6-10.5a6 6 0 0 0-12 0c0 4.9 6 10.5 6 10.5z" ${t}/><circle cx="12" cy="10" r="2.2" ${t}/>`,
  folha: `<path d="M5 19c0-8 5-13 14-14-.5 9-5.5 14-14 14z" ${t}/><path d="M5 19l7-7" ${t}/>`,
  chama: `<path d="M12 3.5c.6 3 4.5 5.2 4.5 9.7a4.5 4.5 0 0 1-9 0c0-2.4 1.3-3.8 2.4-5 .3 1.6 1 2.5 2 2.9-.6-2.6-.5-5.2.1-7.6z" ${t}/>`,
  presente: `<rect x="4" y="9" width="16" height="11" rx="1.5" ${t}/><path d="M3 9h18M12 9v11M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9zm0 0c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9z" ${t}/>`,
  relogio: `<circle cx="12" cy="12" r="8" ${t}/><path d="M12 7.5V12l3 2" ${t}/>`,
  pincel: `<path d="M14.5 4.5l5 5-7.8 7.8-5-5z" ${t}/><path d="M6.7 12.3c-2 0-3.2 1.6-3.2 3.6 0 1.6-.6 2.6-1 3.1 3.4.6 7.2-.4 7.2-4z" ${t}/>`,
  estrela: `<path d="M12 3.5l1.7 5.1 5.3.4-4.1 3.3 1.3 5.2L12 14.6l-4.2 2.9 1.3-5.2L5 9l5.3-.4z" ${t}/>`,
  info: `<circle cx="12" cy="12" r="8" ${t}/><path d="M12 11v5M12 8h.01" ${t}/>`,
  cadeado: `<rect x="5.5" y="10.5" width="13" height="9" rx="2" ${t}/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" ${t}/>`,
  troca: `<path d="M4.5 9h13l-3-3M19.5 15h-13l3 3" ${t}/>`,
};
export const icone = (nome, classe = 'icone') => `<svg class="${classe}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${ICONES[nome]}</svg>`;
