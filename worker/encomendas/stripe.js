/* A STRIPE, sem o SDK: a REST API por fetch() (o Worker não tem dependências), a assinatura dos webhooks com
 * crypto.subtle, a Checkout Session e a aplicação dos eventos à encomenda. A base é o stripe.js da Franja Kids (em
 * produção desde 17 nov 2026, com esta versão da API).
 *
 * Princípios (os da Franja Kids):
 *   · «Dinheiro recebido» é payment_status !== 'unpaid'. Um checkout.session.completed, por si só, NÃO é pagamento:
 *     com o Multibanco chega com payment_status 'unpaid', a referência vem no payment_intent.requires_action, e o
 *     dinheiro no async_payment_succeeded.
 *   · A Stripe não garante a ordem dos eventos: um evento atrasado nunca desfaz um facto posterior (uma encomenda
 *     paga não volta a «pendente» nem a «falhou», uma «enviada» não volta a «paga»).
 *   · Só se aceitam eventos das sessões que ESTE Worker abriu (eDestaEncomenda).
 *   · Para a Stripe vai o que o §2 pede: o nome de cada vela, a quantidade, o preço e as escolhas (a cor, o aroma e o
 *     texto); o email (para o pagamento) e o número da encomenda. As observações, o NIF, o telefone e a morada ficam
 *     SÓ na encomenda e nos emails.
 */

import { mudarEstado, anotarHistorico, rotuloDoDesconto } from './encomenda.js';
import { siteUrl } from './catalogo.js';
import { METODO_STRIPE } from './validar.js';

const API = 'https://api.stripe.com/v1';
/* Meia hora para pagar (§2). A Stripe pede pelo menos 30 minutos contados da hora DELA: o minuto a mais evita que um
   relógio adiantado ou a demora do pedido façam a Stripe recusar a sessão. */
export const DURACAO_SESSAO_SEGUNDOS = 30 * 60;
export const MARGEM_SESSAO_SEGUNDOS = 60;
const MARCA = 'Chama & Calma';

/* A codificação form-urlencoded aninhada que a Stripe exige (não aceita JSON):
   line_items[0][price_data][unit_amount]=1990, expand[]=latest_charge. */
export function formEncode(obj, prefixo, saida) {
  saida = saida || [];
  for (const chave of Object.keys(obj)) {
    const v = obj[chave];
    if (v === undefined || v === null || v === '') continue;
    const caminho = prefixo ? `${prefixo}[${chave}]` : chave;
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        if (x !== null && typeof x === 'object') formEncode(x, `${caminho}[${i}]`, saida);
        else saida.push(`${encodeURIComponent(`${caminho}[]`)}=${encodeURIComponent(x)}`);
      });
    } else if (typeof v === 'object') {
      formEncode(v, caminho, saida);
    } else {
      saida.push(`${encodeURIComponent(caminho)}=${encodeURIComponent(v)}`);
    }
  }
  return saida.join('&');
}

export async function stripeFetch(env, caminho, { method = 'POST', body, idempotencyKey } = {}) {
  // trim(): um espaço colado à chave dá um 401 igual ao de uma chave revogada.
  const headers = {
    Authorization: `Bearer ${String(env.STRIPE_SECRET_KEY || '').trim()}`,
    'Stripe-Version': env.STRIPE_API_VERSION || '2026-07-29.dahlia',
  };
  if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const r = await fetch(`${API}${caminho}`, { method, headers, body: body ? formEncode(body) : undefined });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error((dados && dados.error && dados.error.message) || `HTTP ${r.status}`);
    e.status = r.status;
    e.codigo = dados && dados.error && dados.error.code;
    throw e;
  }
  return dados;
}

/* ---------------------------------------------------------------- a assinatura dos webhooks
   Stripe-Signature: t=1699999999,v1=<hex>[,v1=<hex>]; assinado = HMAC-SHA256(`${t}.${corpo}`). O corpo TEM de ser o
   texto cru, byte a byte. */
const TOLERANCIA_SEGUNDOS = 300;

function iguaisHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function assinar(corpo, t, segredo) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${corpo}`)));
}

export async function verificarAssinatura(corpo, cabecalho, segredo, agoraSegundos) {
  if (!cabecalho) throw new Error('assinatura ausente');
  let t = null;
  const v1 = [];
  for (const parte of cabecalho.split(',')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    const k = parte.slice(0, i).trim(), v = parte.slice(i + 1).trim();
    if (k === 't') t = v; else if (k === 'v1') v1.push(v);
  }
  if (!t || !v1.length) throw new Error('assinatura malformada');
  const idade = Math.abs(agoraSegundos - parseInt(t, 10));
  if (!Number.isFinite(idade) || idade > TOLERANCIA_SEGUNDOS) throw new Error('timestamp fora da tolerância');
  const mac = await assinar(corpo, t, segredo);
  if (!v1.some((s) => iguaisHex(s, mac))) throw new Error('assinatura inválida');
  return JSON.parse(corpo);
}

/* ---------------------------------------------------------------- a Checkout Session */

/* As escolhas de uma linha como a Stripe as mostra (§2): «Bege · Alecrim · «Ana & Rui»» — a cor, o aroma e o texto.
   A encomenda guarda-as com o texto à frente (§4: «Ana & Rui», Bege, Alecrim). */
export function descricaoDaLinha(l) {
  const escolhas = Array.isArray(l.escolhas) ? l.escolhas : [];
  const semTexto = l.texto ? escolhas.slice(1) : escolhas;
  return [...semTexto, l.texto ? `«${l.texto}»` : ''].filter(Boolean).join(' · ');
}

/* O DESCONTO NA STRIPE (como na Franja Kids): um cupão de uso único com o valor que ESTE Worker calculou. Aparece na
   página da Stripe com o rótulo («Código PRIMEIRA5 (5%)» ou «Desconto de quantidade (10%)»). O amount_off tira-se ao
   subtotal das linhas (os portes são uma delas), e o total dá o mesmo: subtotal − desconto + portes. Precisa da
   permissão «Coupons: Write» na chave restrita. */
export async function criarCupaoDaSessao(env, enc) {
  const params = {
    amount_off: enc.desconto.cents,
    currency: 'eur',
    duration: 'once',
    max_redemptions: 1,
    name: rotuloDoDesconto(enc.desconto).slice(0, 40),
    redeem_by: Math.floor(Date.now() / 1000) + DURACAO_SESSAO_SEGUNDOS + MARGEM_SESSAO_SEGUNDOS + 600,
    metadata: { encomenda: enc.encomenda },
  };
  return stripeFetch(env, '/coupons', { body: params, idempotencyKey: `cup_${enc.encomenda}` });
}

/* A página segura da Stripe para esta encomenda (§2): em português, só com o meio de pagamento escolhido, uma linha por
   linha do cesto com o preço que ESTE Worker calculou, os portes numa linha à parte e o desconto num cupão. */
export async function criarSessao(env, enc) {
  const site = siteUrl(env);
  const metodo = METODO_STRIPE[enc.pagamento];
  if (!metodo) throw new Error(`meio de pagamento desconhecido: ${enc.pagamento}`);
  const params = {
    ui_mode: 'hosted_page',
    mode: 'payment',
    locale: 'pt',
    payment_method_types: [metodo],
    customer_email: enc.cliente.email,
    client_reference_id: enc.encomenda,
    // o número e a chave vão nos dois endereços: o «obrigado» lê a encomenda, e o «Voltar» fecha a página e a
    // encomenda (POST /encomenda/desistir)
    success_url: `${site}/encomenda/obrigado/?e=${enc.encomenda}&c=${enc.chave}&s={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/encomenda/?cancelado=${enc.encomenda}&c=${enc.chave}`,
    expires_at: Math.floor(Date.now() / 1000) + DURACAO_SESSAO_SEGUNDOS + MARGEM_SESSAO_SEGUNDOS,
    line_items: enc.linhas.map((l) => ({
      quantity: l.qtd,
      price_data: { currency: 'eur', unit_amount: l.unidade_cents, product_data: { name: l.nome, description: descricaoDaLinha(l) } },
    })),
    metadata: { encomenda: enc.encomenda },
    payment_intent_data: {
      description: `Encomenda ${enc.encomenda} — ${MARCA}`,
      metadata: { encomenda: enc.encomenda },
    },
  };
  if (enc.portes_cents > 0) {
    params.line_items.push({ quantity: 1, price_data: { currency: 'eur', unit_amount: enc.portes_cents, product_data: { name: `Portes: ${enc.entrega_nome}` } } });
  }
  if (enc.desconto && enc.desconto.cents > 0) {
    const cupao = await criarCupaoDaSessao(env, enc);
    params.discounts = [{ coupon: cupao.id }];
  }
  return stripeFetch(env, '/checkout/sessions', { body: params, idempotencyKey: `chk_${enc.encomenda}` });
}

/* ---------------------------------------------------------------- os eventos */

/* Os eventos a subscrever no endpoint da Stripe (§7): um só por facto. */
export const EVENTOS = Object.freeze([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
  'payment_intent.requires_action',
  'charge.refunded',
  'refund.failed',
]);

/* A referência Multibanco de um PaymentIntent (next_action), na forma que se grava: a entidade, a referência, a
   validade (segundos desde 1970) e a página da Stripe com ela. Sem ela, null. */
export function multibancoDe(pi) {
  const mb = pi && pi.next_action && pi.next_action.multibanco_display_details;
  if (!mb || !mb.entity || !mb.reference) return null;
  return { entidade: String(mb.entity), referencia: String(mb.reference), validade: Number.isFinite(mb.expires_at) ? mb.expires_at : null, url: typeof mb.hosted_voucher_url === 'string' ? mb.hosted_voucher_url : null };
}

/* Os estados que um pagamento ainda pode promover a «paga». Os outros já são posteriores (a loja marcou a encomenda, ou
   a Stripe devolveu o dinheiro) ou finais. */
const PODE_FICAR_PAGA = ['pendente', 'falhou', 'expirou'];

/* O meio de pagamento, quando a sessão o diz sem dúvida (aqui leva sempre um só). */
const metodoDe = (obj) => {
  const t = Array.isArray(obj.payment_method_types) ? obj.payment_method_types : [];
  return t.length === 1 && typeof t[0] === 'string' ? t[0] : null;
};

/* O meio de pagamento que se usou, lido da última cobrança do PaymentIntent. Uma falha aqui não pára nada: o método é
   informação para a loja, não um facto do pagamento. */
export async function metodoDaCobranca(env, pi) {
  if (!pi || !env.STRIPE_SECRET_KEY) return null;
  try {
    const r = await stripeFetch(env, `/payment_intents/${encodeURIComponent(pi)}?expand%5B%5D=latest_charge`, { method: 'GET' });
    const t = r && r.latest_charge && r.latest_charge.payment_method_details && r.latest_charge.payment_method_details.type;
    return typeof t === 'string' ? t : null;
  } catch (e) {
    console.error('método do pagamento por ler', pi, e.message);
    return null;
  }
}

function marcarPaga(enc, obj, em, avisos) {
  enc.stripe = enc.stripe || {};
  if (PODE_FICAR_PAGA.includes(enc.estado)) mudarEstado(enc, 'paga', { por: 'stripe', em });
  else if (enc.estado === 'anulada' && !enc.stripe.pago_em) {
    // A loja anulou a encomenda e a pessoa pagou na mesma: o dinheiro entrou e tem de voltar. O estado fica; o
    // histórico e o email à loja dizem-no.
    anotarHistorico(enc, { por: 'stripe', nota: 'O pagamento entrou depois de a encomenda ser anulada: é preciso devolvê-lo.', em });
  }
  enc.stripe.pago_em = enc.stripe.pago_em || em;
  if (!enc.stripe.metodo && metodoDe(obj)) enc.stripe.metodo = metodoDe(obj);
  avisos.push('paga');
}

/* Aplica um evento à encomenda (muda-a no sítio) e devolve os avisos que ele pede. Quem decide se cada aviso ainda vai
   (já foi mandado por um evento anterior?) é o webhook, pela marca enc.avisos. O «falhou» e o «expirou» não mandam
   emails (o §6 não os tem). Pode repetir-se com o mesmo evento (uma reentrega, ou outra escrita entretanto): o
   resultado é o mesmo. */
export function aplicarEvento(enc, evento, em = new Date().toISOString()) {
  const obj = (evento.data && evento.data.object) || {};
  const avisos = [];
  enc.stripe = enc.stripe || {};
  switch (evento.type) {
    case 'checkout.session.completed':
      enc.stripe.session_id = enc.stripe.session_id || obj.id;
      if (typeof obj.payment_intent === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.payment_intent;
      // Sem pagamento ainda (o Multibanco): fica «pendente»; a referência vem no payment_intent.requires_action.
      if (obj.payment_status && obj.payment_status !== 'unpaid') marcarPaga(enc, obj, em, avisos);
      break;
    case 'checkout.session.async_payment_succeeded':
      if (typeof obj.payment_intent === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.payment_intent;
      marcarPaga(enc, obj, em, avisos);
      break;
    case 'checkout.session.async_payment_failed':
      if (enc.estado === 'pendente') mudarEstado(enc, 'falhou', { por: 'stripe', em });
      break;
    case 'checkout.session.expired':
      if (enc.estado === 'pendente') mudarEstado(enc, 'expirou', { por: 'stripe', em });
      break;
    case 'payment_intent.requires_action': {
      // A referência Multibanco (a entidade e a referência só vêm aqui, no next_action). Um 3-D Secure de cartão também
      // passa por este evento, sem referência: não muda nada.
      const mb = multibancoDe(obj);
      if (mb) {
        if (typeof obj.id === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.id;
        enc.stripe.multibanco = mb;
        // O «Falta pagar» só se ainda não pagou: este evento pode chegar depois do pagamento.
        if (enc.estado === 'pendente') avisos.push('multibanco');
      }
      break;
    }
    case 'charge.refunded': {
      if (typeof obj.payment_intent === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.payment_intent;
      const devolvido = Number.isFinite(obj.amount_refunded) ? obj.amount_refunded : 0;
      const total = Number.isFinite(obj.amount) ? obj.amount : enc.total_cents;
      const antes = enc.stripe.reembolsado_cents || 0;
      enc.stripe.reembolsado_cents = Math.max(antes, devolvido);
      if (devolvido >= total) {
        if (enc.estado !== 'reembolsada') mudarEstado(enc, 'reembolsada', { por: 'stripe', em });
        // Sempre: o webhook só o manda se ainda não foi (enc.avisos). Numa reentrega depois de um email falhar, a
        // encomenda já está «reembolsada», e o email que falhou tem de ir na mesma.
        avisos.push('reembolsada');
      } else if (devolvido > antes) {
        // Um reembolso parcial é informação, não um estado: fica no histórico (uma vez por valor: uma reentrega não
        // o repete).
        anotarHistorico(enc, { por: 'stripe', nota: `Reembolso parcial: ${(devolvido / 100).toFixed(2).replace('.', ',')} €`, em });
      }
      break;
    }
    case 'refund.failed': {
      // O banco recusou-o, ou o saldo não chegou, às vezes semanas depois de a Stripe dizer que o tinha feito: o cliente
      // não recebeu nada, e a Stripe não o tenta outra vez. O estado fica; o histórico e o email à loja dizem-no. O que se
      // pediu no painel deixa de estar «pedido»: numa que não chegou a «reembolsada», o botão volta.
      if (typeof obj.payment_intent === 'string') enc.stripe.payment_intent = enc.stripe.payment_intent || obj.payment_intent;
      const falhados = enc.stripe.reembolsos_falhados || [];
      if (!falhados.some((x) => x.id === obj.id)) {
        const valor = Number.isFinite(obj.amount) ? obj.amount : enc.total_cents;
        enc.stripe.reembolsos_falhados = [...falhados, { id: obj.id, valor_cents: valor, em, razao: obj.failure_reason || null }];
        if (enc.stripe.reembolso && enc.stripe.reembolso.id === obj.id) enc.stripe.reembolso.estado = 'failed';
        if (enc.avisos) delete enc.avisos.reembolso_falhou;   // cada reembolso que falha tem o seu email
        anotarHistorico(enc, { por: 'stripe', nota: `O reembolso de ${(valor / 100).toFixed(2).replace('.', ',')} € falhou, e o cliente não recebeu o dinheiro. É preciso devolvê-lo de outra forma.`, em });
      }
      avisos.push('reembolso_falhou');
      break;
    }
    default:
      break;
  }
  return { avisos };
}

/* A encomenda a que um evento diz pertencer: a nossa metadata (a sessão e o PaymentIntent levam `encomenda`), a
   client_reference_id da sessão, ou os índices session:/pi: (a cobrança de um reembolso pode não trazer a metadata). */
export async function idDoEvento(env, obj) {
  const md = obj.metadata || {};
  let id = md.encomenda || obj.client_reference_id || null;
  if (!id && obj.object === 'checkout.session' && obj.id) id = await env.ORDERS.get(`session:${obj.id}`);
  if (!id && obj.object === 'payment_intent' && obj.id) id = await env.ORDERS.get(`pi:${obj.id}`);
  if (!id && typeof obj.payment_intent === 'string') id = await env.ORDERS.get(`pi:${obj.payment_intent}`);
  return typeof id === 'string' ? id : null;
}

/* O evento é MESMO desta encomenda? Uma sessão tem de ser a que este Worker abriu para ela (a que ficou gravada ao
   abrir; o índice session: aponta para o mesmo); um PaymentIntent e uma cobrança, o pagamento que ela já conhece, ou,
   antes de o conhecer, a metadata que este Worker pôs. Outra sessão com o mesmo número na metadata (outra integração
   na mesma conta da Stripe, um pedido feito à mão) ignora-se. */
export function eDestaEncomenda(enc, evento) {
  const obj = (evento.data && evento.data.object) || {};
  const s = enc.stripe || {};
  const daMetadata = Boolean(obj.metadata) && obj.metadata.encomenda === enc.encomenda;
  if (String(evento.type).startsWith('checkout.session.')) return Boolean(s.session_id) && obj.id === s.session_id;
  if (evento.type === 'payment_intent.requires_action') return s.payment_intent ? obj.id === s.payment_intent : daMetadata;
  if (evento.type === 'charge.refunded' || evento.type === 'refund.failed') return s.payment_intent ? obj.payment_intent === s.payment_intent : daMetadata;
  return false;
}
