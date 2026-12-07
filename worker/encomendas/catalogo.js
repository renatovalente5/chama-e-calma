/* O LOJA.JSON PUBLICADO (docs/ENCOMENDAS.md, §1; faz-se em src/partes.mjs, lojaJson): os produtos com o preço e as
 * escolhas que a ficha oferece, os nomes das cores e dos aromas, as entregas, os meios de pagamento, o código de
 * desconto, os escalões de quantidade, o prazo e quem vende.
 *
 * Lê-se de CATALOGO_URL (por omissão SITE_URL/loja.json) com a cache da Cloudflare a 60 s no máximo: um preço mudado
 * vale no Worker um minuto depois de o site se publicar, e um pico de pedidos não martela o site. Um .json não entra
 * na cache por omissão, daí o cacheEverything.
 *
 * Só se lê a versão 1. Outra versão (outra forma) pára as encomendas com um 503, e a /painel/saude diz porquê: antes
 * isso do que contas feitas sobre uma forma que o Worker não conhece. */

export const CACHE = Object.freeze({ cf: Object.freeze({ cacheTtl: 60, cacheEverything: true }) });
export const VERSAO_LOJA = 1;

export const siteUrl = (env) => String(env.SITE_URL || '').replace(/\/+$/, '');
export const urlDaLoja = (env) => String(env.CATALOGO_URL || `${siteUrl(env)}/loja.json`);

export const eObjecto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
/* Só as chaves do próprio objeto: loja.cores['constructor'] não é uma cor. */
export const temProprio = (o, k) => eObjecto(o) && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const precoValido = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/* O loja.json, conferido no que as contas precisam: a versão, a lista dos produtos, as entregas (cada uma com o id e
   um preço) e os meios de pagamento. Um produto estragado só se recusa quando alguém o encomenda (validar.js). Lança
   com a razão, que a /painel/saude mostra. */
export async function lerLoja(env) {
  const url = urlDaLoja(env);
  const r = await fetch(url, CACHE);
  if (!r.ok) throw new Error(`loja.json ${url}: HTTP ${r.status}`);
  let loja;
  try { loja = await r.json(); } catch { throw new Error(`loja.json ${url}: não é JSON`); }
  if (!eObjecto(loja)) throw new Error(`loja.json ${url}: sem a forma esperada`);
  if (loja.versao !== VERSAO_LOJA) throw new Error(`loja.json ${url}: versão ${JSON.stringify(loja.versao ?? null)}, e o Worker só conhece a ${VERSAO_LOJA}`);
  if (!Array.isArray(loja.produtos)) throw new Error(`loja.json ${url}: sem a lista dos produtos`);
  if (!Array.isArray(loja.entregas) || !loja.entregas.length || !loja.entregas.every((e) => eObjecto(e) && typeof e.id === 'string' && e.id && precoValido(e.preco))) {
    throw new Error(`loja.json ${url}: as entregas não têm a forma esperada`);
  }
  if (!Array.isArray(loja.pagamentos)) throw new Error(`loja.json ${url}: sem os meios de pagamento`);
  return loja;
}

export const produtoDe = (loja, id) => (typeof id === 'string' ? loja.produtos.find((p) => eObjecto(p) && p.id === id) || null : null);
export const entregaDe = (loja, id) => (typeof id === 'string' ? loja.entregas.find((e) => e.id === id) || null : null);

/* O nome de uma cor ou de um aroma (os mapas do loja.json); sem nome, fica o id. */
const nomeNoMapa = (mapa, id) => (temProprio(mapa, id) && typeof mapa[id] === 'string' && mapa[id].trim() ? mapa[id] : id);
export const nomeDaCor = (loja, id) => nomeNoMapa(loja.cores, id);
export const nomeDoAroma = (loja, id) => nomeNoMapa(loja.aromas, id);

/* O prazo do loja.json para estas unidades: o «curto» até `prazo.unidades`, o «longo» acima. */
export function prazoDe(loja, unidades) {
  const pz = eObjecto(loja.prazo) ? loja.prazo : null;
  if (!pz) return '';
  const limite = Number(pz.unidades);
  const texto = Number.isFinite(limite) && unidades > limite ? pz.longo : pz.curto;
  return typeof texto === 'string' ? texto.trim() : '';
}

/* Quem vende (para o «Vendido por … NIF …» dos emails, e o email da loja quando falta o STORE_EMAIL). */
export function empresaDe(loja) {
  const e = eObjecto(loja.empresa) ? loja.empresa : {};
  const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  return { nome: texto(e.nome, 160), nif: texto(e.nif, 20), email: texto(e.email, 160) };
}
