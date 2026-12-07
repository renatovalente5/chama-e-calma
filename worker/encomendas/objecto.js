/* OS OBJETOS DURÁVEIS (os da Franja Kids, e o dos códigos).
 *
 * PORQUÊ: o KV é eventualmente consistente. Lida noutro sítio do mundo, uma encomenda pode vir com até 60 s de atraso,
 * e ler-mudar-gravar sobre isso perdia escritas (uma nota do painel logo a seguir ao pagamento voltava a pôr «pendente»
 * por cima do «paga»; um «expired» que chega um segundo depois de a loja anular gravava «expirou» por cima).
 *
 * ENCOMENDA: um objeto por encomenda (o nome é o id, na jurisdição da UE). A verdade é dele, e lê-se sempre a de agora.
 * Cada escrita leva a versão que leu (`versao`); se outra passou entretanto, o objeto recusa (conflito) e quem escreve
 * volta a ler e a fazer (encomenda.js, alterarEncomenda). O KV fica com uma cópia de cada versão, escrita AQUI DENTRO
 * e pela ordem das versões: é dela que se faz a lista do painel. Apaga-se sozinho TTL_ENCOMENDA depois da última
 * escrita (o mesmo prazo do KV: 400 dias).
 *
 * CONTADOR: quantos emails «Falta pagar» recebeu um endereço hoje — o travão para ninguém usar a loja para mandar
 * emails a quem quiser (email.js).
 *
 * CODIGOS: um objeto por email (codigo:<email>; validar.js, emailCanonico) com a reserva do código da primeira
 * encomenda e as encomendas pagas desse email (codigo.js diz quando se reserva, se liberta e fica de vez). Tudo num
 * passo só lá dentro: dois separadores a pagar ao mesmo tempo com o mesmo email não levam os dois o código. */

import { chaveKV, metadadosDe, TTL_ENCOMENDA } from './encomenda.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

/* A cópia no KV de uma versão da encomenda (com os metadados da lista do painel). */
export async function espelhar(env, enc) {
  await env.ORDERS.put(chaveKV(enc.encomenda), JSON.stringify(enc), { expirationTtl: TTL_ENCOMENDA, metadata: metadadosDe(enc) });
}

export class Encomenda {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    let corpo;
    try { corpo = await request.json(); } catch { return json({ erro: 'pedido' }, 400); }
    const s = this.ctx.storage;
    if (corpo.op === 'ler') return json({ enc: (await s.get('enc')) ?? null });
    if (corpo.op !== 'gravar' || !corpo.enc || typeof corpo.enc !== 'object') return json({ erro: 'operação' }, 400);
    /* Conferir a versão, gravar e copiar para o KV são um passo só: nenhum outro pedido entra a meio (sem isto, a cópia
       de uma versão antiga podia chegar ao KV depois da nova). */
    let resposta;
    await this.ctx.blockConcurrencyWhile(async () => {
      const actual = (await s.get('enc')) ?? null;
      const agora = actual ? Number(actual.versao) || 0 : 0;
      if ((Number(corpo.versao) || 0) !== agora) { resposta = { conflito: true, enc: actual }; return; }
      const novo = { ...corpo.enc, versao: agora + 1 };
      await s.put('enc', novo);
      await s.setAlarm(Date.now() + TTL_ENCOMENDA * 1000);
      let kv = true;
      try { await espelhar(this.env, novo); } catch (e) { kv = false; console.error('CÓPIA NO KV POR GRAVAR', novo.encomenda, e.message); }
      resposta = { enc: novo, kv };
    });
    return json(resposta);
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

/* Quantos se contaram hoje (o dia UTC) com este nome, e conta mais um se ainda não chegou ao `max`. → { ok, n } */
export class Contador {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(request) {
    let corpo;
    try { corpo = await request.json(); } catch { return json({ erro: 'pedido' }, 400); }
    const max = Number(corpo.max) || 0;
    const dia = new Date().toISOString().slice(0, 10);
    let resposta;
    await this.ctx.blockConcurrencyWhile(async () => {
      const c = (await this.ctx.storage.get('c')) ?? { dia, n: 0 };
      const n = c.dia === dia ? c.n : 0;
      if (n >= max) { resposta = { ok: false, n }; return; }
      await this.ctx.storage.put('c', { dia, n: n + 1 });
      await this.ctx.storage.setAlarm(Date.now() + 2 * 86400 * 1000);
      resposta = { ok: true, n: n + 1 };
    });
    return json(resposta);
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

/* O CÓDIGO DA PRIMEIRA ENCOMENDA, por email. Guarda { reserva, usado, pagas }:
 *   reserva  { encomenda, em }  a encomenda pendente que tem o código agora (uma de cada vez);
 *   usado    { encomenda, em }  a encomenda paga que o usou (fica de vez);
 *   pagas    [id…]              as encomendas pagas deste email, com ou sem código.
 * Operações (cada uma num passo só):
 *   ler                                   → { estado }
 *   reservar { encomenda, em, substituir? } → { ok: true } | { ok: false, motivo: 'paga' | 'usado' | 'reservado', reserva? }
 *       Com outra encomenda na reserva, só a tira quem disser qual é (`substituir`): o Worker decide se ela já não
 *       conta (fechada sem pagar, ou nunca gravada) e o objeto confere que é ainda a mesma.
 *   libertar { encomenda }                → { ok } (só se a reserva for desta encomenda)
 *   pagou    { encomenda, comCodigo, em } → { ok } (junta-a às pagas; com o código, fica usado)
 * Sem nada guardado, o objeto apaga-se: um email que reservou e desistiu não fica em lado nenhum. As pagas ficam (é
 * por elas que se sabe que já não é a primeira encomenda). */
const VAZIO = Object.freeze({ reserva: null, usado: null, pagas: [] });

export class Codigos {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(request) {
    let corpo;
    try { corpo = await request.json(); } catch { return json({ erro: 'pedido' }, 400); }
    const s = this.ctx.storage;
    if (corpo.op === 'ler') return json({ estado: (await s.get('estado')) ?? VAZIO });
    const id = typeof corpo.encomenda === 'string' ? corpo.encomenda : '';
    if (!id || !['reservar', 'libertar', 'pagou'].includes(corpo.op)) return json({ erro: 'operação' }, 400);
    const em = typeof corpo.em === 'string' ? corpo.em : new Date().toISOString();
    let resposta;
    await this.ctx.blockConcurrencyWhile(async () => {
      const e = (await s.get('estado')) ?? { ...VAZIO, pagas: [] };
      if (corpo.op === 'reservar') {
        if (e.pagas.length) { resposta = { ok: false, motivo: 'paga' }; return; }
        if (e.usado) { resposta = { ok: false, motivo: 'usado' }; return; }
        if (e.reserva && e.reserva.encomenda !== id && corpo.substituir !== e.reserva.encomenda) {
          resposta = { ok: false, motivo: 'reservado', reserva: e.reserva };
          return;
        }
        if (!e.reserva || e.reserva.encomenda !== id) e.reserva = { encomenda: id, em };
      } else if (corpo.op === 'libertar') {
        if (e.reserva && e.reserva.encomenda === id) e.reserva = null;
      } else {
        if (!e.pagas.includes(id)) e.pagas.push(id);
        if (corpo.comCodigo === true && !e.usado) e.usado = { encomenda: id, em };
        if (e.reserva && e.reserva.encomenda === id) e.reserva = null;
      }
      if (!e.reserva && !e.usado && !e.pagas.length) await s.deleteAll();
      else await s.put('estado', e);
      resposta = { ok: true };
    });
    return json(resposta);
  }
}

/* O objeto de um nome, na jurisdição da UE (os dados pessoais ficam na UE). O workerd local (o wrangler dev) não tem
   jurisdições: só aí (ENCOMENDAS_LOCAL=1, nunca no wrangler.toml) vai sem ela. Em produção, uma recusa rebenta: nunca
   cai para fora da UE. */
export function objecto(env, binding, nome) {
  const ns = env[binding];
  if (!ns) throw new Error(`sem a ligação ${binding}`);
  let eu;
  try {
    eu = ns.jurisdiction('eu');
  } catch (e) {
    if (env.ENCOMENDAS_LOCAL !== '1') throw e;
    return ns.get(ns.idFromName(nome));
  }
  return eu.get(eu.idFromName(nome));
}

export async function pedirAoObjecto(env, binding, nome, corpo) {
  const r = await objecto(env, binding, nome).fetch('https://objecto.interno/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`o objeto ${binding} respondeu ${r.status}`);
  return r.json();
}
