/* A ENCOMENDA: a forma (docs/ENCOMENDAS.md, §4), os ids, a chave, os estados e as vistas.
 *
 * A VERDADE DE CADA ENCOMENDA ESTÁ NO OBJETO DURÁVEL DELA (objecto.js): lê-se sempre a de agora, e cada escrita
 * confere a versão. O KV guarda uma cópia, com os metadados que fazem a lista do painel.
 *
 * Chaves do namespace ORDERS (só este Worker escreve; o painel lê pelas rotas /painel/…):
 *   order:<id>       a cópia da encomenda, com os metadados da lista, 400 dias (cada escrita renova)
 *   session:<cs_…>   → <id>   (a página da Stripe que a abriu)
 *   pi:<pi_…>        → <id>   (o pagamento; é por ele que um reembolso chega cá)
 *   evt:<evt_…>      → 1, 30 dias (um webhook repetido não repete emails)
 * As reservas do código da primeira encomenda não estão no KV: estão num objeto por email (codigo.js).
 */

import { cortar } from './validar.js';
import { pedirAoObjecto } from './objecto.js';
import { eObjecto, prazoDe, empresaDe } from './catalogo.js';

export const TTL_ENCOMENDA = 400 * 86400;
export const TTL_EVENTO = 30 * 86400;

/* Sem 0/O/1/I: os ids dizem-se por mensagem e escrevem-se à mão. */
export const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const RE_ID = /^CC-\d{8}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;
export const RE_CHAVE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{20}$/;

/* 256 = 8 × 32: o resto por 32 não favorece nenhuma letra. */
export function aleatorio(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
}
/* CC-AAAAMMDD-XXXXXX: a data (de Lisboa) à frente faz os ids ordenarem por dia. */
export const novoId = (hoje) => `CC-${String(hoje).replace(/-/g, '')}-${aleatorio(6)}`;
export const novaChave = () => aleatorio(20);

/* Comparação em tempo constante: a chave de uma encomenda (e o segredo do painel) não se adivinha letra a letra pelo
   tempo de resposta. */
export function iguais(a, b) {
  const x = String(a ?? ''), y = String(b ?? '');
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

export const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';
export const agoraISO = () => new Date().toISOString();

/* ---------------------------------------------------------------- estados */

export const ESTADOS = Object.freeze(['pendente', 'paga', 'pronta', 'enviada', 'entregue', 'anulada', 'reembolsada', 'falhou', 'expirou']);

/* As transições que o painel pode pedir (§4). As da Stripe são do webhook (stripe.js, aplicarEvento). Os finais
   (entregue, anulada, reembolsada) não mudam mais. */
export const TRANSICOES_PAINEL = Object.freeze({
  pendente: ['paga', 'anulada'],
  paga: ['pronta', 'enviada', 'entregue', 'anulada'],
  pronta: ['entregue', 'anulada'],
  enviada: ['anulada'],
  falhou: ['paga', 'anulada'],
  expirou: ['paga', 'anulada'],
  entregue: [],
  anulada: [],
  reembolsada: [],
});

/* «pronta» e «entregue» são da entrega em mão e da recolha; «enviada» é dos CTT (o continente e as ilhas). */
export const ENTREGAS_SEM_CTT = Object.freeze(['mao', 'recolha']);
export const ENTREGAS_POR_CTT = Object.freeze(['ctt', 'ctt-ilhas']);
const SO_SEM_CTT = ['pronta', 'entregue'];
const SO_CTT = ['enviada'];
const semCtt = (enc) => ENTREGAS_SEM_CTT.includes(enc.entrega);
const porCtt = (enc) => ENTREGAS_POR_CTT.includes(enc.entrega);

/* A razão de uma transição do painel não se poder fazer, ou null quando pode. As frases são para a loja, no painel. */
export function razaoParaNao(enc, novo) {
  if (!ESTADOS.includes(novo)) return 'Esse estado não existe.';
  if (SO_SEM_CTT.includes(novo) && !semCtt(enc)) {
    return novo === 'pronta'
      ? 'Só uma encomenda com entrega em mão ou recolha fica «pronta»; uma que segue pelos CTT marca-se «enviada».'
      : 'Só uma encomenda com entrega em mão ou recolha se marca «entregue».';
  }
  if (SO_CTT.includes(novo) && !porCtt(enc)) return 'Só uma encomenda que segue pelos CTT se marca «enviada»: marca-a «pronta» e, depois, «entregue».';
  if (enc.estado === novo) return `A encomenda já está «${novo}».`;
  // Só as transições que fazem sentido para ESTA entrega: a mensagem lista-as.
  const permitidas = (TRANSICOES_PAINEL[enc.estado] || []).filter((e) => (SO_SEM_CTT.includes(e) ? semCtt(enc) : SO_CTT.includes(e) ? porCtt(enc) : true));
  if (!permitidas.includes(novo)) {
    return permitidas.length
      ? `De «${enc.estado}» só se passa a ${permitidas.map((e) => `«${e}»`).join(', ')}.`
      : `Uma encomenda «${enc.estado}» não muda mais de estado.`;
  }
  return null;
}

/* Muda o estado e acrescenta a linha ao histórico (`por`: site, stripe, cliente, ou o email de quem marcou no painel;
   `nota` opcional). */
export function mudarEstado(enc, estado, { por, nota = '', em = agoraISO() } = {}) {
  enc.estado = estado;
  const linha = { em, estado, por: por || 'painel' };
  if (nota) linha.nota = nota;
  enc.historico = [...(enc.historico || []), linha];
  enc.actualizada_em = em;
  return enc;
}

/* Uma linha no histórico sem mudar o estado (um reembolso parcial, um pagamento que chega a uma encomenda já
   anulada): é informação, não um estado. */
export function anotarHistorico(enc, { por, nota, em = agoraISO() }) {
  enc.historico = [...(enc.historico || []), { em, estado: enc.estado, por, nota }];
  return enc;
}

/* Foi paga alguma vez (passou por «paga»)? Um pagamento que chega a uma encomenda já anulada não conta: não a põe
   paga (§4), e o dinheiro volta. */
export const foiPaga = (enc) => Boolean(enc) && (Array.isArray(enc.historico) ? enc.historico : []).some((h) => h && h.estado === 'paga');
export const usaCodigo = (enc) => Boolean(enc && eObjecto(enc.desconto) && enc.desconto.tipo === 'codigo');

/* ---------------------------------------------------------------- o desconto */

/* O desconto da encomenda (§4), das contas (contas.mjs): o do código ou o de quantidade; null sem desconto. */
export function descontoDe(c, loja) {
  if (!c.tipo || !c.desconto) return null;
  return c.tipo === 'codigo'
    ? { tipo: 'codigo', codigo: loja.desconto.codigo.trim(), percentagem: c.pct, cents: c.desconto }
    : { tipo: 'quantidade', percentagem: c.pct, cents: c.desconto };
}
/* «Código PRIMEIRA5 (5%)» ou «Desconto de quantidade (10%)»: o rótulo do contas.mjs. */
export const rotuloDoDesconto = (d) => (!d ? '' : `${d.tipo === 'codigo' ? `Código ${d.codigo}` : 'Desconto de quantidade'} (${d.percentagem}%)`);

/* ---------------------------------------------------------------- a encomenda */

/* A encomenda nova, com a forma do §4. `pedido` vem de validar.js (validarPedido). Leva também o que os emails
   precisam depois e que o loja.json pode mudar entretanto: o nome da entrega, o prazo e quem vende. */
export function criarEncomenda({ id, chave, pedido, loja, termosPagina, em = agoraISO() }) {
  const { linhas, entrega, pagamento, cliente, contas: c } = pedido;
  return {
    v: 1,
    encomenda: id,
    chave,
    estado: 'pendente',
    entrega: entrega.id,
    entrega_nome: typeof entrega.nome === 'string' && entrega.nome.trim() ? entrega.nome.trim() : entrega.id,
    pagamento,
    linhas: linhas.map((l) => ({
      produto: l.produto,
      nome: l.nome,
      qtd: l.qtd,
      cor: l.cor,
      aroma: l.aroma,
      texto: l.texto,
      obs: l.obs,
      escolhas: l.escolhas,
      personalizado: l.personalizado,
      unidade_cents: l.unidade_cents,
      total_cents: l.unidade_cents * l.qtd,
    })),
    subtotal_cents: c.subtotal,
    desconto: descontoDe(c, loja),
    portes_cents: c.portes,
    total_cents: c.total,
    unidades: c.unidades,
    prazo: prazoDe(loja, c.unidades),
    empresa: empresaDe(loja),
    cliente,
    termos: { pagina: termosPagina, aceites_em: em },
    historico: [{ em, estado: 'pendente', por: 'site' }],
    notas_painel: [],
    avisos: {},
    criada_em: em,
    actualizada_em: em,
  };
}

/* ---------------------------------------------------------------- guardar (o objeto e o KV) */

export const chaveKV = (id) => `order:${id}`;

/* A encomenda como está AGORA: a do objeto dela (objecto.js); sem ele, a cópia do KV. Traz `versao`, que a escrita
   seguinte devolve. */
export async function lerEncomenda(env, id) {
  const { enc } = await pedirAoObjecto(env, 'ENCOMENDA', id, { op: 'ler' });
  if (enc) return enc;
  const bruto = await env.ORDERS.get(chaveKV(id));
  return bruto ? JSON.parse(bruto) : null;
}

/* Os metadados da chave: o que a lista do painel precisa SEM ler cada encomenda. A Cloudflare aceita 1 024 BYTES de
   metadados — bytes de UTF-8, e não o .length (um «ã» são 2 bytes, um emoji 4): mede-se com o TextEncoder, corta-se o
   que for preciso e diz-se quantas linhas ficaram de fora. Cada linha é [nome, qtd, produto]: é do produto (o slug) a
   fotografia que a lista mostra. As de antes de 25 dez 2026 são só [nome, qtd]. */
export const MAX_METADADOS = 1000;
const bytesDe = (o) => new TextEncoder().encode(JSON.stringify(o)).length;
export function metadadosDe(enc) {
  const c = enc.cliente || {};
  const base = {
    estado: enc.estado,
    entrega: enc.entrega,
    pagamento: enc.pagamento,
    total_cents: enc.total_cents,
    criada_em: enc.criada_em,
    actualizada_em: enc.actualizada_em,
    nome: cortar(c.nome || '', 60),
    telefone: cortar(c.telefone || '', 20),
    email: cortar(c.email || '', 80),
  };
  const todas = (enc.linhas || []).map((l) => [cortar(l.nome || '', 50), l.qtd, ...(l.produto ? [cortar(l.produto, 80)] : [])]);
  let m = { ...base, linhas: todas };
  for (let n = todas.length - 1; n >= 0 && bytesDe(m) > MAX_METADADOS; n--) {
    m = { ...base, linhas: todas.slice(0, n), mais: todas.length - n };
  }
  return m;
}

/* Outra escrita passou entre a leitura e esta escrita: volta-se a ler e a fazer (alterarEncomenda). */
export class Conflito extends Error {
  constructor(id) { super(`a encomenda ${id} mudou entretanto`); this.name = 'Conflito'; }
}

/* Grava a encomenda SE ninguém a mudou desde que se leu (a `versao` que trouxe; uma nova vai com 0). O objeto copia-a
   para o KV. Lança Conflito quando outra escrita passou primeiro. */
export async function gravarEncomenda(env, enc, { em = agoraISO() } = {}) {
  enc.actualizada_em = em;
  const r = await pedirAoObjecto(env, 'ENCOMENDA', enc.encomenda, { op: 'gravar', enc, versao: Number(enc.versao) || 0 });
  if (r.conflito) throw new Conflito(enc.encomenda);
  enc.versao = r.enc.versao;
  return enc;
}

/* LER, MUDAR E GRAVAR SEM PERDER A ESCRITA DE OUTRO: `fn(enc)` muda a encomenda (a de agora) e devolve o que quiser;
   com `{ parar: true }` não se grava nada. Se outra escrita passou entretanto, lê-se outra vez e repete-se o `fn` (até
   6 vezes). → { enc, ...o que o fn devolveu }; { enc: null } se a encomenda não existe. O `fn` pode repetir-se: não
   deve mandar emails nem mudar nada fora dela. */
export async function alterarEncomenda(env, id, fn, { em } = {}) {
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const enc = await lerEncomenda(env, id);
    if (!enc) return { enc: null };
    const r = (await fn(enc)) || {};
    if (r.parar) return { ...r, enc };
    try {
      await gravarEncomenda(env, enc, { em: em || agoraISO() });
      return { ...r, enc };
    } catch (e) {
      if (!(e instanceof Conflito)) throw e;
    }
  }
  throw new Error(`a encomenda ${id} não se gravou: escritas ao mesmo tempo de mais`);
}

/* Um id que ainda não existe (uma colisão em 32^6 por dia é improvável, mas uma leitura custa pouco; a escrita nova
   também confere: versão 0). */
export async function idLivre(env, hoje) {
  for (let i = 0; i < 5; i++) {
    const id = novoId(hoje);
    if (!(await lerEncomenda(env, id))) return id;
  }
  throw new Error('não se arranjou um id livre');
}

/* ---------------------------------------------------------------- vistas */

/* O que o site lê (§3): só o que a pessoa já sabe. Sem email, telefone, morada, NIF, observações nem a chave; do
   nome, só o primeiro. */
export function vistaPublica(enc) {
  const d = eObjecto(enc.desconto) ? enc.desconto : null;
  const mb = enc.estado === 'pendente' && enc.stripe && enc.stripe.multibanco ? enc.stripe.multibanco : null;
  return {
    encomenda: enc.encomenda,
    estado: enc.estado,
    entrega: enc.entrega,
    pagamento: enc.pagamento,
    linhas: (enc.linhas || []).map((l) => ({ nome: l.nome, qtd: l.qtd, total_cents: l.total_cents, escolhas: l.escolhas || [] })),
    subtotal_cents: enc.subtotal_cents,
    desconto: d ? { rotulo: rotuloDoDesconto(d), cents: d.cents } : null,
    portes_cents: enc.portes_cents,
    total_cents: enc.total_cents,
    cliente: { nome: primeiroNome((enc.cliente || {}).nome) },
    ...(mb ? { multibanco: { entidade: mb.entidade, referencia: mb.referencia, validade: mb.validade ?? null } } : {}),
  };
}

/* O resumo da lista do painel (§5), feito dos metadados da chave. */
export function resumoDeMetadados(nome, m) {
  const id = nome.replace(/^order:/, '');
  if (!m) return { encomenda: id };
  return {
    encomenda: id,
    estado: m.estado,
    entrega: m.entrega,
    pagamento: m.pagamento,
    total_cents: m.total_cents,
    cliente: { nome: m.nome || '', telefone: m.telefone || '' },
    criada_em: m.criada_em,
    actualizada_em: m.actualizada_em,
    linhas: (m.linhas || []).map(([n, qtd, produto]) => ({ nome: n, qtd, ...(produto ? { produto } : {}) })),
    linhas_a_mais: Number.isInteger(m.mais) ? m.mais : 0,
  };
}
