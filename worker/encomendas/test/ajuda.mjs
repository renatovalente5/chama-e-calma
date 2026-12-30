/* As peças comuns dos testes (as da Franja Kids, adaptadas): o loja.json, um KV de faz-de-conta, os objetos duráveis
   de faz-de-conta, o binding EMAIL de faz-de-conta, uma Stripe de faz-de-conta, a rede (só o loja.json e a Stripe
   respondem; tudo o resto é proibido), um pedido ao Worker e um webhook assinado.

   O LOJA.JSON: o _site/loja.json do build, se existir e for a versão 1; senão a cópia congelada test/loja.json (a do
   CI, onde não há _site/). O publicado é o da Joyce e muda no painel (preços, produtos), por isso os cenários NÃO
   afirmam nada sobre ele: correm sobre lojaDeEnsaio(), que lhe põe por cima os produtos congelados (cópias dos
   verdadeiros a 7 dez 2026), as entregas, os escalões, o código, o prazo e uma empresa de ensaio. Do publicado só se usa
   a forma, e um teste prova que cada vela que o site vende hoje se encomenda no Worker (loja.test.mjs). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Encomenda, Contador, Codigos } from '../objecto.js';
import { assinar } from '../stripe.js';
import { contas } from '../../../src/lib/contas.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const clone = (o) => JSON.parse(JSON.stringify(o));

/* LOJA_PUBLICADA=<ficheiro> troca o do build (com um que não existe, corre-se como no CI, só com a cópia congelada). */
export const FICHEIRO_PUBLICADO = process.env.LOJA_PUBLICADA ? path.resolve(process.env.LOJA_PUBLICADA) : path.resolve(AQUI, '../../../_site/loja.json');
export const FICHEIRO_CONGELADO = path.join(AQUI, 'loja.json');

/* O loja.json do build, se o há e é da versão que o Worker conhece; senão null. */
export function lojaPublicada() {
  if (!fs.existsSync(FICHEIRO_PUBLICADO)) return null;
  const l = JSON.parse(fs.readFileSync(FICHEIRO_PUBLICADO, 'utf8'));
  return l && l.versao === 1 ? l : null;
}
export const lojaCongelada = () => JSON.parse(fs.readFileSync(FICHEIRO_CONGELADO, 'utf8'));
export const lojaBase = () => lojaPublicada() || lojaCongelada();

/* A empresa de ensaio: nunca a verdadeira (os emails dos testes não levam os dados da loja). */
export const EMPRESA_DE_ENSAIO = Object.freeze({ nome: 'Velas de Ensaio, Unipessoal Lda.', nif: '500000000', email: 'loja@exemplo.pt' });

/* O loja.json de um cenário: o base com os produtos e os mapas congelados por cima, e o resto fixo. `sobre` muda
   chaves inteiras (quantidade, desconto, entregas, pagamentos, versao…). */
export function lojaDeEnsaio(sobre = {}) {
  const base = clone(lojaBase());
  const congelada = lojaCongelada();
  const ids = new Set(congelada.produtos.map((p) => p.id));
  const loja = {
    ...base,
    produtos: [...base.produtos.filter((p) => !ids.has(p.id)), ...clone(congelada.produtos)],
    aromas: { ...base.aromas, ...congelada.aromas },
    cores: { ...base.cores, ...congelada.cores },
    entregas: [
      { id: 'ctt', nome: 'Envio por CTT', preco: 5.9, frase: 'Para Portugal continental', morada: true },
      { id: 'ctt-ilhas', nome: 'Envio por CTT para as ilhas', preco: 8.9, frase: 'Para a Madeira e os Açores', morada: true },
      { id: 'mao', nome: 'Entrega em mão', preco: 3.5, frase: 'Linha de Sintra, Amadora e Benfica', morada: true },
      { id: 'recolha', nome: 'Recolha em Agualva-Cacém', preco: 0, frase: 'Na estação de comboios, a combinar', morada: false },
    ],
    pagamentos: ['mbway', 'multibanco', 'cartao'],
    desconto: { codigo: 'PRIMEIRA5', percentagem: 5, frase: '5% na primeira encomenda' },
    quantidade: [{ min: 31, percentagem: 5, texto: 'Acima de 30 unidades' }, { min: 51, percentagem: 10, texto: 'Acima de 50 unidades' }, { min: 100, percentagem: 15, texto: 'A partir de 100 unidades' }],
    prazo: { unidades: 10, curto: 'Envio ou entrega em até 72 horas.', longo: 'Mais de 10 unidades: entrega prevista em 10 dias.' },
    empresa: { ...EMPRESA_DE_ENSAIO },
  };
  return { ...loja, ...clone(sobre) };
}

/* ---------------------------------------------------------------- o KV */

/* Um KV com a API que o Worker usa (get, put com metadata, delete, list com prefixo e cursor). Como o da Cloudflare,
   recusa metadados acima de 1 024 bytes. */
export function kvFalso() {
  const m = new Map();
  return {
    dados: m,
    escritas: 0,
    async get(k) { const e = m.get(k); return e ? e.valor : null; },
    async put(k, v, o = {}) {
      if (o.metadata && new TextEncoder().encode(JSON.stringify(o.metadata)).length > 1024) throw new Error('KV PUT failed: 413 Metadata length exceeds limit');
      this.escritas += 1;
      m.set(k, { valor: v, metadata: o.metadata || null });
    },
    async delete(k) { m.delete(k); },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      const chaves = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const inicio = cursor ? Number(cursor) : 0;
      const fatia = chaves.slice(inicio, inicio + limit);
      const fim = inicio + fatia.length >= chaves.length;
      return { keys: fatia.map((name) => ({ name, metadata: m.get(name).metadata })), list_complete: fim, cursor: fim ? undefined : String(inicio + limit) };
    },
  };
}

/* ---------------------------------------------------------------- os objetos duráveis
   Uma instância por nome, com um storage em memória e o blockConcurrencyWhile como uma fila (como na Cloudflare: o que
   corre lá dentro não se mistura). A jurisdição devolve o mesmo espaço (aqui não há sítios). `instancias` deixa os
   testes ver dentro; `antes(nome, corpo)` corre antes de cada pedido (para simular outra escrita, ou uma falha). */
function ctxFalso() {
  const m = new Map();
  let fila = Promise.resolve();
  return {
    dados: m,
    storage: {
      async get(k) { return m.has(k) ? structuredClone(m.get(k)) : undefined; },
      async put(k, v) { m.set(k, structuredClone(v)); },
      async delete(k) { return m.delete(k); },
      async deleteAll() { m.clear(); },
      async setAlarm() { /* o prazo não corre nos testes */ },
    },
    blockConcurrencyWhile(fn) { const p = fila.then(fn); fila = p.catch(() => {}); return p; },
  };
}
export function objectosFalsos(Classe, env) {
  const instancias = new Map();
  const ns = {
    instancias,
    antes: null,
    jurisdiction(j) { if (j !== 'eu') throw new Error(`jurisdição inesperada: ${j}`); return ns; },
    idFromName(n) { return String(n); },
    get(id) {
      if (!instancias.has(id)) instancias.set(id, new Classe(ctxFalso(), env));
      const o = instancias.get(id);
      return {
        fetch: async (url, init) => {
          if (ns.antes) await ns.antes(id, JSON.parse(init.body));
          return o.fetch(new Request(url, init));
        },
      };
    },
  };
  return ns;
}

/* ---------------------------------------------------------------- o email (o binding EMAIL da Cloudflare) */

export function emailFalso() {
  const e = {
    enviados: [],
    tentativas: 0,
    falhar: null,   // (mensagem) => true para recusar esse email
    async send(msg) {
      e.tentativas += 1;
      if (e.falhar && e.falhar(msg)) { const erro = new Error('a Cloudflare recusou'); erro.code = 'E_DELIVERY_FAILED'; throw erro; }
      e.enviados.push(structuredClone(msg));
      return { messageId: `msg_${e.enviados.length}` };
    },
  };
  return e;
}

/* ---------------------------------------------------------------- o env */

export const SITE = 'https://chamaecalma.pt';
export const LOJA_URL = `${SITE}/loja.json`;
export const ORIGEM = SITE;
export const SEGREDO = 'segredo-do-painel-de-teste';
export const SEGREDO_WEBHOOK = 'whsec_teste_1234567890';
export const LOJA_EMAIL = 'caixa-da-loja@exemplo.pt';
export const REMETENTE = 'encomendas@chamaecalma.pt';

export function envFalso(extra = {}) {
  const env = {
    ORDERS: kvFalso(),
    TRAVAO_CHECKOUT: { limit: async () => ({ success: true }) },
    EMAIL: emailFalso(),
    SITE_URL: SITE,
    ALLOWED_ORIGINS: SITE,
    LOGO_URL: `${SITE}/assets/marca/logo-email.png`,
    STORE_EMAIL: LOJA_EMAIL,
    FROM_EMAIL: REMETENTE,
    STRIPE_API_VERSION: '2026-07-29.dahlia',
    STRIPE_SECRET_KEY: 'sk_test_x',
    STRIPE_WEBHOOK_SECRET: SEGREDO_WEBHOOK,
    PAINEL_SEGREDO: SEGREDO,
    ...extra,
  };
  if (!('ENCOMENDA' in extra)) env.ENCOMENDA = objectosFalsos(Encomenda, env);
  if (!('CONTADOR' in extra)) env.CONTADOR = objectosFalsos(Contador, env);
  if (!('CODIGOS' in extra)) env.CODIGOS = objectosFalsos(Codigos, env);
  return env;
}

/* ---------------------------------------------------------------- a Stripe de faz-de-conta
   Guarda as sessões (cada uma com um id seu), os cupões, os PaymentIntents, os reembolsos e os cancelamentos.
   `falhas.<o quê>` = uma função () => Response para fazer essa chamada falhar (sessao, cupao, expirar, ler, cancelar,
   reembolso). `estadoReembolso` é o `status` com que o reembolso volta (por omissão, 'succeeded'), e `razaoReembolso` o
   `failure_reason` de um que volta falhado.
   A IDEMPOTENCY-KEY do /refunds é como a verdadeira: a primeira resposta de cada chave fica guardada, também um erro, e
   a mesma chave repete-a (um dia, na Stripe). Um pagamento já todo devolvido não se devolve outra vez. */
const erroStripe = (mensagem, status = 400, code) => Response.json({ error: { message: mensagem, code } }, { status });

export function stripeFalsa() {
  const st = {
    n: 0,
    sessoes: new Map(),
    pis: new Map(),
    cupoes: [],
    reembolsos: [],
    canceladas: [],
    pedidos: [],
    falhas: {},
    respostas: new Map(),
    estadoReembolso: 'succeeded',
    razaoReembolso: null,
    /* Devolve tudo (o /refunds e o Dashboard da Stripe). → o reembolso, ou null se já estava devolvido. */
    devolver(pi, { params = null, idem = null } = {}) {
      if (st.reembolsos.some((r) => r.payment_intent === pi && r.status !== 'failed' && r.status !== 'canceled')) return null;
      const r = { id: `re_${++st.n}`, object: 'refund', status: st.estadoReembolso, failure_reason: st.razaoReembolso, payment_intent: pi, params, idem };
      st.reembolsos.push(r);
      return r;
    },
    /* A pessoa pagou (ou completou com o Multibanco, sem pagar): a sessão fica completa. */
    completar(id, { paga = true, pi = `pi_${id.slice(-6)}` } = {}) {
      const s = st.sessoes.get(id);
      s.status = 'complete';
      s.payment_status = paga ? 'paid' : 'unpaid';
      s.payment_intent = pi;
      return s;
    },
  };
  st.responder = async (url, init = {}) => {
    const u = new URL(url);
    const caminho = u.pathname.replace(/^\/v1/, '');
    const metodo = init.method || 'GET';
    const params = new URLSearchParams(init.body ? String(init.body) : '');
    const idem = (init.headers && init.headers['Idempotency-Key']) || null;
    st.pedidos.push({ metodo, caminho, params, idem, url });
    const falha = (k) => (st.falhas[k] ? st.falhas[k]() : null);
    let m;
    if (metodo === 'POST' && caminho === '/coupons') {
      const f = falha('cupao'); if (f) return f;
      const c = { id: `cupao_${++st.n}`, params, idem };
      st.cupoes.push(c);
      return Response.json({ id: c.id, amount_off: Number(params.get('amount_off')) });
    }
    if (metodo === 'POST' && caminho === '/checkout/sessions') {
      const f = falha('sessao'); if (f) return f;
      const id = `cs_test_${String(++st.n).padStart(12, '0')}`;
      const s = { id, object: 'checkout.session', url: `https://checkout.stripe.com/c/pay/${id}`, status: 'open', payment_status: 'unpaid', payment_intent: null, params, idem };
      st.sessoes.set(id, s);
      return Response.json({ id, url: s.url, status: s.status, payment_status: s.payment_status });
    }
    if ((m = /^\/checkout\/sessions\/([^/]+)\/expire$/.exec(caminho)) && metodo === 'POST') {
      const f = falha('expirar'); if (f) return f;
      const s = st.sessoes.get(decodeURIComponent(m[1]));
      if (!s) return erroStripe('No such checkout.session', 404);
      if (s.status !== 'open') return erroStripe('Only Checkout Sessions with a status of open can be expired.');
      s.status = 'expired';
      return Response.json({ id: s.id, status: s.status });
    }
    if ((m = /^\/checkout\/sessions\/([^/]+)$/.exec(caminho)) && metodo === 'GET') {
      const f = falha('ler'); if (f) return f;
      const s = st.sessoes.get(decodeURIComponent(m[1]));
      if (!s) return erroStripe('No such checkout.session', 404);
      const expandir = u.searchParams.getAll('expand[]').includes('payment_intent');
      const pi = s.payment_intent && expandir ? (st.pis.get(s.payment_intent) || { id: s.payment_intent }) : s.payment_intent;
      return Response.json({ id: s.id, object: 'checkout.session', status: s.status, payment_status: s.payment_status, payment_intent: pi });
    }
    if ((m = /^\/payment_intents\/([^/]+)\/cancel$/.exec(caminho)) && metodo === 'POST') {
      const f = falha('cancelar'); if (f) return f;
      st.canceladas.push(decodeURIComponent(m[1]));
      return Response.json({ id: m[1], status: 'canceled' });
    }
    if ((m = /^\/payment_intents\/([^/]+)$/.exec(caminho)) && metodo === 'GET') {
      const pi = st.pis.get(decodeURIComponent(m[1]));
      return pi ? Response.json(pi) : erroStripe('No such payment_intent', 404);
    }
    if (metodo === 'POST' && caminho === '/refunds') {
      const antes = idem && st.respostas.get(idem);
      if (antes) {
        return antes.corpo === String(params) ? Response.json(antes.dados, { status: antes.status })
          : erroStripe('Keys for idempotent requests can only be used with the same parameters they were first used with.');
      }
      const r = falha('reembolso') || (() => {
        const feito = st.devolver(params.get('payment_intent'), { params, idem });
        if (!feito) return erroStripe('Charge has already been refunded.', 400, 'charge_already_refunded');
        return Response.json({ id: feito.id, object: feito.object, status: feito.status, failure_reason: feito.failure_reason });
      })();
      if (idem) st.respostas.set(idem, { corpo: String(params), status: r.status, dados: await r.clone().json() });
      return r;
    }
    return erroStripe(`a Stripe de faz-de-conta não conhece ${metodo} ${caminho}`, 404);
  };
  return st;
}

/* ---------------------------------------------------------------- a rede
   `loja`: o objeto (ou uma função que o devolve, para o mudar a meio; null dá 404). Só o loja.json e a Stripe
   respondem; tudo o resto é proibido. */
export function redeFalsa({ loja = lojaDeEnsaio(), stripe = stripeFalsa() } = {}) {
  const chamadas = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    chamadas.push({ url, init });
    if (url === LOJA_URL) {
      const l = typeof loja === 'function' ? loja() : loja;
      if (l === null || l === undefined) return new Response('não há', { status: 404 });
      return typeof l === 'string' ? new Response(l) : Response.json(l);
    }
    if (url.startsWith('https://api.stripe.com/')) return stripe.responder(url, init);
    throw new Error(`rede proibida nos testes: ${url}`);
  };
  return { chamadas, stripe, repor() { globalThis.fetch = original; } };
}

/* ---------------------------------------------------------------- os pedidos */

/* Cada pedido vem de um IP diferente, salvo quando o teste diz o seu: o travão de memória do Worker é por IP e vive no
   módulo, e os testes do mesmo ficheiro partilham-no. */
let ipSeguinte = 1;
export async function pedir(worker, env, metodo, caminho, { corpo, cabecalhos = {} } = {}) {
  const init = { method: metodo, headers: { 'CF-Connecting-IP': `10.0.${Math.floor(ipSeguinte / 256) % 256}.${ipSeguinte++ % 256}`, ...cabecalhos } };
  if (corpo !== undefined) { init.body = typeof corpo === 'string' ? corpo : JSON.stringify(corpo); init.headers['content-type'] = 'application/json'; }
  const r = await worker.fetch(new Request(`https://chama-e-calma-encomendas.test${caminho}`, init), env);
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* texto simples */ }
  return { status: r.status, json, texto, headers: r.headers };
}

export const bearer = (segredo = SEGREDO) => ({ Authorization: `Bearer ${segredo}` });

/* Um webhook assinado como a Stripe o manda. */
export async function webhook(worker, env, evento, { segredo = SEGREDO_WEBHOOK } = {}) {
  const corpo = JSON.stringify({ created: Math.floor(Date.now() / 1000), ...evento });
  const t = Math.floor(Date.now() / 1000);
  const r = await worker.fetch(new Request('https://chama-e-calma-encomendas.test/stripe/webhook', {
    method: 'POST', body: corpo, headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${await assinar(corpo, t, segredo)}` },
  }), env);
  return { status: r.status, texto: await r.text() };
}

/* ---------------------------------------------------------------- os pedidos do site */

export const clienteValido = (sobre = {}) => ({
  nome: 'Ana Maria Sousa', email: 'ana.sousa@exemplo.pt', telefone: '912 345 678', nif: '123456789',
  morada: 'Rua das Flores, 10, 2.º Esq.', codigoPostal: '2735-000', localidade: 'Agualva-Cacém', ...sobre,
});

/* A linha do contrato (§2): «Anos de Casado», bege, alecrim, com «Ana & Rui» e uma observação. */
export const linhaValida = (sobre = {}) => ({ produto: 'anos-de-casado', cor: 'bege', aroma: 'alecrim', texto: 'Ana & Rui', obs: '25 anos', qtd: 1, ...sobre });

/* O total que o site mostraria: as mesmas contas (contas.mjs), com os preços do loja.json do cenário. */
export function totalDe(pedido, loja = lojaDeEnsaio()) {
  const linhas = pedido.linhas.map((l) => ({ preco: loja.produtos.find((p) => p.id === l.produto).preco, qtd: l.qtd }));
  const entrega = loja.entregas.find((e) => e.id === pedido.entrega);
  const codigo = Boolean(pedido.codigo) && String(pedido.codigo).toLowerCase() === String(loja.desconto && loja.desconto.codigo).toLowerCase();
  return contas({ linhas, loja, entrega, codigo }).total;
}

/* O pedido-padrão: a linha do contrato, por CTT, MB WAY, sem código (34,99 € + 5,90 € = 40,89 €). `sobre` muda chaves
   inteiras; o total refaz-se, salvo se vier em `sobre`. */
export function pedidoValido(sobre = {}, loja = lojaDeEnsaio()) {
  const p = { linhas: [linhaValida()], entrega: 'ctt', pagamento: 'mbway', codigo: '', cliente: clienteValido(), ...sobre };
  if (!('total_cents' in sobre)) p.total_cents = totalDe(p, loja);
  return p;
}
/* Com o código da primeira encomenda: 34,99 € − 1,75 € + 5,90 € = 39,14 €. */
export const pedidoComCodigo = (sobre = {}, loja) => pedidoValido({ codigo: 'PRIMEIRA5', ...sobre }, loja);

/* Uma encomenda aberta pelo /checkout: → { encomenda, chave, url, total_cents, sessao }. */
export async function registar(worker, env, pedido = pedidoValido()) {
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedido });
  if (r.status !== 200) throw new Error(`o checkout falhou nos testes: ${r.status} ${r.texto}`);
  const sessao = r.json.url.split('/').pop();
  return { ...r.json, sessao };
}

/* A encomenda como está no objeto dela (a verdade). */
export async function lerDoObjecto(env, id) {
  const r = await env.ENCOMENDA.get(id).fetch('https://objecto.interno/', { method: 'POST', body: JSON.stringify({ op: 'ler' }) });
  return (await r.json()).enc;
}

/* ---------------------------------------------------------------- os eventos da Stripe */

let evento = 0;
const agora = () => Math.floor(Date.now() / 1000);
/* Um evento de uma sessão (completed, async_payment_succeeded, async_payment_failed, expired). */
export const eventoDaSessao = (tipo, encomenda, sessao, { paga = false, pi = 'pi_1', metodo = 'mb_way', id, extra = {} } = {}) => ({
  id: id || `evt_${tipo}_${++evento}`,
  type: `checkout.session.${tipo}`,
  created: agora(),
  data: { object: { id: sessao, object: 'checkout.session', payment_status: paga ? 'paid' : 'unpaid', payment_intent: pi, payment_method_types: [metodo], client_reference_id: encomenda, metadata: { encomenda }, ...extra } },
});
export const MB = Object.freeze({ entity: '12345', reference: '123 456 789', expires_at: 1800600000, hosted_voucher_url: 'https://payments.stripe.com/multibanco/voucher/x' });
/* A referência Multibanco (payment_intent.requires_action). */
export const eventoMultibanco = (encomenda, { pi = 'pi_1', id } = {}) => ({
  id: id || `evt_mb_${++evento}`,
  type: 'payment_intent.requires_action',
  created: agora(),
  data: { object: { id: pi, object: 'payment_intent', status: 'requires_action', metadata: { encomenda }, next_action: { type: 'multibanco_display_details', multibanco_display_details: MB } } },
});
/* Um reembolso (charge.refunded): `devolvido` de `total` cêntimos. */
export const eventoReembolso = (encomenda, { pi = 'pi_1', devolvido, total, id, metadata = { encomenda } } = {}) => ({
  id: id || `evt_reembolso_${++evento}`,
  type: 'charge.refunded',
  created: agora(),
  data: { object: { id: `ch_${pi}`, object: 'charge', payment_intent: pi, amount: total, amount_refunded: devolvido, metadata } },
});
/* Um reembolso que falhou depois de a Stripe o dar como feito (refund.failed), às vezes dias depois. Um que se fez no
   Dashboard não traz a nossa metadata. */
export const eventoReembolsoFalhado = (encomenda, { pi = 'pi_1', re = 're_1', valor = 4089, razao = 'expired_or_canceled_card', id, metadata = { encomenda } } = {}) => ({
  id: id || `evt_reembolso_falhado_${++evento}`,
  type: 'refund.failed',
  created: agora(),
  data: { object: { id: re, object: 'refund', status: 'failed', amount: valor, failure_reason: razao, payment_intent: pi, charge: `ch_${pi}`, metadata } },
});

/* ---------------------------------------------------------------- o texto */

/* A frase que o Renato não quer em lado nenhum, montada por pedaços para nem este ficheiro a ter; procura-se sem
   acentos nem maiúsculas. */
export const semAcentos = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const FRASE_PROIBIDA = new RegExp(['obrigacao', 'de', 'pagar'].join('\\s+'));
/* A primeira pessoa do plural: a Joyce fala sozinha («recebi», «combino»), nunca «nós». Palavras inteiras (o «\b» do
   JavaScript não conhece letras acentuadas). O «nos» de «nos Termos» (em + os) é português de lei: não conta. */
export const PLURAL = /(?<!\p{L})(nós|nossa|nossas|nosso|nossos|connosco|recebemos|enviámos|enviamos|mandamos|mandámos|devolvemos|combinamos|vamos|temos|estamos|somos|podemos|fazemos|agradecemos)(?!\p{L})/iu;
/* O texto de um HTML de email, para comparar os factos com os do texto: sem etiquetas e sem as entidades. */
export function textoDoHtml(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|title)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(a|strong|span|b|em|i)\b[^>]*>/gi, '')   // as etiquetas de dentro do texto não o partem
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ');
}
