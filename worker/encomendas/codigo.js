/* O CÓDIGO DA PRIMEIRA ENCOMENDA (PRIMEIRA5; docs/ENCOMENDAS.md, §2): só para a primeira encomenda de cada email.
 *
 * Vive num objeto durável por email (objecto.js, Codigos), nunca no KV: ler-mudar-gravar no KV deixava dois
 * separadores, ao mesmo tempo, levarem os dois o código.
 *   · Reserva-se no /checkout, ao abrir a página da Stripe, e só quando o código conta (é maior do que o desconto de
 *     quantidade: num empate, ou com o de quantidade maior, o código não se usa e não se reserva).
 *   · Recusa-se (400 «Este código é só para a primeira encomenda.») se o email já tem uma encomenda paga, ou outra
 *     pendente com o código.
 *   · Liberta-se quando a encomenda que o tem fecha sem pagamento: expira, falha, a pessoa desiste ou a loja anula.
 *   · Fica de vez quando ela é paga. Qualquer encomenda paga do email (com ou sem código) também o fecha.
 * O nome do objeto é codigo:<email>, com o email como validar.js/emailCanonico o escreve.
 */

import { pedirAoObjecto } from './objecto.js';
import { emailCanonico } from './validar.js';
import { lerEncomenda, foiPaga, usaCodigo, agoraISO } from './encomenda.js';

export const nomeDoCodigo = (email) => `codigo:${emailCanonico(email)}`;

/* As encomendas fechadas sem pagamento: a reserva delas já não conta. */
const FECHADAS = Object.freeze(['expirou', 'falhou', 'anulada']);
/* Uma reserva cuja encomenda nunca se gravou (o /checkout caiu a meio) deixa de contar ao fim disto. Antes, a encomenda
   pode estar a gravar-se agora mesmo (o outro separador). */
export const PRAZO_SEM_ENCOMENDA_MS = 10 * 60 * 1000;

/* Reserva o código para a encomenda `id`. → { ok: true } ou { ok: false, motivo } (é a recusa do §2). Lança se o
   objeto não responder (o /checkout responde 503). */
export async function reservarCodigo(env, email, id, agora = new Date()) {
  const nome = nomeDoCodigo(email);
  const em = agora.toISOString();
  const r = await pedirAoObjecto(env, 'CODIGOS', nome, { op: 'reservar', encomenda: id, em });
  if (r.ok || r.motivo !== 'reservado' || !r.reserva) return r;
  // Outra encomenda tem a reserva: conta ainda?
  const outra = await lerEncomenda(env, r.reserva.encomenda);
  const jaNaoConta = outra
    ? FECHADAS.includes(outra.estado) && !foiPaga(outra)
    : agora.getTime() - Date.parse(r.reserva.em) > PRAZO_SEM_ENCOMENDA_MS;
  if (!jaNaoConta) return r;
  // O objeto só a troca se a reserva ainda for dessa (outro pedido pode ter passado entretanto).
  return pedirAoObjecto(env, 'CODIGOS', nome, { op: 'reservar', encomenda: id, em, substituir: r.reserva.encomenda });
}

/* Liberta a reserva de uma encomenda que não chegou a existir (o /checkout falhou depois de reservar). Sem erros: se
   falhar, a reserva deixa de contar ao fim de PRAZO_SEM_ENCOMENDA_MS. */
export async function libertarCodigo(env, email, id) {
  try {
    await pedirAoObjecto(env, 'CODIGOS', nomeDoCodigo(email), { op: 'libertar', encomenda: id });
  } catch (e) {
    console.error('reserva do código por libertar', id, e.message);
  }
}

/* Acerta o código com o estado da encomenda, depois de ela mudar: paga → fica de vez (e o email passa a ter uma
   encomenda paga); fechada sem pagamento → liberta-se. Pode repetir-se. → true se ficou certo, false se o objeto não
   respondeu (o webhook pede então à Stripe que reentregue). */
export async function acertarCodigo(env, enc) {
  const email = enc && enc.cliente && enc.cliente.email;
  if (!email) return true;
  try {
    if (foiPaga(enc)) {
      await pedirAoObjecto(env, 'CODIGOS', nomeDoCodigo(email), { op: 'pagou', encomenda: enc.encomenda, comCodigo: usaCodigo(enc), em: agoraISO() });
    } else if (usaCodigo(enc) && FECHADAS.includes(enc.estado)) {
      await pedirAoObjecto(env, 'CODIGOS', nomeDoCodigo(email), { op: 'libertar', encomenda: enc.encomenda });
    }
    return true;
  } catch (e) {
    console.error('CÓDIGO POR ACERTAR', enc.encomenda, e.message);
    return false;
  }
}
