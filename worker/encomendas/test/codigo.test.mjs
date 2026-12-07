/* O código da primeira encomenda (PRIMEIRA5; docs/ENCOMENDAS.md, §2): reserva-se pelo email ao abrir a sessão, num
   objeto por email (nunca ler-mudar-gravar no KV); dois separadores ao mesmo tempo não o levam os dois; liberta-se
   quando a encomenda expira, falha, a pessoa desiste ou a loja a anula antes de pagar; fica de vez quando ela paga; e
   um email com uma encomenda paga (com ou sem código) já não o usa. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { alterarEncomenda, mudarEstado } from '../encomenda.js';
import { reservarCodigo, nomeDoCodigo, PRAZO_SEM_ENCOMENDA_MS } from '../codigo.js';
import { envFalso, redeFalsa, pedir, webhook, bearer, registar, pedidoValido, pedidoComCodigo, clienteValido, lerDoObjecto, eventoDaSessao } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const SO_PRIMEIRA = { erro: 'Este código é só para a primeira encomenda.', campo: 'codigo' };
const comCodigo = (email = 'ana.sousa@exemplo.pt', sobre = {}) => pedidoComCodigo({ cliente: clienteValido({ email }), ...sobre });
const checkout = (env, pedido) => pedir(worker, env, 'POST', '/checkout', { corpo: pedido });

/* O que o objeto do código guarda para um email. */
async function estadoDoCodigo(env, email) {
  const r = await env.CODIGOS.get(nomeDoCodigo(email)).fetch('https://objecto.interno/', { method: 'POST', body: JSON.stringify({ op: 'ler' }) });
  return (await r.json()).estado;
}

test('dois separadores ao mesmo tempo, com o mesmo email e o código: só um o leva; o outro ouve a frase do contrato', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const [a, b] = await Promise.all([checkout(env, comCodigo()), checkout(env, comCodigo())]);
  const estados = [a.status, b.status].sort();
  assert.deepEqual(estados, [200, 400]);
  const recusado = a.status === 400 ? a : b;
  const aceite = a.status === 200 ? a : b;
  assert.deepEqual(recusado.json, SO_PRIMEIRA);
  assert.equal(rede.stripe.sessoes.size, 1, 'o recusado não abre a Stripe');
  const e = await estadoDoCodigo(env, 'ana.sousa@exemplo.pt');
  assert.equal(e.reserva.encomenda, aceite.json.encomenda);
  // e dez ao mesmo tempo: só um
  const env2 = envFalso();
  const dez = await Promise.all(Array.from({ length: 10 }, () => checkout(env2, comCodigo('rui@exemplo.pt'))));
  assert.equal(dez.filter((x) => x.status === 200).length, 1);
  assert.ok(dez.filter((x) => x.status === 400).every((x) => x.json.erro === SO_PRIMEIRA.erro));
});

test('uma pendente com o código recusa a segunda; sem o código, a segunda passa (o código não se mete)', async () => {
  rede = redeFalsa();
  const env = envFalso();
  await registar(worker, env, comCodigo());
  assert.deepEqual((await checkout(env, comCodigo())).json, SO_PRIMEIRA);
  assert.equal((await checkout(env, pedidoValido())).status, 200, 'sem código, encomenda-se à vontade');
  // o mesmo email escrito de outra maneira é o mesmo email
  assert.deepEqual((await checkout(env, comCodigo('ANA.SOUSA+outra@Exemplo.pt'))).json, SO_PRIMEIRA);
  // outro email não tem nada com isto
  assert.equal((await checkout(env, comCodigo('outra.pessoa@exemplo.pt'))).status, 200);
});

test('liberta-se quando a sessão expira (webhook), quando o pagamento falha, quando a pessoa desiste e quando a loja anula antes de pagar', async () => {
  rede = redeFalsa();
  const env = envFalso();
  // expira
  let x = await registar(worker, env, comCodigo());
  assert.equal((await webhook(worker, env, eventoDaSessao('expired', x.encomenda, x.sessao))).status, 200);
  assert.equal((await lerDoObjecto(env, x.encomenda)).estado, 'expirou');
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva, null);
  // falha (o Multibanco que não se pagou)
  x = await registar(worker, env, comCodigo());
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_falha' });
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { pi: 'pi_falha', metodo: 'multibanco' }));
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva.encomenda, x.encomenda, 'com a referência por pagar, ainda conta');
  await webhook(worker, env, eventoDaSessao('async_payment_failed', x.encomenda, x.sessao, { pi: 'pi_falha', metodo: 'multibanco' }));
  assert.equal((await lerDoObjecto(env, x.encomenda)).estado, 'falhou');
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva, null);
  // desiste
  x = await registar(worker, env, comCodigo());
  const d = await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } });
  assert.deepEqual(d.json, { estado: 'expirou' });
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva, null);
  // a loja anula (antes de pagar)
  x = await registar(worker, env, comCodigo());
  const a = await pedir(worker, env, 'POST', `/painel/encomendas/${x.encomenda}/estado`, { corpo: { estado: 'anulada', por: 'joyce@painel' }, cabecalhos: bearer() });
  assert.equal(a.status, 200, a.texto);
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva, null);
  // e no fim o código ainda vale: ninguém pagou
  assert.equal((await checkout(env, comCodigo())).status, 200);
});

test('fica de vez quando a encomenda paga; e um email com uma encomenda PAGA (mesmo sem código) já não o usa', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env, comCodigo());
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  assert.equal((await lerDoObjecto(env, x.encomenda)).estado, 'paga');
  const e = await estadoDoCodigo(env, 'ana.sousa@exemplo.pt');
  assert.equal(e.usado.encomenda, x.encomenda);
  assert.deepEqual(e.pagas, [x.encomenda]);
  assert.equal(e.reserva, null);
  assert.deepEqual((await checkout(env, comCodigo())).json, SO_PRIMEIRA);
  // uma anulação depois de paga não devolve o código
  await pedir(worker, env, 'POST', `/painel/encomendas/${x.encomenda}/estado`, { corpo: { estado: 'anulada', por: 'joyce@painel' }, cabecalhos: bearer() });
  assert.deepEqual((await checkout(env, comCodigo())).json, SO_PRIMEIRA);

  // a primeira encomenda paga foi sem código: a segunda já não é a primeira
  const sem = await registar(worker, env, pedidoValido({ cliente: clienteValido({ email: 'maria@exemplo.pt' }) }));
  await webhook(worker, env, eventoDaSessao('completed', sem.encomenda, sem.sessao, { paga: true }));
  assert.deepEqual((await checkout(env, comCodigo('maria@exemplo.pt'))).json, SO_PRIMEIRA);
  assert.deepEqual((await checkout(env, comCodigo('Maria+promo@Exemplo.pt'))).json, SO_PRIMEIRA);
  // no Gmail, os pontos não fazem outro email
  const gmail = await registar(worker, env, pedidoValido({ cliente: clienteValido({ email: 'ana.rita.sousa@gmail.com' }) }));
  await webhook(worker, env, eventoDaSessao('completed', gmail.encomenda, gmail.sessao, { paga: true }));
  assert.deepEqual((await checkout(env, comCodigo('anaritasousa@googlemail.com'))).json, SO_PRIMEIRA);
});

test('um pagamento que chega a uma encomenda já anulada não gasta o código (o dinheiro volta)', async () => {
  rede = redeFalsa();
  rede.stripe.falhas.expirar = () => Response.json({ error: { message: 'já completa' } }, { status: 400 });
  const env = envFalso();
  const x = await registar(worker, env, comCodigo());
  await pedir(worker, env, 'POST', `/painel/encomendas/${x.encomenda}/estado`, { corpo: { estado: 'anulada', por: 'joyce@painel' }, cabecalhos: bearer() });
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  const enc = await lerDoObjecto(env, x.encomenda);
  assert.equal(enc.estado, 'anulada');
  const e = await estadoDoCodigo(env, 'ana.sousa@exemplo.pt');
  assert.equal(e.usado, null);
  assert.equal(e.reserva, null);
  assert.equal((await checkout(env, comCodigo())).status, 200);
});

test('num empate (ou com o de quantidade maior) o código não se usa: não se reserva nem se recusa', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const pago = await registar(worker, env, pedidoValido());
  await webhook(worker, env, eventoDaSessao('completed', pago.encomenda, pago.sessao, { paga: true }));
  // 31 velas: 5 % de quantidade = 5 % do código; o email já tem uma paga, e mesmo assim passa (o código não conta)
  const flocos = pedidoComCodigo({ linhas: [{ produto: 'floco-de-neve', aroma: 'coco', qtd: 31 }], entrega: 'recolha' });
  const r = await checkout(env, flocos);
  assert.equal(r.status, 200, r.texto);
  assert.equal((await lerDoObjecto(env, r.json.encomenda)).desconto.tipo, 'quantidade');
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva, null);
});

test('uma reserva presa: a encomenda dela fechou sem pagar (e não a libertou) ou nunca se gravou (há mais de 10 min) — a seguinte leva-a', async () => {
  rede = redeFalsa();
  const env = envFalso();
  // fechada sem pagar, sem libertar (o objeto do código estava em baixo quando expirou)
  const x = await registar(worker, env, comCodigo());
  await alterarEncomenda(env, x.encomenda, (enc) => { mudarEstado(enc, 'expirou', { por: 'stripe' }); return {}; });
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva.encomenda, x.encomenda);
  const y = await checkout(env, comCodigo());
  assert.equal(y.status, 200, y.texto);
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva.encomenda, y.json.encomenda);

  // nunca gravada: há 11 minutos conta como perdida; há 1 minuto ainda pode estar a gravar-se (o outro separador)
  const email = 'rui@exemplo.pt';
  const agora = new Date();
  const fantasma = 'CC-20261207-ZZZZZZ';
  await env.CODIGOS.get(nomeDoCodigo(email)).fetch('https://objecto.interno/', { method: 'POST', body: JSON.stringify({ op: 'reservar', encomenda: fantasma, em: new Date(agora.getTime() - 60_000).toISOString() }) });
  assert.deepEqual((await reservarCodigo(env, email, 'CC-20261207-AAAAAA', agora)).motivo, 'reservado');
  const depois = new Date(agora.getTime() + PRAZO_SEM_ENCOMENDA_MS);
  assert.deepEqual(await reservarCodigo(env, email, 'CC-20261207-AAAAAA', depois), { ok: true });
  assert.equal((await estadoDoCodigo(env, email)).reserva.encomenda, 'CC-20261207-AAAAAA');
});

test('o objeto do código em baixo: 503 com a frase, sem Stripe; a Stripe recusa a sessão: o código volta logo', async () => {
  rede = redeFalsa();
  const env = envFalso();
  env.CODIGOS.antes = () => { throw new Error('em baixo'); };
  const r = await checkout(env, comCodigo());
  assert.equal(r.status, 503);
  assert.deepEqual(r.json, { erro: 'Não consegui confirmar o código agora. Tente daqui a um minuto.' });
  assert.equal(rede.stripe.sessoes.size, 0);
  env.CODIGOS.antes = null;

  rede.stripe.falhas.sessao = () => Response.json({ error: { message: 'em baixo' } }, { status: 500 });
  assert.equal((await checkout(env, comCodigo())).status, 502);
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).reserva, null, 'a reserva voltou');
  rede.stripe.falhas.sessao = null;
  assert.equal((await checkout(env, comCodigo())).status, 200);
});

test('o webhook com o objeto do código em baixo: 500 (a Stripe reentrega) e a reentrega acerta-o', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env, comCodigo());
  env.CODIGOS.antes = () => { throw new Error('em baixo'); };
  const evento = eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true });
  const r1 = await webhook(worker, env, evento);
  assert.equal(r1.status, 500);
  assert.equal((await lerDoObjecto(env, x.encomenda)).estado, 'paga', 'o pagamento ficou gravado');
  assert.equal(env.EMAIL.enviados.length, 2, 'e os emails foram');
  env.CODIGOS.antes = null;
  const r2 = await webhook(worker, env, evento);
  assert.equal(r2.status, 200);
  assert.equal(env.EMAIL.enviados.length, 2, 'a reentrega não repete os emails');
  assert.equal((await estadoDoCodigo(env, 'ana.sousa@exemplo.pt')).usado.encomenda, x.encomenda);
  assert.equal((await webhook(worker, env, evento)).status, 200);
  assert.equal(env.EMAIL.enviados.length, 2, 'nem outra reentrega');
});
