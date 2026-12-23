/* AS VALIDAÇÕES DO /checkout (docs/ENCOMENDAS.md, §2) e os textos do cliente.
 *
 * O site manda só o que se escolheu (o produto, a cor, o aroma, o texto, as observações e a quantidade de cada linha),
 * a entrega, o meio de pagamento, o código, os dados do cliente e o total que mostrou. O Worker refaz TUDO do seu lado
 * com o loja.json publicado — nunca se cobra o que o browser diz —, e as contas são as do site: src/lib/contas.mjs, a
 * mesma função para os dois. Quando discordam (um preço mudou entretanto), o index.js responde 409.
 *
 * Tudo em CÊNTIMOS INTEIROS: 0.1 + 0.2 !== 0.3 em vírgula flutuante.
 *
 * As frases das recusas vão tal e qual para o site, no tratamento dele (você), com o `campo` que o formulário conhece
 * (nome, email, telefone, nif, morada, codigoPostal, localidade, codigo, entrega, pagamento). Uma recusa de uma linha
 * do cesto leva `campo: "linhas"` e `linha` (a posição, a contar do 0), e a frase diz o nome da vela e o que fazer.
 */

import { contas, cents } from '../../src/lib/contas.mjs';
import { eObjecto, temProprio, produtoDe, entregaDe, nomeDaCor, nomeDoAroma } from './catalogo.js';

export const MAX_LINHAS = 50;
export const MAX_QTD = 500;
export const MAX_TEXTO = 40;          // quando o produto tem texto sem `max`
export const MAX_OBS = 300;
export const MAX_NOME = 120;
export const MAX_MORADA = 200;
export const MAX_LOCALIDADE = 80;
export const MAX_EMAIL = 160;

/* Os ids de `pagamentos` no loja.json → o meio na Stripe (payment_method_types). */
export const METODO_STRIPE = Object.freeze({ mbway: 'mb_way', multibanco: 'multibanco', cartao: 'card' });

/* ---------------------------------------------------------------- a data de Lisboa
   O dia de hoje em Lisboa («AAAA-MM-DD»), para o id da encomenda, e a hora de Lisboa, para a data dos emails: o
   Worker corre em UTC, e uma encomenda feita à meia-noite e meia de Lisboa, no verão, já é do dia seguinte. Faz-se à
   mão, sem o Intl (o Intl.DateTimeFormat com timeZone custa ~10 ms de CPU a frio num Worker). A regra é a da UE: hora
   de verão (UTC+1) da 01:00 UTC do último domingo de março à 01:00 UTC do último domingo de outubro. */
const HORA = 3600 * 1000;
const DIA = 24 * HORA;
function ultimoDomingo(ano, mes) {   // mes de 0 a 11 → a meia-noite UTC do último domingo
  const ultimoDia = Date.UTC(ano, mes + 1, 0);
  return ultimoDia - new Date(ultimoDia).getUTCDay() * DIA;
}
/* O instante na hora de Lisboa, como um Date «em UTC» (ler com getUTC…). */
export function horaDeLisboa(d = new Date()) {
  const ms = d instanceof Date ? d.getTime() : new Date(d).getTime();
  const ano = new Date(ms).getUTCFullYear();
  const verao = ms >= ultimoDomingo(ano, 2) + HORA && ms < ultimoDomingo(ano, 9) + HORA;
  return new Date(ms + (verao ? HORA : 0));
}
export const hojeLisboa = (d = new Date()) => horaDeLisboa(d).toISOString().slice(0, 10);

/* ---------------------------------------------------------------- os textos do cliente */

const ZWNJ = String.fromCodePoint(0x200c);
const ZWJ = String.fromCodePoint(0x200d);
const soJuntores = (s) => [...s].every((c) => c === ZWNJ || c === ZWJ || /\s/.test(c));

/* Corta ao tamanho (em unidades de UTF-16, as do .length e do maxlength do browser) sem partir um emoji ao meio. */
export function cortar(v, max) {
  const s = String(v == null ? '' : v);
  if (s.length <= max) return s;
  const c = s.charCodeAt(max - 1);
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? max - 1 : max);
}

/* Limpa um texto do cliente (como na Franja Kids). Os caracteres de controlo (Cc) passam a espaço e os de formatação
   (Cf: os espaços de largura zero, as marcas de direção, o BOM, o hífen suave) saem: um nome só de invisíveis passava
   num trim(). Ficam os juntores U+200C e U+200D, que compõem emojis, mas um texto SÓ de juntores fica vazio. Junta os
   espaços (com `linhas`, guarda as mudanças de linha, com uma linha em branco seguida no máximo) e corta ao tamanho.
   Só texto (ou um número): um objeto ou uma lista ficam vazios. */
export function limpar(v, max = Infinity, { linhas = false } = {}) {
  if (typeof v !== 'string' && typeof v !== 'number') v = '';
  let s = String(v)
    .replace(/\r\n?/g, '\n')
    .replace(/\p{Cc}/gu, (c) => (linhas && c === '\n' ? c : ' '))
    .replace(/\p{Cf}/gu, (c) => (c === ZWNJ || c === ZWJ ? c : ''));
  s = linhas ? s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  s = s.trim();
  if (soJuntores(s)) return '';
  return cortar(s, max).trim();
}

/* ---------------------------------------------------------------- os dados que se conferem */

export const RE_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const emailValido = (v) => typeof v === 'string' && v.length <= MAX_EMAIL && RE_EMAIL.test(v);

/* O NIF português: 9 algarismos, o primeiro de 1 a 9, e o último é o de controlo (módulo 11). */
export function nifValido(nif) {
  const s = String(nif ?? '').replace(/\s/g, '');
  if (!/^[1-9][0-9]{8}$/.test(s)) return false;
  let soma = 0;
  for (let i = 0; i < 8; i++) soma += Number(s[i]) * (9 - i);
  const resto = soma % 11;
  return (resto < 2 ? 0 : 11 - resto) === Number(s[8]);
}

/* De 9 a 15 algarismos, e só algarismos, «+» e espaços (o pattern do campo no site: [0-9 +]{9,16}). */
export const telefoneValido = (t) => {
  const s = String(t ?? '');
  const d = s.replace(/\D/g, '');
  return /^[+\d ]+$/.test(s) && d.length >= 9 && d.length <= 15;
};

/* O email como se guarda a reserva do código (codigo:<email>): em minúsculas, sem a etiqueta depois do «+» e, no Gmail,
   sem pontos (o Gmail ignora-os: ana.silva+x@gmail.com e anasilva@gmail.com são a mesma caixa). Assim o código da
   primeira encomenda não se repete com o mesmo email escrito de outra maneira. */
const GMAIL = new Set(['gmail.com', 'googlemail.com']);
export function emailCanonico(email) {
  const e = String(email ?? '').trim().toLowerCase();
  const i = e.lastIndexOf('@');
  if (i < 1) return e;
  let local = e.slice(0, i);
  let dominio = e.slice(i + 1);
  const mais = local.indexOf('+');
  if (mais > 0) local = local.slice(0, mais);
  if (GMAIL.has(dominio)) { local = local.replace(/\./g, ''); dominio = 'gmail.com'; }
  return `${local}@${dominio}`;
}

/* ---------------------------------------------------------------- as recusas */

/* Um pedido recusado: a frase vai tal e qual para o site; `campo` diz o campo do formulário a marcar, e `linha` a
   linha do cesto (só com campo «linhas»). */
export class ErroDoPedido extends Error {
  constructor(mensagem, { campo = null, linha = null, status = 400 } = {}) {
    super(mensagem);
    this.name = 'ErroDoPedido';
    this.campo = campo;
    this.linha = linha;
    this.status = status;
  }

  get corpo() {
    return { erro: this.message, ...(this.campo ? { campo: this.campo } : {}), ...(Number.isInteger(this.linha) ? { linha: this.linha } : {}) };
  }
}

/* ---------------------------------------------------------------- as linhas do cesto */

/* O valor de uma escolha (a cor, o aroma): '' quando não vem; null quando vem com outra coisa que não texto. */
const valorDaEscolha = (v) => (v === undefined || v === null ? '' : typeof v === 'string' ? v.trim() : null);

/* Uma linha do cesto, conferida com o produto do loja.json. → a linha com o preço, as escolhas por extenso e se é
   personalizada; lança ErroDoPedido com campo «linhas» e a posição. */
function validarLinha(loja, l, i) {
  const recusa = (mensagem) => new ErroDoPedido(mensagem, { campo: 'linhas', linha: i });
  if (!eObjecto(l) || typeof l.produto !== 'string' || !l.produto) throw recusa('Uma das velas do cesto não se reconhece: tire-a do cesto e junte-a outra vez.');
  const p = produtoDe(loja, l.produto);
  if (!p) throw recusa('Uma das velas do cesto já não se vende no site: tire-a do cesto para continuar.');
  const nome = typeof p.nome === 'string' && p.nome.trim() ? p.nome.trim() : p.id;
  if (typeof p.preco !== 'number' || !Number.isFinite(p.preco) || p.preco < 0) throw recusa(`«${nome}» já não se vende no site: tire-a do cesto para continuar.`);

  const minimo = Number.isInteger(p.minimo) && p.minimo > 1 ? p.minimo : 1;
  if (!Number.isInteger(l.qtd) || l.qtd < minimo || l.qtd > MAX_QTD) throw recusa(`A quantidade de «${nome}» vai de ${minimo} a ${MAX_QTD}: mude-a no cesto.`);

  // A cor e o aroma: com uma lista no produto, um dela (sem escolha por omissão); sem lista, nada.
  const escolha = (valor, lista, { falta, mudou, semEscolha }) => {
    const v = valorDaEscolha(valor);
    const opcoes = Array.isArray(lista) ? lista.filter((x) => typeof x === 'string' && x) : [];
    if (!opcoes.length) { if (v !== '') throw recusa(semEscolha); return ''; }
    if (v === '') throw recusa(falta);
    if (v === null || !opcoes.includes(v)) throw recusa(mudou);
    return v;
  };
  const cor = escolha(l.cor, p.cores, {
    falta: `Falta a cor de «${nome}»: tire-a do cesto e junte-a outra vez.`,
    mudou: `A cor escolhida para «${nome}» já não está disponível: tire-a do cesto e junte-a outra vez.`,
    semEscolha: `«${nome}» já não tem escolha de cor: tire-a do cesto e junte-a outra vez.`,
  });
  const aroma = escolha(l.aroma, p.aromas, {
    falta: `Falta o aroma de «${nome}»: tire-a do cesto e junte-a outra vez.`,
    mudou: `O aroma escolhido para «${nome}» já não está disponível: tire-a do cesto e junte-a outra vez.`,
    semEscolha: `«${nome}» já não tem escolha de aroma: tire-a do cesto e junte-a outra vez.`,
  });

  // O texto (o nome ou a frase da vela): limpo e só depois medido, como o maxlength do browser (em UTF-16).
  const texto = limpar(l.texto);
  const t = eObjecto(p.texto) ? p.texto : null;
  if (!t) {
    if (texto) throw recusa(`«${nome}» já não leva texto: tire-a do cesto e junte-a outra vez.`);
  } else {
    const max = Number.isInteger(t.max) && t.max > 0 ? t.max : MAX_TEXTO;
    const rotulo = typeof t.rotulo === 'string' && t.rotulo.trim() ? t.rotulo.trim() : 'o texto';
    if (!texto && t.obrigatorio === true) throw recusa(`Falta o texto de «${nome}» (${rotulo}): tire-a do cesto e junte-a outra vez.`);
    if (texto.length > max) throw recusa(`O texto de «${nome}» tem mais de ${max} caracteres: tire-a do cesto e junte-a outra vez com um texto mais curto.`);
    // o máximo de palavras (texto.palavras; a Joyce, 9 dez 2026): o que está entre espaços, como a ficha as conta
    const palavras = Number.isInteger(t.palavras) && t.palavras > 0 ? t.palavras : 0;
    if (palavras && texto.split(/\s+/).filter(Boolean).length > palavras) throw recusa(`O texto de «${nome}» tem mais de ${palavras} palavra${palavras === 1 ? '' : 's'}: tire-a do cesto e junte-a outra vez com um texto mais curto.`);
  }

  const obs = limpar(l.obs, Infinity, { linhas: true });
  if (obs && p.obs === false) throw recusa(`«${nome}» já não leva observações: tire-a do cesto e junte-a outra vez.`);
  if (obs.length > MAX_OBS) throw recusa(`As observações de «${nome}» têm mais de ${MAX_OBS} caracteres: tire-a do cesto e junte-a outra vez com menos texto.`);

  const corNome = cor ? nomeDaCor(loja, cor) : '';
  const aromaNome = aroma ? nomeDoAroma(loja, aroma) : '';
  return {
    produto: p.id,
    nome,
    qtd: l.qtd,
    cor,
    aroma,
    texto,
    obs,
    // o texto entre aspas, a cor e o aroma por extenso (§3 e §4): é o que se mostra e o que foi pago
    escolhas: [texto ? `«${texto}»` : '', corNome, aromaNome].filter(Boolean),
    /* Personalizada (sem livre resolução, §6): um produto personalizado com o texto escrito. Um produto que só
       tem o texto opcional e veio sem ele é uma vela como as outras; um personalizado sem campo de texto (feito à
       medida) conta como personalizado. */
    personalizado: p.personalizado === true && (!t || texto !== ''),
    preco: p.preco,
    unidade_cents: cents(p.preco),
  };
}

export function validarLinhas(loja, linhas) {
  if (!Array.isArray(linhas) || !linhas.length) throw new ErroDoPedido('O cesto está vazio.', { campo: 'linhas' });
  if (linhas.length > MAX_LINHAS) throw new ErroDoPedido(`O cesto tem mais de ${MAX_LINHAS} linhas: divida a encomenda em duas.`, { campo: 'linhas' });
  return linhas.map((l, i) => validarLinha(loja, l, i));
}

/* ---------------------------------------------------------------- o cliente */

const RE_CP = /^(\d{4})\s*-?\s*(\d{3})$/;          // 2735-000, 2735 000 ou 2735000 → 2735-000

/* Os dados do cliente, limpos e conferidos. Acima dos limites recusa-se em vez de cortar (o site não deixa escrever
   mais). O NIF fica ausente quando vem vazio; a morada só com uma entrega que a leve (na recolha ignora-se e não se
   grava). */
export function validarCliente(bruto, entrega) {
  const b = eObjecto(bruto) ? bruto : {};
  const nome = limpar(b.nome);
  if (!nome) throw new ErroDoPedido('Escreva o seu nome.', { campo: 'nome' });
  if (nome.length > MAX_NOME) throw new ErroDoPedido(`Escreva o nome em ${MAX_NOME} caracteres, no máximo.`, { campo: 'nome' });
  // Sem cortar antes de conferir: um email comprido de mais, cortado, podia passar a ser outro.
  const email = limpar(b.email).toLowerCase();
  if (!emailValido(email)) throw new ErroDoPedido('Escreva um email como nome@exemplo.pt.', { campo: 'email' });
  const telefone = limpar(b.telefone);
  if (!telefoneValido(telefone)) throw new ErroDoPedido('Escreva o telemóvel com 9 algarismos.', { campo: 'telefone' });
  const c = { nome, email, telefone };
  const nif = limpar(b.nif).replace(/\s/g, '');
  if (nif) {
    if (!nifValido(nif)) throw new ErroDoPedido('O NIF não está certo. Confirme-o ou deixe-o em branco.', { campo: 'nif' });
    c.nif = nif;
  }
  if (entrega.morada !== true) return c;

  const morada = limpar(b.morada);
  if (!morada) throw new ErroDoPedido('Escreva a morada.', { campo: 'morada' });
  if (morada.length > MAX_MORADA) throw new ErroDoPedido(`Escreva a morada em ${MAX_MORADA} caracteres, no máximo.`, { campo: 'morada' });
  const m = RE_CP.exec(limpar(b.codigoPostal));
  if (!m) throw new ErroDoPedido('Escreva o código postal como 2735-000.', { campo: 'codigoPostal' });
  const codigoPostal = `${m[1]}-${m[2]}`;
  // Os códigos da Madeira e dos Açores começam por 9: têm outros portes (Joyce, 23 dez 2026).
  const dasIlhas = codigoPostal.startsWith('9');
  if (entrega.id === 'ctt' && dasIlhas) {
    throw new ErroDoPedido('Este código postal é da Madeira ou dos Açores: escolha o envio para as ilhas.', { campo: 'codigoPostal' });
  }
  if (entrega.id === 'ctt' && !/^[1-8]/.test(codigoPostal)) {
    throw new ErroDoPedido('O envio por CTT é só para Portugal continental: o código postal começa por 1 a 8.', { campo: 'codigoPostal' });
  }
  if (entrega.id === 'ctt-ilhas' && !dasIlhas) {
    throw new ErroDoPedido('O envio para as ilhas é para a Madeira e os Açores: o código postal começa por 9.', { campo: 'codigoPostal' });
  }
  const localidade = limpar(b.localidade);
  if (!localidade) throw new ErroDoPedido('Escreva a localidade.', { campo: 'localidade' });
  if (localidade.length > MAX_LOCALIDADE) throw new ErroDoPedido(`Escreva a localidade em ${MAX_LOCALIDADE} caracteres, no máximo.`, { campo: 'localidade' });
  return { ...c, morada, codigoPostal, localidade };
}

/* ---------------------------------------------------------------- o código */

/* O código de desconto: opcional, sem distinguir maiúsculas. → true se é o `desconto.codigo` do loja.json, false se
   não veio; outro código (ou um loja.json sem código) é 400 «Este código não existe.». Se é a primeira encomenda do
   email, vê-se depois, ao reservar (codigo.js). */
export function codigoPedido(valor, loja) {
  const pedido = limpar(valor);
  if (!pedido) return false;
  const certo = eObjecto(loja.desconto) && typeof loja.desconto.codigo === 'string' ? loja.desconto.codigo.trim() : '';
  if (!certo || pedido.toLowerCase() !== certo.toLowerCase()) throw new ErroDoPedido('Este código não existe.', { campo: 'codigo' });
  return true;
}

/* ---------------------------------------------------------------- o pedido inteiro */

/* O pedido do /checkout: as linhas, a entrega, o meio de pagamento, o cliente, o código e as contas (contas.mjs, a
   mesma função do site). Lança ErroDoPedido com a frase para o site. O total que o site mostrou compara-se no
   index.js (409), depois de tudo o resto estar certo. */
export function validarPedido(corpo, loja) {
  if (!eObjecto(corpo)) throw new ErroDoPedido('Pedido inválido.');
  const linhas = validarLinhas(loja, corpo.linhas);
  const entrega = entregaDe(loja, corpo.entrega);
  if (!entrega) throw new ErroDoPedido('Escolha a entrega.', { campo: 'entrega' });
  const pagamento = typeof corpo.pagamento === 'string' && loja.pagamentos.includes(corpo.pagamento) && temProprio(METODO_STRIPE, corpo.pagamento) ? corpo.pagamento : null;
  if (!pagamento) throw new ErroDoPedido('Escolha a forma de pagamento.', { campo: 'pagamento' });
  const cliente = validarCliente(corpo.cliente, entrega);
  const comCodigo = codigoPedido(corpo.codigo, loja);
  if (!Number.isInteger(corpo.total_cents)) throw new ErroDoPedido('Pedido inválido: falta o total.');
  // Os escalões que não são objetos ficam de fora: o contas.mjs leria `e.min` de um null e rebentava.
  const lojaDasContas = { ...loja, quantidade: (Array.isArray(loja.quantidade) ? loja.quantidade : []).filter(eObjecto) };
  const c = contas({ linhas: linhas.map((l) => ({ preco: l.preco, qtd: l.qtd })), loja: lojaDasContas, entrega, codigo: comCodigo });
  return { linhas, entrega, pagamento, cliente, comCodigo, contas: c };
}
