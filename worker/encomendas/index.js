/* CHAMA & CALMA — O WORKER DAS ENCOMENDAS (chama-e-calma-encomendas; o de ensaio é chama-e-calma-encomendas-ensaio).
 * O contrato está em docs/ENCOMENDAS.md; o site (assets/js/site.js) e o painel são escritos contra ele.
 *
 *   POST /checkout            a encomenda do site: refaz as contas com o loja.json publicado e o src/lib/contas.mjs
 *                             (a mesma função do site), reserva o código da primeira encomenda, abre a página segura
 *                             da Stripe e grava a encomenda «pendente».
 *   GET  /encomenda?e=&c=     o que a página «obrigado» mostra (sem dados pessoais); ou ?s=<sessão>.
 *   POST /encomenda/desistir  { e, c } — a pessoa voltou da página da Stripe sem pagar: fecha-a, e a encomenda pendente
 *                             fica «expirou», sem emails (o código volta a valer).
 *   POST /stripe/webhook      os eventos da Stripe (a fonte da verdade do pagamento).
 *   /painel/…                 as rotas do painel, com o PAINEL_SEGREDO (painel.js).
 *
 * A base é o Worker das encomendas da Franja Kids (em produção desde 17 nov 2026): os objetos duráveis com escritas
 * que conferem a versão, a idempotência por evento, o Multibanco pelo payment_intent.requires_action, o «desistir»,
 * os reembolsos do painel. Sem línguas, sem cupões, sem avisos de stock e sem o modo «encomenda»: aqui só se vende
 * com pagamento. Sem dependências npm: fetch puro.
 *
 * SEGREDOS (wrangler secret put, pelo stdin; nunca no repositório): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
 * PAINEL_SEGREDO. As vars estão no wrangler.toml (§7 do contrato).
 */

import { json, lerCorpoJson } from './http.js';
import { lerLoja, siteUrl } from './catalogo.js';
import { validarPedido, ErroDoPedido, hojeLisboa } from './validar.js';
import { criarEncomenda, idLivre, novaChave, lerEncomenda, gravarEncomenda, alterarEncomenda, mudarEstado, vistaPublica, usaCodigo, iguais, RE_ID, RE_CHAVE, TTL_ENCOMENDA, TTL_EVENTO, agoraISO } from './encomenda.js';
import { criarSessao, stripeFetch, verificarAssinatura, aplicarEvento, idDoEvento, eDestaEncomenda, metodoDaCobranca, multibancoDe } from './stripe.js';
import { avisar, falhou, juntarAvisos, podeAvisarCliente } from './email.js';
import { reservarCodigo, libertarCodigo, acertarCodigo } from './codigo.js';
import { rotaPainel } from './painel.js';

// Os objetos duráveis (objecto.js): cada encomenda, o contador dos emails por endereço e o código de cada email.
export { Encomenda, Contador, Codigos } from './objecto.js';
// O que o painel da R-Digital lê: só totais (resumo.js).
export { Resumo } from './resumo.js';

const JANELA_DE_REENTREGA_SEGUNDOS = 3600;   // até quando vale pedir à Stripe que reentregue
/* A reserva de um aviso (enc.avisando) deixa de valer ao fim disto: a entrega que a fez morreu antes de gravar. */
const RESERVA_MS = 120_000;
// O aviso ao cliente sem pagamento («Falta pagar»), com o travão por endereço (podeAvisarCliente).
const TRAVADOS = Object.freeze(['multibanco']);

/* As frases do /checkout (§2), no tratamento do site. */
export const FRASES = Object.freeze({
  demasiados: 'Foram muitos pedidos seguidos. Espere um minuto e tente outra vez.',
  semStripe: 'O pagamento no site ainda não está ligado.',
  semLoja: 'Não consegui confirmar os preços agora. Tente daqui a um minuto.',
  precosMudaram: 'Os preços mudaram entretanto. Confirme o total e carregue outra vez em «Encomendar e pagar».',
  semCodigo: 'Não consegui confirmar o código agora. Tente daqui a um minuto.',
  codigoUsado: 'Este código é só para a primeira encomenda.',
  semPagamento: 'Não consegui abrir o pagamento. Tente outra vez daqui a pouco.',
  semRegisto: 'Não consegui registar a encomenda agora. Tente daqui a pouco.',
  imprevisto: 'Não consegui tratar o pedido agora. Tente outra vez daqui a pouco.',
});

/* ---------------------------------------------------------------- CORS
   Só as origens de ALLOWED_ORIGINS. Um pedido SEM Origin (o curl, um servidor) não é um pedido entre origens: segue
   sem cabeçalhos CORS. Um pedido com uma origem desconhecida, 403. */
const origensDe = (env) => String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
function corsDe(request, env) {
  const origem = request.headers.get('Origin');
  if (!origem) return {};
  if (!origensDe(env).includes(origem)) return null;
  return {
    'Access-Control-Allow-Origin': origem,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/* ---------------------------------------------------------------- o travão do /checkout
   Primeiro o da Cloudflare (o binding TRAVAO_CHECKOUT, 5 por minuto por IP, contado em todas as localizações); se o
   binding faltar ou falhar, vale o de memória, que só trava este isolate. Cada /checkout aceite abre uma sessão na
   Stripe e grava no KV. No IPv6, cada ligação tem uma rede /64 inteira: conta-se a rede, não o endereço. */
const batidas = new Map();
function travadoEmMemoria(chave, agora = Date.now()) {
  const r = batidas.get(chave);
  if (!r || agora - r.inicio > 60_000) { batidas.set(chave, { inicio: agora, n: 1 }); return false; }
  r.n += 1;
  if (batidas.size > 5000) batidas.clear();
  return r.n > 10;
}
export const chaveDoIp = (ip) => (String(ip).includes(':') ? String(ip).toLowerCase().split(':').slice(0, 4).join(':') + '::/64' : String(ip));
async function travado(env, ip) {
  const chave = `checkout:${chaveDoIp(ip)}`;
  if (env.TRAVAO_CHECKOUT && typeof env.TRAVAO_CHECKOUT.limit === 'function') {
    try {
      const { success } = await env.TRAVAO_CHECKOUT.limit({ key: chave });
      if (!success) return true;
    } catch (e) {
      console.error('travão da Cloudflare falhou (vale o de memória):', e.message);
    }
  }
  return travadoEmMemoria(chave);
}

/* ---------------------------------------------------------------- POST /checkout */

async function checkout(request, env, cors) {
  const ip = request.headers.get('CF-Connecting-IP') || 'desconhecido';
  if (await travado(env, ip)) return json({ erro: FRASES.demasiados }, 429, cors);
  const { corpo, resposta } = await lerCorpoJson(request, cors);
  if (resposta) return resposta;
  // Sem a chave da Stripe não há encomendas (aqui só se vende com pagamento): diz-se já, sem ler o loja.json.
  if (!env.STRIPE_SECRET_KEY) return json({ erro: FRASES.semStripe }, 503, cors);

  let loja;
  try {
    loja = await lerLoja(env);
  } catch (e) {
    console.error('loja.json por ler:', e.message);
    return json({ erro: FRASES.semLoja }, 503, cors);
  }

  let pedido;
  try {
    pedido = validarPedido(corpo, loja);
  } catch (e) {
    if (e instanceof ErroDoPedido) return json(e.corpo, e.status, cors);
    throw e;
  }
  // O que o site mostrou tem de ser o que se cobra: se um preço mudou entretanto, o site redesenha.
  if (pedido.contas.total !== corpo.total_cents) return json({ erro: FRASES.precosMudaram }, 409, cors);

  const em = agoraISO();
  const id = await idLivre(env, hojeLisboa());
  const enc = criarEncomenda({ id, chave: novaChave(), pedido, loja, termosPagina: `${siteUrl(env)}/termos/`, em });
  const email = enc.cliente.email;

  // O código da primeira encomenda reserva-se já, pelo email, num passo só no objeto dele (codigo.js): dois
  // separadores ao mesmo tempo não o levam os dois. Só quando conta (o desconto é o do código).
  const comCodigo = usaCodigo(enc);
  if (comCodigo) {
    let r;
    try {
      r = await reservarCodigo(env, email, id);
    } catch (e) {
      console.error('código por reservar', id, e.message);
      return json({ erro: FRASES.semCodigo }, 503, cors);
    }
    if (!r.ok) return json({ erro: FRASES.codigoUsado, campo: 'codigo' }, 400, cors);
  }

  // A sessão da Stripe primeiro, a encomenda depois: um pedido que a Stripe recuse não gasta escritas. E a pessoa só
  // recebe o endereço da página de pagamento com a encomenda já gravada: não paga uma encomenda que não existe.
  let sessao;
  try {
    sessao = await criarSessao(env, enc);
  } catch (e) {
    console.error('a Stripe não abriu a sessão', id, e.status, e.codigo, e.message);
    if (comCodigo) await libertarCodigo(env, email, id);
    return json({ erro: FRASES.semPagamento }, 502, cors);
  }
  enc.stripe = { session_id: sessao.id };
  try {
    await gravarEncomenda(env, enc, { em });
    await env.ORDERS.put(`session:${sessao.id}`, id, { expirationTtl: TTL_ENCOMENDA });
  } catch (e) {
    console.error('ENCOMENDA NÃO GRAVADA', id, sessao.id, e.message);
    // A página da Stripe fecha-se (ninguém paga uma encomenda que não ficou registada) e o código volta.
    await stripeFetch(env, `/checkout/sessions/${encodeURIComponent(sessao.id)}/expire`, { method: 'POST' })
      .catch((err) => console.error('a página da Stripe não fechou', id, sessao.id, err.status, err.message));
    if (comCodigo) await libertarCodigo(env, email, id);
    return json({ erro: FRASES.semRegisto }, 503, cors);
  }
  return json({ encomenda: id, chave: enc.chave, url: sessao.url, total_cents: enc.total_cents }, 200, cors);
}

/* ---------------------------------------------------------------- GET /encomenda */

/* A pessoa aterra na página «obrigado» segundos depois de pagar, antes de o webhook chegar: a sessão da Stripe é a
   fonte mais fresca. Só promove o que se mostra (gravar é do webhook), e só uma encomenda «pendente». Paga por
   Multibanco, a sessão completa-se sem pagamento: a referência lê-se do PaymentIntent dela (o webhook pode ainda não a
   ter trazido). */
async function promoverPelaSessao(env, s, vista) {
  if (!env.STRIPE_SECRET_KEY) return;
  try {
    const sessao = await stripeFetch(env, `/checkout/sessions/${encodeURIComponent(s)}?expand%5B%5D=payment_intent`, { method: 'GET' });
    if (sessao.payment_status && sessao.payment_status !== 'unpaid') {
      vista.estado = 'paga';
      delete vista.multibanco;   // paga: já não há referência para pagar
    } else if (!vista.multibanco) {
      const mb = multibancoDe(sessao.payment_intent);
      if (mb) vista.multibanco = { entidade: mb.entidade, referencia: mb.referencia, validade: mb.validade };
    }
  } catch (err) {
    console.error('sessão por ler', s, err.message);
  }
}

async function encomenda(url, env, cors) {
  const e = url.searchParams.get('e'), c = url.searchParams.get('c') || '', s = url.searchParams.get('s');
  const naoHa = () => json({ erro: 'Encomenda não encontrada.' }, 404, cors);
  if (e) {
    if (!RE_ID.test(e) || !RE_CHAVE.test(c)) return naoHa();
    const enc = await lerEncomenda(env, e);
    if (!enc || !iguais(enc.chave, c)) return naoHa();
    const vista = vistaPublica(enc);
    // de volta da Stripe (o success_url leva o número, a chave e a sessão): a sessão é a mais fresca
    if (vista.estado === 'pendente' && s && enc.stripe && enc.stripe.session_id === s) await promoverPelaSessao(env, s, vista);
    return json(vista, 200, cors);
  }
  if (s) {
    // Só por sessões que este Worker abriu (o índice session:): não serve de procurador à Stripe.
    if (!/^cs_[A-Za-z0-9_]{10,}$/.test(s)) return naoHa();
    const id = await env.ORDERS.get(`session:${s}`);
    const enc = id && RE_ID.test(id) ? await lerEncomenda(env, id) : null;
    if (!enc || !enc.stripe || enc.stripe.session_id !== s) return naoHa();
    const vista = vistaPublica(enc);
    if (vista.estado === 'pendente') await promoverPelaSessao(env, s, vista);
    return json(vista, 200, cors);
  }
  return json({ erro: 'Falta o número da encomenda.' }, 400, cors);
}

/* ---------------------------------------------------------------- POST /encomenda/desistir
   A pessoa voltou da página da Stripe sem pagar («Voltar», ou o «voltar» do browser): a página dela fecha-se já, e a
   encomenda pendente fica «expirou», sem emails (a pessoa está no site), e o código da primeira encomenda volta a
   valer. A página fecha-se PRIMEIRO: se a pessoa pagou nesse instante, a Stripe recusa, e a encomenda fica para o
   webhook. Pede o número e a chave da encomenda (só quem a fez os tem). */
/* Os estados de uma encomenda já feita e paga: quem pagou o Multibanco no banco — ou cuja página da Stripe voltou atrás
   depois de o webhook a marcar — e carrega em «Voltar» não pode ouvir «não se cobrou nada» e pagar outra vez. */
const FEITAS = Object.freeze(['paga', 'pronta', 'enviada', 'entregue']);
async function desistir(request, env, cors) {
  const { corpo, resposta } = await lerCorpoJson(request, cors);
  if (resposta) return resposta;
  const e = typeof corpo.e === 'string' ? corpo.e : '', c = typeof corpo.c === 'string' ? corpo.c : '';
  const naoHa = () => json({ erro: 'Encomenda não encontrada.' }, 404, cors);
  if (!RE_ID.test(e) || !RE_CHAVE.test(c)) return naoHa();
  const enc = await lerEncomenda(env, e);
  if (!enc || !iguais(enc.chave, c)) return naoHa();
  const sessao = enc.stripe && enc.stripe.session_id;
  if (FEITAS.includes(enc.estado)) return json({ estado: enc.estado, feita: true, ...(sessao ? { s: sessao } : {}) }, 200, cors);
  if (enc.estado !== 'pendente') return json({ estado: enc.estado }, 200, cors);
  if (sessao && env.STRIPE_SECRET_KEY) {
    try {
      await stripeFetch(env, `/checkout/sessions/${encodeURIComponent(sessao)}/expire`, { method: 'POST' });
    } catch (err) {
      /* A página não fechou: pergunta-se à Stripe porquê. Completou-se — pagou nesse instante, ou escolheu Multibanco e
         já tem a referência (a Stripe fica na página da referência e não volta ao site; o «voltar» do browser traz a
         pessoa ao finalizar) —: a encomenda está feita, e o site leva-a à «obrigado» (`feita`, com a sessão, que mostra
         a referência). Já tinha expirado: segue para «expirou», como se fechasse agora. Sem resposta: fica. */
      const s = await stripeFetch(env, `/checkout/sessions/${encodeURIComponent(sessao)}`, { method: 'GET' }).catch(() => null);
      if (!s || s.status !== 'expired') {
        if (s && s.status === 'complete') return json({ estado: s.payment_status && s.payment_status !== 'unpaid' ? 'paga' : enc.estado, feita: true, s: sessao }, 200, cors);
        console.error('desistir: a página da Stripe não fechou', e, err.status, err.message);
        return json({ estado: enc.estado }, 200, cors);
      }
    }
  }
  const r = await alterarEncomenda(env, e, (x) => {
    if (x.estado !== 'pendente') return { parar: true };
    mudarEstado(x, 'expirou', { por: 'cliente', nota: 'Voltou da página de pagamento sem pagar.' });
    return {};
  });
  if (r.enc) await acertarCodigo(env, r.enc);
  return json({ estado: r.enc ? r.enc.estado : 'expirou' }, 200, cors);
}

/* ---------------------------------------------------------------- POST /stripe/webhook
   Sem CORS, sem Origin, sem travão: a Stripe não é um browser, e um 403/429 provocava reentregas sem fim. O estado
   grava-se ANTES do 200 (num waitUntil, uma falha perdia o pagamento); a marca do evento grava-se DEPOIS de aplicar,
   de acertar o código e de enviar (antes, uma reentrega encontrava a marca e engolia o evento). Um 500 pede à Stripe
   que reentregue: um email que falhou (só esse destinatário se repete) ou o código por acertar. */
async function webhook(request, env) {
  if (request.method !== 'POST') return new Response('método', { status: 405 });
  if (!env.STRIPE_WEBHOOK_SECRET) return new Response('webhook por ligar', { status: 503 });
  const bruto = await request.text();   // UMA vez: a assinatura é sobre os bytes crus
  let evento;
  try {
    evento = await verificarAssinatura(bruto, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET, Math.floor(Date.now() / 1000));
  } catch (e) {
    console.error('webhook rejeitado:', e.message);
    return new Response('assinatura inválida', { status: 400 });
  }
  if (!evento || typeof evento.id !== 'string' || typeof evento.type !== 'string') return new Response('evento inválido', { status: 400 });
  const marca = `evt:${evento.id}`;
  if (await env.ORDERS.get(marca)) return new Response('repetido');

  const obj = (evento.data && evento.data.object) || {};
  const id = await idDoEvento(env, obj);
  const enc = id && RE_ID.test(id) ? await lerEncomenda(env, id) : null;
  if (!enc) {
    if (id && RE_ID.test(id)) {
      // Sabe-se a encomenda mas ela ainda não se vê (a Stripe entrega em segundos): pede-se reentrega em vez de
      // deitar fora um pagamento.
      const idade = Math.floor(Date.now() / 1000) - (evento.created || 0);
      if (idade < JANELA_DE_REENTREGA_SEGUNDOS) return new Response('encomenda ainda não visível', { status: 409 });
      console.error('ENCOMENDA NÃO ENCONTRADA', id, evento.type, 'ao fim de', idade, 's');
    } else {
      console.log('evento sem encomenda nossa', evento.type, obj.id);
    }
    return new Response('sem encomenda');
  }
  // Só as sessões que este Worker abriu para ESTA encomenda (e os pagamentos delas): outra integração na mesma conta
  // da Stripe, com o mesmo número na metadata, não mexe aqui.
  if (!eDestaEncomenda(enc, evento)) {
    console.log('evento de outra sessão ignorado', evento.type, obj.id, id);
    return new Response('ignorado');
  }

  /* O evento aplica-se à encomenda como está AGORA, e grava-se sem perder outra escrita (alterarEncomenda: se outra
     passou entretanto — o painel, outro evento —, relê-se e aplica-se outra vez). O meio de pagamento, quando a sessão
     não o diz, pergunta-se à cobrança antes de gravar. */
  const em = agoraISO();
  const r = await alterarEncomenda(env, id, async (x) => {
    const antes = JSON.stringify(x);
    const { avisos } = aplicarEvento(x, evento, em);
    if (avisos.includes('paga') && !x.stripe.metodo) {
      const metodo = await metodoDaCobranca(env, x.stripe.payment_intent);
      if (metodo) x.stripe.metodo = metodo;
    }
    const mudou = JSON.stringify(x) !== antes;
    return mudou ? { avisos, mudou } : { avisos, mudou, parar: true };
  }, { em });
  if (!r.enc) return new Response('sem encomenda');
  // O índice pi: quando se fica a saber o pagamento (é por ele que um reembolso chega cá).
  const pi = r.enc.stripe && r.enc.stripe.payment_intent;
  if (pi && (await env.ORDERS.get(`pi:${pi}`)) !== id) await env.ORDERS.put(`pi:${pi}`, id, { expirationTtl: TTL_ENCOMENDA });
  // O código da primeira encomenda: paga → fica de vez; expirou ou falhou → volta a valer (codigo.js).
  const codigoCerto = await acertarCodigo(env, r.enc);

  /* Cada aviso vai uma vez (a marca enc.avisos, lida da encomenda de agora). O resultado grava-se mesmo quando um email
     falha: na reentrega, só se repete o destinatário que falhou (o outro não recebe o mesmo email duas vezes). O «Falta
     pagar» do Multibanco tem o travão por endereço.
     A RESERVA: duas entregas ao mesmo tempo (a Stripe reentrega um evento enquanto a 1.ª entrega ainda manda o email,
     ou dois eventos com o mesmo aviso no mesmo segundo) liam as duas «ainda não foi» e o cliente recebia o mesmo email
     duas vezes (visto no ensaio da mim'arte a 10 dez, com o mesmo código). Antes de mandar, a entrega reserva o aviso na
     encomenda (enc.avisando, numa escrita que confere a versão: só uma ganha); a outra vê a reserva, não manda e
     responde 503 para a Stripe reentregar. A reserva sai quando o resultado se grava (ou se o envio rebentar), e uma
     que ficou (a entrega morreu a meio) deixa de valer ao fim de RESERVA_MS. */
  const largarReserva = (x, aviso) => {
    if (!x.avisando) return;
    delete x.avisando[aviso];
    if (!Object.keys(x.avisando).length) delete x.avisando;
  };
  let enviou = false;
  let emCurso = false;
  for (const aviso of r.avisos) {
    const reservaEm = agoraISO();
    const reserva = await alterarEncomenda(env, id, (x) => {
      const feito = x.avisos && x.avisos[aviso];
      if (feito && !falhou(feito)) return { parar: true, saltar: true };
      const outra = x.avisando && x.avisando[aviso];
      if (outra && Date.now() - Date.parse(outra) < RESERVA_MS) return { parar: true, saltar: true, emCurso: true };
      x.avisando = { ...(x.avisando || {}), [aviso]: reservaEm };
      return {};
    }, { em: reservaEm });
    if (reserva.emCurso) emCurso = true;
    if (!reserva.enc || reserva.saltar) continue;
    // a reserva é nossa: se algo rebentar daqui até ao resultado gravado, larga-se, para a reentrega não ficar 2 minutos à espera
    let largada = false;
    try {
      const actual = reserva.enc;
      const anterior = actual.avisos && actual.avisos[aviso];
      const extras = { origem: 'stripe' };
      if (anterior) extras.so = { cliente: anterior.cliente === 'falhou', loja: anterior.loja === 'falhou' };
      const paraCliente = !extras.so || extras.so.cliente;
      if (TRAVADOS.includes(aviso) && paraCliente && !(await podeAvisarCliente(env, actual.cliente && actual.cliente.email))) {
        extras.semCliente = 'travado: emails de mais para este endereço hoje';
      }
      const resultado = juntarAvisos(anterior, await avisar(env, aviso, actual, extras));
      await alterarEncomenda(env, id, (x) => { x.avisos = { ...(x.avisos || {}), [aviso]: resultado }; largarReserva(x, aviso); return {}; });
      largada = true;
      if (falhou(resultado)) {
        console.error('EMAIL NÃO ENVIADO', aviso, id, JSON.stringify(resultado), '— 500 para a Stripe reentregar');
        return new Response('emails por enviar', { status: 500 });
      }
      enviou = true;
    } finally {
      if (!largada) await alterarEncomenda(env, id, (x) => { largarReserva(x, aviso); return {}; }).catch(() => {});
    }
  }
  /* Outra entrega tem o aviso reservado (e pode morrer antes de o gravar): 503 para a Stripe reentregar. O estado da
     encomenda já ficou gravado acima; a reentrega vê o aviso feito e acaba com 200, ou, passados RESERVA_MS (2 minutos),
     a reserva velha deixa de valer e é ela que manda. */
  if (emCurso) return new Response('aviso a ser enviado por outra entrega', { status: 503 });
  if (!codigoCerto) return new Response('código por acertar', { status: 500 });
  // A marca do evento só quando houve efeitos que não se querem repetir: cada escrita conta.
  if (r.mudou || enviou) await env.ORDERS.put(marca, '1', { expirationTtl: TTL_EVENTO });
  return new Response('ok');
}

/* ---------------------------------------------------------------- o encaminhador */

const PUBLICAS = Object.freeze(['/checkout', '/encomenda', '/encomenda/desistir']);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const caminho = url.pathname.replace(/\/+$/, '') || '/';
    let cors = {};
    try {
      if (caminho === '/stripe/webhook') return await webhook(request, env);
      if (caminho === '/painel' || caminho.startsWith('/painel/')) return await rotaPainel(request, env, url, caminho);

      const daOrigem = corsDe(request, env);
      if (!daOrigem) return json({ erro: 'Origem não autorizada.' }, 403);
      cors = daOrigem;
      if (request.method === 'OPTIONS') return PUBLICAS.includes(caminho) ? new Response(null, { status: 204, headers: cors }) : json({ erro: 'Rota desconhecida.' }, 404, cors);
      if (caminho === '/checkout') return request.method === 'POST' ? await checkout(request, env, cors) : json({ erro: 'Método não permitido.' }, 405, cors);
      if (caminho === '/encomenda') return request.method === 'GET' ? await encomenda(url, env, cors) : json({ erro: 'Método não permitido.' }, 405, cors);
      if (caminho === '/encomenda/desistir') return request.method === 'POST' ? await desistir(request, env, cors) : json({ erro: 'Método não permitido.' }, 405, cors);
      if (caminho === '/') return json({ ok: true, servico: 'chama-e-calma-encomendas' }, 200, cors);
      return json({ erro: 'Rota desconhecida.' }, 404, cors);
    } catch (e) {
      console.error('erro não previsto', caminho, e && e.stack ? e.stack : e);
      return json({ erro: FRASES.imprevisto }, 500, cors);
    }
  },
};
