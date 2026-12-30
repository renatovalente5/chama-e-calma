/* OS EMAILS DAS ENCOMENDAS (docs/ENCOMENDAS.md, §6), pela Cloudflare (o binding EMAIL).
 *
 * Texto E HTML com os mesmos factos, curtos, em português de Portugal. A Joyce fala na primeira pessoa e trata o
 * cliente por você («Combino consigo…», «Qualquer dúvida, responda a este email.»): nunca «nós». Nunca a fórmula do
 * botão da lei sobre o pagamento (os testes procuram-na em todos os emails). O NIF do cliente nunca vai nos emails ao
 * cliente: só no da loja, que fatura.
 *
 * Cada momento é uma entrada de AVISOS. Quem a chama é o webhook da Stripe (paga, multibanco, reembolsada,
 * reembolso_falhou) e o painel (paga, pronta, enviada, anulada). O «falhou» e o «expirou» não mandam nada (o §6 não os
 * tem: a pessoa está no site, e o «obrigado» diz que não se cobrou nada). avisar() manda e devolve o que aconteceu a
 * cada destinatário ({ em, cliente, loja }).
 *
 * À loja (STORE_EMAIL, ou o empresa.email do loja.json) só vai o que lhe pede alguma coisa: a encomenda paga (fazer),
 * o pagamento que chega a uma anulada (devolvê-lo), o reembolso feito, e o que falhou (devolver o dinheiro de outra
 * forma).
 *
 * ENDEREÇOS: o remetente é «Chama & Calma» <FROM_EMAIL>; ao cliente, o «Responder para» é a loja; à loja, o cliente (a
 * caixa da loja é um Gmail, de outro domínio que o remetente: a regra que manda para o Spam um email «de dentro» com
 * resposta para fora não se aplica).
 */

import { documento, tabelaArtigos, ficha, botao, caixaMultibanco, separador, bloco, h2, p, pequeno, ligacao, esc, linhas } from './email-html.js';
import { pedirAoObjecto } from './objecto.js';
import { primeiroNome, foiPaga, rotuloDoDesconto, ENTREGAS_SEM_CTT } from './encomenda.js';
import { horaDeLisboa, emailCanonico } from './validar.js';
import { siteUrl } from './catalogo.js';

export const MARCA = 'Chama & Calma';
const CONTACTO = 'Qualquer dúvida, responda a este email.';
const ASSINATURA = `Joyce · ${MARCA}`;

export const eur = (c) => `${(c / 100).toFixed(2).replace('.', ',')} €`;

/* As datas na hora de Lisboa, sem o Intl (validar.js diz porquê): «7 de dezembro de 2026» e «07/12/2026». */
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function dataPT(iso) {
  const d = horaDeLisboa(new Date(iso));
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}
export function dataCurta(segundos) {
  const d = horaDeLisboa(new Date(segundos * 1000));
  if (Number.isNaN(d.getTime())) return '';
  const dois = (n) => String(n).padStart(2, '0');
  return `${dois(d.getUTCDate())}/${dois(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

const logoDe = (env) => env.LOGO_URL || `${siteUrl(env)}/assets/marca/logo-email.png`;
const dominioDe = (env) => siteUrl(env).replace(/^https?:\/\//, '');
/* A caixa da loja: STORE_EMAIL, ou o email de quem vende no loja.json (guardado na encomenda). */
/* A caixa da loja: o STORE_EMAIL, ou o empresa.email do loja.json. No ensaio (ENSAIO = "1"), SÓ o STORE_EMAIL dele (a
   caixa de testes, um segredo): sem ele, nenhum email à loja, e nunca a caixa verdadeira que o loja.json publicado traz. */
export const lojaDe = (env, enc) => {
  const propria = String(env.STORE_EMAIL || '').trim();
  if (String(env.ENSAIO || '').trim() === '1') return propria;
  return propria || String((enc && enc.empresa && enc.empresa.email) || '').trim();
};
export const remetenteDe = (env) => ({ email: String(env.FROM_EMAIL || '').trim(), name: MARCA });

const METODOS = Object.freeze({ card: 'cartão', mb_way: 'MB WAY', multibanco: 'Multibanco' });
const PAGAMENTOS = Object.freeze({ cartao: 'cartão', mbway: 'MB WAY', multibanco: 'Multibanco' });
const metodoPT = (enc) => METODOS[(enc.stripe || {}).metodo] || PAGAMENTOS[enc.pagamento] || '—';
const combinaPorWhatsApp = (enc) => ENTREGAS_SEM_CTT.includes(enc.entrega);

/* ---------------------------------------------------------------- as peças comuns */

/* O desconto, os portes e o total, como o site os mostra. */
function totais(enc) {
  const d = enc.desconto && enc.desconto.cents > 0 ? { rotulo: rotuloDoDesconto(enc.desconto), valor: `−${eur(enc.desconto.cents)}` } : null;
  return { portes: { rotulo: enc.entrega_nome || 'Entrega', valor: enc.portes_cents ? eur(enc.portes_cents) : 'Grátis' }, total: eur(enc.total_cents), desconto: d };
}

/* O que se faz numa linha, para a loja: o texto, a cor, o aroma e as observações. As escolhas da encomenda têm o texto
   à frente e depois a cor e o aroma por extenso (validar.js); o que faltar, fica o id. */
export function partesDaLinha(l) {
  const e = Array.isArray(l.escolhas) ? l.escolhas : [];
  let i = l.texto ? 1 : 0;
  const cor = l.cor ? e[i++] || l.cor : '';
  const aroma = l.aroma ? e[i++] || l.aroma : '';
  return [
    l.texto ? ['Texto', `«${l.texto}»`] : null,
    cor ? ['Cor', cor] : null,
    aroma ? ['Aroma', aroma] : null,
    l.obs ? ['Observações', l.obs] : null,
  ].filter(Boolean);
}

function artigosTexto(enc, { producao = false } = {}) {
  const { portes, total, desconto } = totais(enc);
  const ls = (enc.linhas || []).flatMap((l) => [
    `  ${l.qtd} × ${l.nome} — ${eur(l.total_cents)}`,
    ...(producao
      ? partesDaLinha(l).map(([k, v]) => `      ${k}: ${String(v).replace(/\n/g, '\n        ')}`)
      : (l.escolhas && l.escolhas.length ? [`      ${l.escolhas.join(' · ')}`] : [])),
  ]);
  return ['ARTIGOS', ...ls, ...(desconto ? [`  ${desconto.rotulo}: ${desconto.valor}`] : []), `  ${portes.rotulo}: ${portes.valor}`, `  Total: ${total}`];
}

export const moradaDe = (c) => [c.morada, [c.codigoPostal, c.localidade].filter(Boolean).join(' ')].filter(Boolean).join(', ');

/* A entrega, numa frase: para onde vai e, na entrega em mão e na recolha, que o dia e a hora se combinam pelo WhatsApp. */
function entregaFrase(enc) {
  const morada = moradaDe(enc.cliente || {});
  const onde = morada ? `${enc.entrega_nome}: ${morada}.` : `${enc.entrega_nome}.`;
  return combinaPorWhatsApp(enc) ? `${onde} Quando a encomenda estiver pronta, combino consigo o dia e a hora por WhatsApp.` : onde;
}

/* A livre resolução numa frase, sem empurrar a desistência (§6): 14 dias para o que não é personalizado; as velas
   personalizadas não têm devolução por desistência (DL 24/2014, art. 17.º, n.º 1, al. c)). */
export function fraseDaDesistencia(enc) {
  const ls = enc.linhas || [];
  const n = ls.filter((l) => l.personalizado).length;
  if (n === 0) return 'Tem 14 dias, a contar da entrega, para desistir da compra.';
  if (n === ls.length) return 'As velas personalizadas não têm devolução por desistência.';
  return 'Tem 14 dias, a contar da entrega, para desistir das velas sem personalização; as personalizadas não têm devolução por desistência.';
}

/* O fim do email «Encomenda paga»: a livre resolução, a ligação para os Termos e quem vende. */
function condicoes(env, enc) {
  const termos = `${siteUrl(env)}/termos/#livre-resolucao`;
  const e = enc.empresa || {};
  const vendido = e.nome ? `Vendido por ${e.nome}${e.nif ? `, NIF ${e.nif}` : ''}.` : '';
  const frase = fraseDaDesistencia(enc);
  return {
    texto: [`${frase} As condições estão nos Termos: ${termos}`, ...(vendido ? [vendido] : [])],
    html: [`${esc(frase)} As condições estão nos ${ligacao(termos, 'Termos')}.`, ...(vendido ? [esc(vendido)] : [])],
  };
}

/* A referência Multibanco para mostrar: «123 456 789» (guarda-se como a Stripe a deu). */
const referenciaDe = (r) => { const d = String(r ?? '').replace(/\s/g, ''); return /^\d{9}$/.test(d) ? d.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : String(r ?? ''); };
const camposMultibanco = (mb, totalCents) => [
  ['Entidade', mb.entidade, true],
  ['Referência', referenciaDe(mb.referencia), true],
  ['Valor', eur(totalCents)],
  ...(mb.validade ? [['Válida até', dataCurta(mb.validade)]] : []),
];

const ligacaoDaEncomenda = (env, enc) => (enc.chave ? `${siteUrl(env)}/encomenda/obrigado/?e=${encodeURIComponent(enc.encomenda)}&c=${encodeURIComponent(enc.chave)}` : null);

/* ---------------------------------------------------------------- o email ao cliente */

/* Inteiro: a saudação, a frase do momento, a nota do painel (se a houver), as velas, a entrega e o prazo (no «Encomenda
   paga»), a referência Multibanco, o botão, as condições e o contacto. */
function emailCliente(env, enc, { assunto, titulo, frase, nota = '', comEntrega = false, comCondicoes = false, multibanco = null }) {
  const nome = primeiroNome((enc.cliente || {}).nome);
  const ola = nome ? `Olá ${nome},` : 'Olá,';
  const subtitulo = `Encomenda ${enc.encomenda} · ${dataPT(enc.criada_em)}`;
  const ver = ligacaoDaEncomenda(env, enc);
  const entrega = comEntrega ? entregaFrase(enc) : '';
  const prazo = comEntrega && enc.prazo ? enc.prazo : '';
  const cond = comCondicoes ? condicoes(env, enc) : null;
  const mb = multibanco ? camposMultibanco(multibanco, enc.total_cents) : null;
  const texto = [
    ola,
    '',
    frase,
    ...(nota ? ['', nota] : []),
    '',
    ...artigosTexto(enc),
    '',
    ...(entrega ? ['ENTREGA', `  ${entrega}`, ...(prazo ? [`  ${prazo}`] : []), ''] : []),
    ...(mb ? ['PAGAR POR MULTIBANCO', ...mb.map(([k, v]) => `  ${k}: ${v}`), ''] : []),
    ...(ver ? [`Ver a encomenda: ${ver}`, ''] : []),
    ...(cond ? [...cond.texto, ''] : []),
    CONTACTO,
    ASSINATURA,
  ].join('\n');
  const corpo = [
    bloco(p(esc(ola)) + p(esc(frase), !nota) + (nota ? p(linhas(nota), true) : '')),
    tabelaArtigos(enc, totais(enc)),
    entrega ? bloco(h2('Entrega') + p(esc(entrega), !prazo) + (prazo ? p(esc(prazo), true) : '')) : '',
    mb ? caixaMultibanco(mb) : '',
    ver ? botao(ver, 'Ver a encomenda') : '',
    separador(),
    bloco((cond ? cond.html.map((x) => pequeno(x)).join('') : '') + pequeno(esc(CONTACTO)) + pequeno(esc(ASSINATURA), true), '14px 40px 0 40px'),
  ].join('');
  const rodape = `Recebeu este email porque fez uma encomenda em ${dominioDe(env)}. É sobre a sua encomenda, não é publicidade.`;
  const html = documento({ assunto, preheader: frase, titulo, subtitulo, corpo, logo: logoDe(env), marca: MARCA, rodape });
  return { assunto, texto, html };
}

/* ---------------------------------------------------------------- o email à loja */

/* Tudo o que a loja precisa para fazer a encomenda: cada vela com o texto, a cor, o aroma e as observações em destaque;
   a entrega com a morada e o prazo; o cliente com o nome, o telemóvel e o email (que se tocam), a morada e o NIF.
   Responder a este email responde ao cliente. */
function emailLoja(env, enc, { assunto, titulo, cabecalho, rodape = [] }) {
  const c = enc.cliente || {};
  const producao = (enc.linhas || []).map(partesDaLinha);
  const morada = moradaDe(c);
  const tel = String(c.telefone || '').replace(/[^\d+]/g, '');
  const entregaLinhas = [
    enc.entrega_nome || enc.entrega,
    ...(morada ? [morada] : []),
    ...(combinaPorWhatsApp(enc) ? [`Combinar o dia e a hora pelo WhatsApp: ${c.telefone || '—'}`] : []),
    ...(enc.prazo ? [`Prazo: ${enc.prazo}`] : []),
  ];
  const clientePares = [
    ['Nome', c.nome || '—'],
    ['Telemóvel', c.telefone || '—'],
    ['Email', c.email || '—'],
    ...(morada ? [['Morada', morada]] : []),
    ['NIF', c.nif || '(não indicado)'],
  ];
  const clienteHtml = clientePares.map(([k, v]) => [k,
    k === 'Telemóvel' && tel ? ligacao(`tel:${tel}`, v)
      : k === 'Email' && c.email ? ligacao(`mailto:${c.email}`, v)
        : esc(v)]);
  const texto = [
    cabecalho,
    '',
    ...artigosTexto(enc, { producao: true }),
    '',
    'ENTREGA',
    ...entregaLinhas.map((x) => `  ${x}`),
    '',
    'CLIENTE',
    ...clientePares.map(([k, v]) => `  ${k}: ${v}`),
    ...(rodape.length ? ['', ...rodape] : []),
  ].join('\n');
  const corpo = [
    bloco(p(esc(cabecalho), true)),
    tabelaArtigos(enc, totais(enc), { producao }),
    bloco(h2('Entrega') + entregaLinhas.map((x, i) => p(esc(x), i === entregaLinhas.length - 1)).join('')),
    bloco(h2('Cliente'), '20px 40px 0 40px'),
    ficha(clienteHtml),
    rodape.length ? separador() : '',
    rodape.length ? bloco(rodape.map((x, i) => pequeno(esc(x), i === rodape.length - 1)).join(''), '14px 40px 0 40px') : '',
  ].join('');
  const html = documento({
    assunto, preheader: cabecalho, titulo, subtitulo: `Encomenda ${enc.encomenda} · ${dataPT(enc.criada_em)}`, corpo,
    logo: logoDe(env), marca: MARCA, rodape: 'Email automático da loja online. Responder a este email é responder ao cliente.',
  });
  return { assunto, texto, html };
}

/* ---------------------------------------------------------------- os momentos */

const pagamentoTexto = (enc) => `Pagamento: ${metodoPT(enc)} · Stripe: ${(enc.stripe || {}).payment_intent || '—'}`;

const AVISOS = {
  paga: (env, enc, { origem }) => {
    // Um pagamento que chega a uma encomenda já anulada não se festeja com o cliente: a loja é que tem de o devolver.
    if (enc.estado === 'anulada') {
      return {
        cliente: null,
        loja: origem === 'stripe' ? emailLoja(env, enc, {
          assunto: `Pagamento numa encomenda anulada: ${enc.encomenda} — ${eur(enc.total_cents)}`,
          titulo: 'Pagamento numa encomenda anulada',
          cabecalho: `O pagamento da encomenda ${enc.encomenda} (${eur(enc.total_cents)}) entrou depois de a encomenda ser anulada. É preciso devolvê-lo: no painel, na encomenda, «Reembolsar».`,
          rodape: [pagamentoTexto(enc)],
        }) : null,
      };
    }
    if (enc.estado === 'reembolsada') return { cliente: null, loja: null };
    return {
      cliente: emailCliente(env, enc, {
        assunto: `Encomenda paga — ${enc.encomenda}`,
        titulo: 'Encomenda paga',
        frase: 'Recebi o seu pagamento. Obrigada pela encomenda!',
        comEntrega: true,
        comCondicoes: true,
      }),
      // Pela Stripe, a loja tem de saber (fazer, faturar); pelo painel, foi ela que marcou.
      loja: origem === 'stripe' ? emailLoja(env, enc, {
        assunto: `Encomenda paga ${enc.encomenda} — ${eur(enc.total_cents)}`,
        titulo: 'Encomenda paga',
        cabecalho: `Encomenda paga ${enc.encomenda} — ${eur(enc.total_cents)}.`,
        rodape: [pagamentoTexto(enc)],
      }) : null,
    };
  },
  // A referência Multibanco: o pagamento ainda não entrou (o email da Stripe com as instruções fica desligado, para
  // não chegarem dois). Sem email à loja: ela sabe quando pagar.
  multibanco: (env, enc) => ({
    cliente: emailCliente(env, enc, {
      assunto: `Falta pagar: referência Multibanco da encomenda ${enc.encomenda}`,
      titulo: 'Falta pagar',
      frase: 'Para concluir a encomenda, pague a referência Multibanco abaixo. Assim que o pagamento entrar, mando-lhe um email.',
      multibanco: (enc.stripe || {}).multibanco,
    }),
    loja: null,
  }),
  pronta: (env, enc) => ({
    cliente: emailCliente(env, enc, {
      assunto: `A sua encomenda ${enc.encomenda} está pronta`,
      titulo: 'Encomenda pronta',
      frase: 'A sua encomenda está pronta. Combino consigo o dia e a hora por WhatsApp.',
    }),
    loja: null,
  }),
  enviada: (env, enc, { nota }) => ({
    cliente: emailCliente(env, enc, {
      assunto: `A sua encomenda ${enc.encomenda} seguiu pelos CTT`,
      titulo: 'Encomenda enviada',
      frase: `A sua encomenda seguiu pelos CTT para ${moradaDe(enc.cliente || {})}.`,
      nota,
    }),
    loja: null,
  }),
  anulada: (env, enc, { nota }) => ({
    cliente: emailCliente(env, enc, {
      assunto: `A sua encomenda ${enc.encomenda} foi anulada`,
      titulo: 'Encomenda anulada',
      // uma que já estava paga: a pessoa fica a saber do dinheiro, mesmo sem nota
      frase: `A sua encomenda foi anulada.${foiPaga(enc) ? ' Como já estava paga, vou devolver-lhe o valor e mando-lhe um email quando estiver feito.' : ''}`,
      nota,
    }),
    loja: null,
  }),
  reembolsada: (env, enc) => {
    const valor = eur((enc.stripe || {}).reembolsado_cents || enc.total_cents);
    return {
      cliente: emailCliente(env, enc, {
        assunto: `Reembolso feito — encomenda ${enc.encomenda}`,
        titulo: 'Reembolso feito',
        frase: `Devolvi ${valor} ao meio de pagamento que usou. O banco pode demorar alguns dias a mostrá-lo.`,
      }),
      loja: emailLoja(env, enc, {
        assunto: `Reembolso feito: ${enc.encomenda} — ${valor}`,
        titulo: 'Reembolso feito',
        cabecalho: `A Stripe devolveu ${valor} da encomenda ${enc.encomenda} ao cliente.`,
        rodape: [pagamentoTexto(enc)],
      }),
    };
  },
  // Só à loja, com o contacto do cliente: ele ouve-o da Joyce, com o dinheiro devolvido de outra forma.
  reembolso_falhou: (env, enc) => {
    const falhado = ((enc.stripe || {}).reembolsos_falhados || []).at(-1);
    const valor = eur(falhado ? falhado.valor_cents : enc.total_cents);
    return {
      cliente: null,
      loja: emailLoja(env, enc, {
        assunto: `O reembolso falhou: ${enc.encomenda} — ${valor}`,
        titulo: 'O reembolso falhou',
        cabecalho: `O reembolso de ${valor} da encomenda ${enc.encomenda} falhou, e o cliente não recebeu o dinheiro. É preciso devolvê-lo de outra forma, por exemplo por MB WAY.`,
        rodape: [pagamentoTexto(enc)],
      }),
    };
  },
};

export const MOMENTOS = Object.freeze(Object.keys(AVISOS));

/* As mensagens de um momento, sem as mandar (os testes lêem-nas). */
export function mensagens(env, aviso, enc, extras = {}) {
  const f = AVISOS[aviso];
  return f ? f(env, enc, extras) : { cliente: null, loja: null };
}

/* ---------------------------------------------------------------- o envio */

/* Pela Cloudflare (Email Sending, o binding EMAIL). Sem ele, ou sem remetente, não se manda nada e a encomenda fica
   na mesma: 'sem chave' / 'sem remetente' (não são falhas: a Stripe não tem de reentregar por isso). */
/* O «Responder para» só vai quando é outro endereço: igual ao destinatário (a Joyce a encomendar com o email da loja,
   ou o ensaio, onde a loja e o cliente são a mesma caixa) é a marca das burlas, e o filtro manda-o para o Spam
   (o REPLYTO_EQ_TO_ADDR do Rspamd, provado na caixa da Hostinger a 7 dez 2026: igual → Spam, diferente → entrada). */
export const responderPara = (para, responderA) => {
  const r = String(responderA || '').trim();
  return r && r.toLowerCase() !== String(para || '').trim().toLowerCase() ? r : undefined;
};

export async function enviar(env, { para, assunto, texto, html, responderA }) {
  if (!env.EMAIL || typeof env.EMAIL.send !== 'function') { console.log('email não enviado (sem o binding EMAIL):', assunto); return 'sem chave'; }
  const de = remetenteDe(env);
  if (!de.email) { console.error('email não enviado (sem FROM_EMAIL):', assunto); return 'sem remetente'; }
  try {
    await env.EMAIL.send({ from: de, to: para, subject: assunto, text: texto, html, replyTo: responderPara(para, responderA) });
    return 'enviado';
  } catch (e) {
    console.error('a Cloudflare recusou o email', e && e.code, assunto, e && e.message);
    return 'falhou';
  }
}

/* Manda os emails de um momento e diz o que aconteceu a cada um: 'enviado' | 'falhou' | 'sem chave' | 'sem remetente'
   | 'sem email' (o cliente) | 'sem destinatário' (a loja) | 'não se aplica' (o momento não tem esse email) | a razão do
   travão. `extras.so` ({ cliente, loja }): num reenvio, só para os que falharam da outra vez. */
export async function avisar(env, aviso, enc, extras = {}) {
  const email = (enc.cliente || {}).email;
  const loja = lojaDe(env, enc);
  const m = mensagens(env, aviso, enc, extras);
  const so = extras.so || null;
  const [cliente, paraLoja] = await Promise.all([
    (so && !so.cliente) || !m.cliente ? 'não se aplica'
      : !email ? 'sem email'
        : extras.semCliente ? String(extras.semCliente)
          : enviar(env, { para: email, ...m.cliente, responderA: loja || undefined }),
    (so && !so.loja) || !m.loja ? 'não se aplica'
      : !loja ? 'sem destinatário'
        : enviar(env, { para: loja, ...m.loja, responderA: email || undefined }),
  ]);
  return { em: new Date().toISOString(), cliente, loja: paraLoja };
}

export const falhou = (r) => Boolean(r) && (r.cliente === 'falhou' || r.loja === 'falhou');

/* O resultado de um reenvio junto ao do envio anterior: o que já tinha ido fica como estava. */
export function juntarAvisos(antes, depois) {
  if (!antes) return depois;
  return { em: depois.em, cliente: antes.cliente === 'falhou' ? depois.cliente : antes.cliente, loja: antes.loja === 'falhou' ? depois.loja : antes.loja };
}

/* O TRAVÃO DOS EMAILS «FALTA PAGAR». Qualquer pessoa pode encomendar com o email de outra, e o «Falta pagar» leva a
   essa pessoa as velas e os textos que quem encomendou escreveu. Por endereço, no máximo MAX_EMAILS_POR_PAGAR por dia;
   o «Encomenda paga» não tem travão (houve pagamento). Conta-se num objeto durável por endereço (o resumo SHA-256 do
   email, nunca o email); se o contador falhar, o email segue (antes um a mais do que uma referência por mandar). */
export const MAX_EMAILS_POR_PAGAR = 3;
async function resumoDe(texto) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function podeAvisarCliente(env, email) {
  if (!email || !env.CONTADOR) return true;
  try {
    const { ok } = await pedirAoObjecto(env, 'CONTADOR', `email:${await resumoDe(emailCanonico(email))}`, { max: MAX_EMAILS_POR_PAGAR });
    return ok !== false;
  } catch (e) {
    console.error('o contador dos emails falhou (o email segue):', e.message);
    return true;
  }
}
