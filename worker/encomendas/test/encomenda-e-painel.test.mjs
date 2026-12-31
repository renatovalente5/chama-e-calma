/* O que o site lê (GET /encomenda: só o que a pessoa já sabe), o «desistir» e as rotas do painel: a autenticação, a
   saúde, a lista (os filtros, a procura sem acentos, a ordem, as páginas), a ficha, CADA transição permitida e proibida
   em cada entrega, a mudança que chega tarde (409), a nota e o reembolso. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { ESTADOS, alterarEncomenda, mudarEstado, metadadosDe, resumoDeMetadados } from '../encomenda.js';
import { envFalso, redeFalsa, pedir, webhook, bearer, registar, pedidoValido, pedidoComCodigo, clienteValido, linhaValida, lerDoObjecto, eventoDaSessao, eventoReembolso, lojaDeEnsaio, LOJA_EMAIL } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const painel = (env, metodo, caminho, corpo) => pedir(worker, env, metodo, `/painel${caminho}`, { corpo, cabecalhos: bearer() });

/* ---------------------------------------------------------------- GET /encomenda */

test('GET /encomenda: só o que a pessoa já sabe — sem email, telefone, morada, NIF, observações, chave nem a Stripe', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env, pedidoComCodigo());
  const r = await pedir(worker, env, 'GET', `/encomenda?e=${x.encomenda}&c=${x.chave}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, {
    encomenda: x.encomenda, estado: 'pendente', entrega: 'ctt', pagamento: 'mbway',
    linhas: [{ nome: 'Anos de Casado', qtd: 1, total_cents: 3499, escolhas: ['«Ana & Rui»', 'Bege', 'Alecrim'] }],
    subtotal_cents: 3499, desconto: { rotulo: 'Código PRIMEIRA5 (5%)', cents: 175 }, portes_cents: 590, total_cents: 3914,
    cliente: { nome: 'Ana' },
  });
  for (const segredo of ['ana.sousa@exemplo.pt', '912 345 678', '123456789', 'Rua das Flores', '2735-000', 'Agualva', 'Sousa', '25 anos', x.chave, x.sessao, 'historico', 'empresa', 'Velas de Ensaio']) {
    assert.ok(!r.texto.includes(segredo), `não leva ${segredo}`);
  }
  // sem desconto: null
  const y = await registar(worker, env, pedidoValido({ cliente: clienteValido({ email: 'rui@exemplo.pt' }) }));
  assert.equal((await pedir(worker, env, 'GET', `/encomenda?e=${y.encomenda}&c=${y.chave}`)).json.desconto, null);
});

test('GET /encomenda: sem a chave certa, 404; um número mal escrito, 404; sem número nem sessão, 400; uma sessão que não é nossa, 404', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  const naoHa = { erro: 'Encomenda não encontrada.' };
  for (const q of [`e=${x.encomenda}&c=${'A'.repeat(20)}`, `e=${x.encomenda}`, `e=${x.encomenda}&c=${x.chave.slice(1)}`, `e=CC-20261207-ZZZZZZ&c=${x.chave}`, `e=../order&c=${x.chave}`, 's=cs_test_000000999999', 's=nao-e-sessao']) {
    const r = await pedir(worker, env, 'GET', `/encomenda?${q}`);
    assert.equal(r.status, 404, q);
    assert.deepEqual(r.json, naoHa);
  }
  const semNada = await pedir(worker, env, 'GET', '/encomenda');
  assert.equal(semNada.status, 400);
  assert.deepEqual(semNada.json, { erro: 'Falta o número da encomenda.' });
  assert.equal((await pedir(worker, env, 'POST', '/encomenda', { corpo: {} })).status, 405);
});

/* ---------------------------------------------------------------- POST /encomenda/desistir */

test('desistir: fecha a página da Stripe e a pendente fica «expirou», sem emails; sem a chave certa, 404', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  assert.equal((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: 'A'.repeat(20) } })).status, 404);
  assert.equal((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda } })).status, 404);
  assert.equal((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: [x.encomenda], c: x.chave } })).status, 404);
  const r = await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } });
  assert.deepEqual(r.json, { estado: 'expirou' });
  assert.equal(rede.stripe.sessoes.get(x.sessao).status, 'expired');
  const enc = await lerDoObjecto(env, x.encomenda);
  assert.deepEqual(enc.historico.at(-1), { em: enc.historico.at(-1).em, estado: 'expirou', por: 'cliente', nota: 'Voltou da página de pagamento sem pagar.' });
  assert.equal(env.EMAIL.enviados.length, 0);
  // outra vez: já está expirou
  assert.deepEqual((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } })).json, { estado: 'expirou' });
  // o «expired» da Stripe que chega depois não muda nada
  assert.equal((await webhook(worker, env, eventoDaSessao('expired', x.encomenda, x.sessao))).status, 200);
  assert.equal((await lerDoObjecto(env, x.encomenda)).historico.length, 2);
});

test('desistir de uma que afinal está feita: completa e paga → «paga» e feita; completa à espera do Multibanco → feita, com a sessão; paga no webhook → feita', async () => {
  rede = redeFalsa();
  const env = envFalso();
  // pagou nesse instante: a Stripe recusa fechar e a sessão diz «paid»
  let x = await registar(worker, env);
  rede.stripe.completar(x.sessao, { paga: true });
  assert.deepEqual((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } })).json, { estado: 'paga', feita: true, s: x.sessao });
  assert.equal((await lerDoObjecto(env, x.encomenda)).estado, 'pendente', 'não mexe em nada: o webhook é que a marca');
  // o Multibanco com a referência por pagar
  x = await registar(worker, env, pedidoValido({ pagamento: 'multibanco' }));
  rede.stripe.completar(x.sessao, { paga: false });
  assert.deepEqual((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } })).json, { estado: 'pendente', feita: true, s: x.sessao });
  // já paga pelo webhook
  x = await registar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true }));
  assert.deepEqual((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } })).json, { estado: 'paga', feita: true, s: x.sessao });
  // a Stripe não responde: fica como estava
  x = await registar(worker, env);
  rede.stripe.falhas.expirar = () => Response.json({ error: { message: 'em baixo' } }, { status: 500 });
  rede.stripe.falhas.ler = () => Response.json({ error: { message: 'em baixo' } }, { status: 500 });
  assert.deepEqual((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } })).json, { estado: 'pendente' });
  // a sessão já tinha expirado: segue para «expirou»
  rede.stripe.falhas.ler = null;
  rede.stripe.sessoes.get(x.sessao).status = 'expired';
  assert.deepEqual((await pedir(worker, env, 'POST', '/encomenda/desistir', { corpo: { e: x.encomenda, c: x.chave } })).json, { estado: 'expirou' });
});

/* ---------------------------------------------------------------- o painel: a porta e a saúde */

test('o painel: 503 sem PAINEL_SEGREDO no Worker; 401 sem o segredo certo; sem CORS', async () => {
  rede = redeFalsa();
  const env = envFalso();
  assert.equal((await pedir(worker, envFalso({ PAINEL_SEGREDO: '' }), 'GET', '/painel/saude', { cabecalhos: bearer() })).status, 503);
  for (const cabecalhos of [{}, bearer('errado'), { Authorization: 'Basic eDp5' }, bearer('segredo-do-painel-de-test')]) {
    const r = await pedir(worker, env, 'GET', '/painel/encomendas', { cabecalhos });
    assert.equal(r.status, 401);
    assert.deepEqual(r.json, { erro: 'Não autorizado.' });
  }
  const r = await painel(env, 'GET', '/saude');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await painel(env, 'POST', '/saude', {})).status, 405);
  assert.equal((await painel(env, 'GET', '/cupoes')).status, 404, 'sem as rotas dos cupões da Franja Kids');
  assert.equal((await painel(env, 'GET', '/avisos')).status, 404, 'nem as dos avisos de stock');
});

test('a saúde: { ok, stripe, webhook, email, loja, catalogo } — booleanos, nunca os valores', async () => {
  rede = redeFalsa();
  assert.deepEqual((await painel(envFalso(), 'GET', '/saude')).json, { ok: true, stripe: true, webhook: true, email: true, loja: true, catalogo: 'ok' });
  const semNada = envFalso({ STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', EMAIL: undefined, STORE_EMAIL: '' });
  // sem STORE_EMAIL, vale o email da empresa no loja.json
  assert.deepEqual((await painel(semNada, 'GET', '/saude')).json, { ok: true, stripe: false, webhook: false, email: false, loja: true, catalogo: 'ok' });
  rede.repor();
  rede = redeFalsa({ loja: lojaDeEnsaio({ empresa: { nome: 'X', nif: '1', email: '' } }) });
  assert.equal((await painel(semNada, 'GET', '/saude')).json.loja, false);
  assert.equal((await painel(envFalso({ FROM_EMAIL: '' }), 'GET', '/saude')).json.email, false, 'sem remetente não há emails');
  rede.repor();
  rede = redeFalsa({ loja: null });
  const s = (await painel(envFalso(), 'GET', '/saude')).json;
  assert.match(s.catalogo, /HTTP 404/);
  assert.equal(s.ok, true);
  assert.ok(!JSON.stringify(s).includes('sk_test_x') && !JSON.stringify(s).includes('segredo'));
});

/* ---------------------------------------------------------------- a lista e a ficha */

test('a lista: o resumo de cada encomenda (dos metadados), as mais recentes primeiro, os filtros e a procura sem acentos', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const a = await registar(worker, env, pedidoValido({ cliente: clienteValido({ nome: 'Ana Maria Sousa', email: 'ana@exemplo.pt', telefone: '912 345 678' }) }));
  await new Promise((ok) => setTimeout(ok, 5));
  const b = await registar(worker, env, pedidoValido({ entrega: 'recolha', pagamento: 'cartao', cliente: clienteValido({ nome: 'José Conceição', email: 'jose@exemplo.pt', telefone: '+351 935 555 444' }) }));
  await new Promise((ok) => setTimeout(ok, 5));
  const c = await registar(worker, env, pedidoValido({ linhas: [linhaValida(), { produto: 'calma-de-lavanda', qtd: 2 }], cliente: clienteValido({ nome: 'Rui Pato', email: 'rui@exemplo.pt', telefone: '966 111 222' }) }));
  await webhook(worker, env, eventoDaSessao('completed', b.encomenda, b.sessao, { paga: true }));

  const r = await painel(env, 'GET', '/encomendas');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).sort(), ['encomendas', 'pagina', 'paginas', 'total']);
  assert.deepEqual([r.json.pagina, r.json.paginas, r.json.total], [1, 1, 3]);
  assert.deepEqual(r.json.encomendas.map((e) => e.encomenda), [c.encomenda, b.encomenda, a.encomenda], 'as mais recentes primeiro');
  const resumo = r.json.encomendas.find((e) => e.encomenda === b.encomenda);
  assert.deepEqual(Object.keys(resumo).sort(), ['actualizada_em', 'cliente', 'criada_em', 'encomenda', 'entrega', 'estado', 'linhas', 'linhas_a_mais', 'pagamento', 'total_cents']);
  assert.deepEqual({ ...resumo, criada_em: 'x', actualizada_em: 'x' }, {
    encomenda: b.encomenda, estado: 'paga', entrega: 'recolha', pagamento: 'cartao', total_cents: 3499,
    cliente: { nome: 'José Conceição', telefone: '+351 935 555 444' }, criada_em: 'x', actualizada_em: 'x',
    linhas: [{ nome: 'Anos de Casado', qtd: 1, produto: 'anos-de-casado' }], linhas_a_mais: 0,
  });
  assert.deepEqual(r.json.encomendas[0].linhas, [{ nome: 'Anos de Casado', qtd: 1, produto: 'anos-de-casado' }, { nome: 'Calma de Lavanda', qtd: 2, produto: 'calma-de-lavanda' }], 'o produto de cada linha: é dele a fotografia que o painel mostra');
  const ids = async (q) => (await painel(env, 'GET', `/encomendas?${q}`)).json.encomendas.map((e) => e.encomenda);
  assert.deepEqual(await ids('estado=paga'), [b.encomenda]);
  assert.deepEqual(await ids('estado=pendente'), [c.encomenda, a.encomenda]);
  assert.deepEqual(await ids('q=jose'), [b.encomenda], 'sem acentos');
  assert.deepEqual(await ids('q=CONCEICAO'), [b.encomenda], 'sem maiúsculas');
  assert.deepEqual(await ids('q=rui%40exemplo'), [c.encomenda], 'pelo email');
  assert.deepEqual(await ids('q=935555'), [b.encomenda], 'pelo telefone (só os algarismos)');
  assert.deepEqual(await ids('q=%2B3'), [], 'menos de 3 algarismos não procura no telefone');
  assert.deepEqual(await ids(`q=${a.encomenda.slice(-6).toLowerCase()}`), [a.encomenda], 'pelo número');
  const hoje = a.encomenda.slice(3, 11).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
  assert.equal((await ids(`desde=${hoje}&ate=${hoje}`)).length, 3);
  assert.deepEqual(await ids('desde=2099-01-01'), []);
  assert.deepEqual(await ids('ate=2000-01-01'), []);
  assert.equal((await ids('desde=lixo')).length, 3, 'uma data mal escrita não filtra');
});

test('a lista: 200 por página, e uma encomenda com muitas linhas diz quantas ficaram de fora (os metadados têm 1 024 bytes)', async () => {
  rede = redeFalsa();
  const env = envFalso();
  for (let i = 0; i < 201; i++) {
    const id = `CC-20261207-${'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[i % 32]}${'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(i / 32)]}AAAA`;
    const m = { estado: 'paga', entrega: 'ctt', pagamento: 'mbway', total_cents: 100, criada_em: new Date(Date.UTC(2026, 11, 7, 10, 0, i)).toISOString(), actualizada_em: 'x', nome: `Pessoa ${i}`, telefone: '912345678', email: `p${i}@exemplo.pt`, linhas: [['Vela', 1]] };
    await env.ORDERS.put(`order:${id}`, '{}', { metadata: m });
  }
  const p1 = (await painel(env, 'GET', '/encomendas')).json;
  assert.deepEqual([p1.pagina, p1.paginas, p1.total, p1.encomendas.length], [1, 2, 201, 200]);
  assert.equal(p1.encomendas[0].cliente.nome, 'Pessoa 200', 'a mais recente primeiro');
  const p2 = (await painel(env, 'GET', '/encomendas?pagina=2')).json;
  assert.deepEqual([p2.pagina, p2.encomendas.length, p2.encomendas[0].cliente.nome], [2, 1, 'Pessoa 0']);
  // muitas linhas com nomes compridos: os metadados cortam-se e dizem quantas faltam
  const enc = { estado: 'paga', cliente: { nome: 'Ana', telefone: '9', email: 'a@b.pt' }, linhas: Array.from({ length: 40 }, (_, i) => ({ nome: `Vela personalizada número ${i} com um nome bastante comprido`, qtd: 1 })) };
  const m = metadadosDe(enc);
  assert.ok(new TextEncoder().encode(JSON.stringify(m)).length <= 1000);
  assert.equal(m.linhas.length + m.mais, 40);
  assert.ok(m.mais > 0);
});

test('a lista: uma encomenda de antes, com as linhas só com o nome e a quantidade, continua a ler-se', () => {
  assert.deepEqual(resumoDeMetadados('order:CC-20261207-7K2Q9M', { estado: 'paga', linhas: [['Anos de Casado', 1]] }).linhas, [{ nome: 'Anos de Casado', qtd: 1 }]);
  assert.deepEqual(metadadosDe({ linhas: [{ nome: 'Anos de Casado', qtd: 2 }] }).linhas, [['Anos de Casado', 2]], 'sem produto, não fica um texto vazio');
});

test('a ficha: a encomenda inteira (a do objeto, a de agora); um número desconhecido ou mal escrito, 404', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  const r = await painel(env, 'GET', `/encomendas/${x.encomenda}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, await lerDoObjecto(env, x.encomenda));
  assert.equal(r.json.cliente.email, 'ana.sousa@exemplo.pt', 'o painel vê tudo');
  assert.equal((await painel(env, 'GET', '/encomendas/CC-20261207-ZZZZZZ')).status, 404);
  assert.equal((await painel(env, 'GET', '/encomendas/order:x')).status, 404);
  assert.equal((await painel(env, 'POST', `/encomendas/${x.encomenda}`, {})).status, 405);
  assert.equal((await painel(env, 'GET', `/encomendas/${x.encomenda}/estado`)).status, 405);
  assert.equal((await painel(env, 'GET', `/encomendas/${x.encomenda}/outra`)).status, 404);
});

/* ---------------------------------------------------------------- todas, para o ficheiro */

/* As encomendas todas, lote a lote, como o painel as pede. */
async function todas(env) {
  const lotes = [];
  let cursor = '';
  do {
    const r = await painel(env, 'GET', `/exportar${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
    assert.equal(r.status, 200, r.texto);
    lotes.push(r.json.encomendas);
    cursor = r.json.cursor;
  } while (cursor);
  assert.equal(cursor, null);
  return lotes;
}

test('exportar: todas as encomendas, 40 de cada vez, até o cursor acabar: nenhuma falta nem se repete', async () => {
  const env = envFalso();
  assert.deepEqual((await painel(env, 'GET', '/exportar')).json, { encomendas: [], cursor: null }, 'ainda sem nenhuma');
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const numeros = Array.from({ length: 85 }, (_, i) => `CC-202701${String(1 + (i % 28)).padStart(2, '0')}-${A[i % 32]}${A[Math.floor(i / 32)]}AAAA`);
  for (const n of numeros) await env.ORDERS.put(`order:${n}`, JSON.stringify({ encomenda: n, cliente: { nome: `Conceição ${n}` } }), { metadata: { estado: 'paga' } });
  await env.ORDERS.put('session:cs_x', numeros[0]);
  const lotes = await todas(env);
  assert.deepEqual(lotes.map((l) => l.length), [40, 40, 5]);
  assert.deepEqual(lotes.flat().map((e) => e.encomenda).sort(), [...numeros].sort());
  assert.ok(lotes.flat().every((e) => e.cliente.nome === `Conceição ${e.encomenda}`));
});

test('exportar: cada encomenda inteira e como está agora, mesmo que a lista ainda a mostre como estava', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  const chave = `order:${x.encomenda}`, copia = env.ORDERS.dados.get(chave);
  const nota = await painel(env, 'POST', `/encomendas/${x.encomenda}/nota`, { texto: 'Para a Conceição; ela disse «sim» e "já"\nObrigada!', por: 'loja@exemplo.pt' });
  assert.equal(nota.status, 200, nota.texto);
  assert.equal((await painel(env, 'POST', `/encomendas/${x.encomenda}/estado`, { estado: 'paga', por: 'loja@exemplo.pt' })).status, 200);
  // a cópia do KV atrasa-se: a lista ainda diz o estado de antes
  env.ORDERS.dados.set(chave, copia);
  assert.notEqual((await painel(env, 'GET', '/encomendas')).json.encomendas[0].estado, 'paga');
  const [[e]] = await todas(env);
  assert.deepEqual(e, (await painel(env, 'GET', `/encomendas/${x.encomenda}`)).json);
  assert.equal(e.estado, 'paga');
  assert.match(e.notas_painel.at(-1).texto, /^Para a Conceição; ela disse «sim» e "já"\s+Obrigada!$/);
});

test('exportar: uma que se apagou entre a lista e a leitura salta-se', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  const apagada = 'order:CC-20260101-ZZZZZZ', listar = env.ORDERS.list;
  await env.ORDERS.put(apagada, '{}', { metadata: { estado: 'paga' } });
  env.ORDERS.list = async (o) => { const r = await listar(o); await env.ORDERS.delete(apagada); return r; };
  assert.deepEqual((await todas(env)).flat().map((e) => e.encomenda), [x.encomenda]);
});

test('exportar: uma que não se consegue ler falha o lote inteiro, sem dados de ninguém nos registos', async (t) => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  const { cliente } = (await painel(env, 'GET', `/encomendas/${x.encomenda}`)).json;
  const dados = [...Object.values(cliente), x.chave].filter((v) => typeof v === 'string' && v);
  assert.ok(dados.length > 3, dados.join());
  const ditas = [], verdadeira = console.error;
  console.error = (...o) => { ditas.push(o.map(String).join(' ')); };
  t.after(() => { console.error = verdadeira; });
  env.ENCOMENDA.antes = (nome) => { if (nome === x.encomenda) throw new Error('em baixo'); };
  const r = await painel(env, 'GET', '/exportar');
  assert.equal(r.status, 500);
  assert.deepEqual(Object.keys(r.json), ['erro']);
  assert.match(ditas.join('\n'), /em baixo/);
  for (const d of dados) assert.ok(!ditas.join('\n').includes(d), 'um dado do cliente ficou no registo');
});

test('exportar: só com o segredo, e só se lê', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  for (const cabecalhos of [{}, bearer('errado')]) {
    const r = await pedir(worker, env, 'GET', '/painel/exportar', { cabecalhos });
    assert.equal(r.status, 401);
    assert.ok(!r.texto.includes(x.encomenda));
  }
  assert.equal((await painel(env, 'POST', '/exportar', {})).status, 405);
});

/* ---------------------------------------------------------------- as transições */

/* A tabela do contrato (§4), escrita aqui outra vez (não importada): o que o painel pode pedir, e em que entregas. */
const PODE = {
  pendente: ['paga', 'anulada'],
  paga: ['pronta', 'enviada', 'entregue', 'anulada'],
  pronta: ['entregue', 'anulada'],
  enviada: ['anulada'],
  falhou: ['paga', 'anulada'],
  expirou: ['paga', 'anulada'],
  entregue: [],
  anulada: [],
  reembolsada: [],
};
const PELOS_CTT = ['ctt', 'ctt-ilhas'];
const daEntrega = (entrega, estado) => (['pronta', 'entregue'].includes(estado) ? !PELOS_CTT.includes(entrega) : estado === 'enviada' ? PELOS_CTT.includes(entrega) : true);

test('cada transição do painel, em cada entrega: as permitidas mudam (200), as outras recusam-se (409) com a razão', async () => {
  rede = redeFalsa();
  const env = envFalso();
  let feitas = 0;
  for (const entrega of ['ctt', 'ctt-ilhas', 'mao', 'recolha']) {
    const x = await registar(worker, env, pedidoValido({ entrega, cliente: clienteValido({ email: `${entrega}@exemplo.pt`, ...(entrega === 'ctt-ilhas' ? { codigoPostal: '9500-321' } : {}) }) }));
    for (const de of ESTADOS) {
      for (const para of ESTADOS) {
        await alterarEncomenda(env, x.encomenda, (enc) => { mudarEstado(enc, de, { por: 'teste' }); return {}; });
        const r = await painel(env, 'POST', `/encomendas/${x.encomenda}/estado`, { estado: para, por: 'joyce@painel', avisar: false });
        const pode = PODE[de].includes(para) && daEntrega(entrega, para);
        assert.equal(r.status, pode ? 200 : 409, `${entrega}: ${de} → ${para}: ${r.texto}`);
        if (pode) {
          assert.equal(r.json.estado, para);
          assert.deepEqual(r.json.historico.at(-1), { em: r.json.historico.at(-1).em, estado: para, por: 'joyce@painel' });
          feitas += 1;
        } else {
          assert.equal(typeof r.json.erro, 'string');
          assert.equal((await lerDoObjecto(env, x.encomenda)).estado, de, 'a recusa não muda nada');
        }
      }
    }
  }
  // CTT (continente e ilhas): 2 + 2 (enviada, anulada) + 1 + 1 + 2 + 2 = 10; em mão e recolha: 2 + 3 (pronta, entregue, anulada) + 2 + 1 + 2 + 2 = 12
  assert.equal(feitas, 10 + 10 + 12 + 12, 'as contas das permitidas');
  assert.equal(env.EMAIL.enviados.length, 0, 'avisar: false não manda nada');
});

test('as razões das recusas dizem o que fazer', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const ctt = await registar(worker, env, pedidoValido({ entrega: 'ctt' }));
  const mao = await registar(worker, env, pedidoValido({ entrega: 'mao', cliente: clienteValido({ email: 'mao@exemplo.pt' }) }));
  const estado = (x, de, para) => alterarEncomenda(env, x.encomenda, (enc) => { mudarEstado(enc, de, { por: 'teste' }); return {}; })
    .then(() => painel(env, 'POST', `/encomendas/${x.encomenda}/estado`, { estado: para, por: 'joyce@painel', avisar: false }))
    .then((r) => r.json.erro);
  assert.equal(await estado(ctt, 'paga', 'pronta'), 'Só uma encomenda com entrega em mão ou recolha fica «pronta»; uma que segue pelos CTT marca-se «enviada».');
  assert.equal(await estado(ctt, 'paga', 'entregue'), 'Só uma encomenda com entrega em mão ou recolha se marca «entregue».');
  assert.equal(await estado(mao, 'paga', 'enviada'), 'Só uma encomenda que segue pelos CTT se marca «enviada»: marca-a «pronta» e, depois, «entregue».');
  assert.equal(await estado(mao, 'paga', 'paga'), 'A encomenda já está «paga».');
  assert.equal(await estado(mao, 'pendente', 'pronta'), 'De «pendente» só se passa a «paga», «anulada».');
  assert.equal(await estado(mao, 'entregue', 'anulada'), 'Uma encomenda «entregue» não muda mais de estado.');
  assert.equal(await estado(mao, 'paga', 'levantada'), 'Esse estado não existe.');
});

test('a mudança que chega tarde: se a encomenda mudou entre a leitura e a escrita, 409 «A encomenda mudou entretanto: está «…».»', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  let uma = true;
  env.ENCOMENDA.antes = async (id, corpo) => {
    if (!uma || corpo.op !== 'gravar' || corpo.enc.estado !== 'anulada') return;
    uma = false;
    // o pagamento chega mesmo antes de a anulação se gravar
    await alterarEncomenda(env, x.encomenda, (enc) => { mudarEstado(enc, 'paga', { por: 'stripe' }); return {}; });
  };
  const r = await painel(env, 'POST', `/encomendas/${x.encomenda}/estado`, { estado: 'anulada', por: 'joyce@painel' });
  assert.equal(r.status, 409);
  assert.deepEqual(r.json, { erro: 'A encomenda mudou entretanto: está «paga».' });
  assert.equal((await lerDoObjecto(env, x.encomenda)).estado, 'paga');
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('as mudanças que avisam o cliente: paga, pronta, enviada (com a nota) e anulada; entregue não manda nada', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const assuntos = () => env.EMAIL.enviados.map((m) => `${m.to} | ${m.subject}`);
  const mao = await registar(worker, env, pedidoValido({ entrega: 'mao' }));
  // pendente → paga pelo painel (pago por outro meio): só o cliente; a página da Stripe fecha-se
  let r = await painel(env, 'POST', `/encomendas/${mao.encomenda}/estado`, { estado: 'paga', por: 'joyce@painel', nota: 'Pagou em mão.' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(rede.stripe.sessoes.get(mao.sessao).status, 'expired');
  assert.deepEqual(assuntos(), [`ana.sousa@exemplo.pt | Encomenda paga — ${mao.encomenda}`]);
  assert.deepEqual({ ...r.json.avisos.paga, em: 'x' }, { em: 'x', cliente: 'enviado', loja: 'não se aplica' });
  assert.equal(r.json.historico.at(-1).nota, 'Pagou em mão.');
  r = await painel(env, 'POST', `/encomendas/${mao.encomenda}/estado`, { estado: 'pronta', por: 'joyce@painel' });
  assert.equal(assuntos().at(-1), `ana.sousa@exemplo.pt | A sua encomenda ${mao.encomenda} está pronta`);
  assert.match(env.EMAIL.enviados.at(-1).text, /Combino consigo o dia e a hora por WhatsApp\./);
  r = await painel(env, 'POST', `/encomendas/${mao.encomenda}/estado`, { estado: 'entregue', por: 'joyce@painel' });
  assert.equal(r.status, 200);
  assert.equal(env.EMAIL.enviados.length, 2, 'entregue não manda nada');

  const ctt = await registar(worker, env, pedidoValido({ cliente: clienteValido({ email: 'rui@exemplo.pt' }) }));
  await webhook(worker, env, eventoDaSessao('completed', ctt.encomenda, ctt.sessao, { paga: true, pi: 'pi_ctt' }));
  r = await painel(env, 'POST', `/encomendas/${ctt.encomenda}/estado`, { estado: 'enviada', por: 'joyce@painel', nota: 'Registo CTT: RR123456789PT' });
  const enviada = env.EMAIL.enviados.at(-1);
  assert.equal(enviada.subject, `A sua encomenda ${ctt.encomenda} seguiu pelos CTT`);
  assert.match(enviada.text, /seguiu pelos CTT para Rua das Flores, 10, 2\.º Esq\., 2735-000 Agualva-Cacém\./);
  assert.match(enviada.text, /Registo CTT: RR123456789PT/);
  r = await painel(env, 'POST', `/encomendas/${ctt.encomenda}/estado`, { estado: 'anulada', por: 'joyce@painel', nota: 'A pedido da cliente.' });
  const anulada = env.EMAIL.enviados.at(-1);
  assert.equal(anulada.subject, `A sua encomenda ${ctt.encomenda} foi anulada`);
  assert.match(anulada.text, /Como já estava paga, vou devolver-lhe o valor e mando-lhe um email quando estiver feito\./);
  assert.match(anulada.text, /A pedido da cliente\./);
  // um email que falha não desfaz a mudança: fica nos avisos
  const z = await registar(worker, env, pedidoValido({ cliente: clienteValido({ email: 'zeca@exemplo.pt' }) }));
  env.EMAIL.falhar = () => true;
  r = await painel(env, 'POST', `/encomendas/${z.encomenda}/estado`, { estado: 'anulada', por: 'joyce@painel' });
  assert.equal(r.status, 200);
  assert.equal(r.json.estado, 'anulada');
  assert.equal(r.json.avisos.anulada.cliente, 'falhou');
});

test('anular uma pendente à espera do Multibanco: a página já não fecha, por isso cancela-se o pagamento (a referência deixa de valer)', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env, pedidoValido({ pagamento: 'multibanco' }));
  rede.stripe.completar(x.sessao, { paga: false, pi: 'pi_mb' });
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { pi: 'pi_mb', metodo: 'multibanco' }));
  const r = await painel(env, 'POST', `/encomendas/${x.encomenda}/estado`, { estado: 'anulada', por: 'joyce@painel', avisar: false });
  assert.equal(r.status, 200);
  assert.deepEqual(rede.stripe.canceladas, ['pi_mb']);
});

/* ---------------------------------------------------------------- a nota e o reembolso */

test('a nota: junta-se às notas do painel, com quem e quando; vazia, 400', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  const vazia = await painel(env, 'POST', `/encomendas/${x.encomenda}/nota`, { texto: '   ', por: 'joyce@painel' });
  assert.equal(vazia.status, 400);
  assert.deepEqual(vazia.json, { erro: 'Escreve a nota.', campo: 'texto' });
  const r = await painel(env, 'POST', `/encomendas/${x.encomenda}/nota`, { texto: 'Ligar antes\r\nde entregar.', por: 'joyce@painel' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.notas_painel.map((n) => [n.texto, n.por]), [['Ligar antes\nde entregar.', 'joyce@painel']]);
  assert.equal(r.json.estado, 'pendente');
  assert.equal((await painel(env, 'POST', '/encomendas/CC-20261207-ZZZZZZ/nota', { texto: 'x' })).status, 404);
});

test('o reembolso: só de uma paga pela Stripe; pede-o com a chave de idempotência; o estado muda no webhook; duas vezes não', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  const naoPaga = await painel(env, 'POST', `/encomendas/${x.encomenda}/reembolso`, { por: 'joyce@painel' });
  assert.equal(naoPaga.status, 409);
  assert.deepEqual(naoPaga.json, { erro: 'Esta encomenda não foi paga pela Stripe: não há nada a reembolsar.' });
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true, pi: 'pi_pago' }));
  const r = await painel(env, 'POST', `/encomendas/${x.encomenda}/reembolso`, { por: 'joyce@painel' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(rede.stripe.reembolsos.length, 1);
  assert.equal(rede.stripe.reembolsos[0].params.get('payment_intent'), 'pi_pago');
  assert.equal(rede.stripe.reembolsos[0].idem, `reembolso-${x.encomenda}-0-0`);
  assert.equal(r.json.estado, 'paga', 'o estado muda no webhook');
  assert.deepEqual({ ...r.json.stripe.reembolso, pedido_em: 'x' }, { id: rede.stripe.reembolsos[0].id, estado: 'succeeded', valor_cents: 4089, pedido_em: 'x', por: 'joyce@painel' });
  assert.equal(r.json.historico.at(-1).nota, 'Reembolso de 40,89 € pedido à Stripe.');
  await webhook(worker, env, eventoReembolso(x.encomenda, { pi: 'pi_pago', devolvido: 4089, total: 4089 }));
  assert.equal((await lerDoObjecto(env, x.encomenda)).estado, 'reembolsada');
  const outra = await painel(env, 'POST', `/encomendas/${x.encomenda}/reembolso`, { por: 'joyce@painel' });
  assert.equal(outra.status, 409);
  assert.deepEqual(outra.json, { erro: 'Esta encomenda já foi reembolsada.' });
  // a chave sem a permissão dos reembolsos
  const y = await registar(worker, env, pedidoValido({ cliente: clienteValido({ email: 'rui@exemplo.pt' }) }));
  await webhook(worker, env, eventoDaSessao('completed', y.encomenda, y.sessao, { paga: true, pi: 'pi_y' }));
  rede.stripe.falhas.reembolso = () => Response.json({ error: { message: 'The provided key does not have the required permissions' } }, { status: 403 });
  const semPermissao = await painel(env, 'POST', `/encomendas/${y.encomenda}/reembolso`, { por: 'joyce@painel' });
  assert.equal(semPermissao.status, 409);
  assert.match(semPermissao.json.erro, /não tem a permissão dos reembolsos/);
  // um pagamento que chegou a uma encomenda anulada também se devolve
  rede.stripe.falhas.reembolso = null;
  const z = await registar(worker, env, pedidoValido({ cliente: clienteValido({ email: 'zeca@exemplo.pt' }) }));
  rede.stripe.falhas.expirar = () => Response.json({ error: { message: 'pago' } }, { status: 400 });
  await painel(env, 'POST', `/encomendas/${z.encomenda}/estado`, { estado: 'anulada', por: 'joyce@painel', avisar: false });
  await webhook(worker, env, eventoDaSessao('completed', z.encomenda, z.sessao, { paga: true, pi: 'pi_z' }));
  assert.equal((await painel(env, 'POST', `/encomendas/${z.encomenda}/reembolso`, { por: 'joyce@painel' })).status, 200);
  assert.ok(env.EMAIL.enviados.some((m) => m.to === LOJA_EMAIL && /Pagamento numa encomenda anulada/.test(m.subject)));
});

/* A Stripe repete durante um dia a primeira resposta de cada Idempotency-Key, também um erro: a chave conta as falhas. */
const recusaDaStripe = (message, status = 400, code) => () => Response.json({ error: { message, code } }, { status });
const SEM_SALDO = 'O saldo da tua conta da Stripe não chega para devolver 40,89 €. Tenta outra vez depois da próxima venda, ou devolve o dinheiro de outra forma e escreve-o numa nota.';
const SEM_RESPOSTA = 'A Stripe não respondeu, e não se sabe se o reembolso ficou feito. Se daqui a um minuto a encomenda não estiver «Reembolsada», tenta outra vez.';
const JA_DEVOLVIDO = 'A Stripe diz que já devolveu este dinheiro. Confirma no pagamento, na Stripe, antes de o devolveres de outra forma.';
/* Uma encomenda paga pela Stripe (40,89 €), com o «Reembolsar» à mão. */
async function pagaPelaStripe(t) {
  t.mock.method(console, 'error', () => {});
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { paga: true, pi: 'pi_pago' }));
  return { ...x, env, stripe: rede.stripe, reembolsar: () => painel(env, 'POST', `/encomendas/${x.encomenda}/reembolso`, { por: 'joyce@painel' }) };
}

test('dois cliques no «Reembolsar» são o mesmo pedido: devolve-se uma vez', async (t) => {
  const { encomenda, stripe, reembolsar } = await pagaPelaStripe(t);
  assert.deepEqual([(await reembolsar()).status, (await reembolsar()).status], [200, 200]);
  assert.deepEqual(stripe.pedidos.filter((p) => p.caminho === '/refunds').map((p) => p.idem), [`reembolso-${encomenda}-0-0`, `reembolso-${encomenda}-0-0`]);
  assert.equal(stripe.reembolsos.length, 1);
});

test('o reembolso que falhou à primeira tenta-se outra vez, e faz-se', async (t) => {
  const { stripe, reembolsar } = await pagaPelaStripe(t);
  // com levantamentos todos os dias, o saldo da Stripe pode não chegar; depois da venda seguinte, já chega
  stripe.falhas.reembolso = recusaDaStripe('Insufficient funds in your Stripe balance.');
  const recusado = await reembolsar();
  assert.deepEqual([recusado.status, recusado.json], [409, { erro: SEM_SALDO }]);
  stripe.falhas.reembolso = null;
  const feito = await reembolsar();
  assert.equal(feito.status, 200, feito.texto);
  assert.equal(feito.json.stripe.reembolso.valor_cents, 4089);
  assert.equal(stripe.reembolsos.length, 1);
});

test('um reembolso aceite já falhado, por falta de saldo: diz-se porquê, e pode pedir-se outra vez', async (t) => {
  const { env, encomenda, stripe, reembolsar } = await pagaPelaStripe(t);
  Object.assign(stripe, { estadoReembolso: 'failed', razaoReembolso: 'insufficient_funds' });
  const recusado = await reembolsar();
  assert.deepEqual([recusado.status, recusado.json], [409, { erro: SEM_SALDO }]);
  assert.equal((await lerDoObjecto(env, encomenda)).stripe.reembolso, undefined, 'não fica «pedido»');
  Object.assign(stripe, { estadoReembolso: 'pending', razaoReembolso: null });
  const feito = await reembolsar();
  assert.equal(feito.status, 200, feito.texto);
  assert.equal(feito.json.stripe.reembolso.estado, 'pending');
});

test('uma resposta que se perde, ou um erro da Stripe, depois de o dinheiro ser devolvido: não se devolve duas vezes, e o painel di-lo', async (t) => {
  for (const perder of [() => { throw new TypeError('a ligação caiu'); }, recusaDaStripe('An unknown error occurred', 500)]) {
    const { stripe, reembolsar } = await pagaPelaStripe(t);
    stripe.falhas.reembolso = () => { stripe.devolver('pi_pago'); return perder(); };
    const perdido = await reembolsar();
    assert.deepEqual([perdido.status, perdido.json], [409, { erro: SEM_RESPOSTA }]);
    stripe.falhas.reembolso = null;
    const outra = await reembolsar();
    assert.deepEqual([outra.status, outra.json], [409, { erro: JA_DEVOLVIDO }]);
    assert.equal(stripe.reembolsos.length, 1);
    rede.repor();
  }
});

test('a recusa de um reembolso diz o que se passou: o mesmo pedido ainda a meio (409), sem a permissão, e outra razão', async (t) => {
  const { stripe, reembolsar } = await pagaPelaStripe(t);
  for (const [recusa, erro] of [
    [recusaDaStripe('There is currently another in-progress request using this Idempotent Key.', 409), SEM_RESPOSTA],
    [recusaDaStripe('The provided key does not have the required permissions', 403), 'A Stripe não deixou: a chave do Worker das encomendas não tem a permissão dos reembolsos. Fala com o Renato.'],
    [recusaDaStripe('This charge has been disputed.', 400, 'charge_disputed'), 'A Stripe recusou o reembolso: This charge has been disputed.'],
  ]) {
    stripe.falhas.reembolso = recusa;
    const r = await reembolsar();
    assert.deepEqual([r.status, r.json], [409, { erro }]);
  }
});

test('o reembolso: uma encomenda marcada «paga» à mão (com o PaymentIntent de um Multibanco por pagar) não se reembolsa pela Stripe', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const x = await registar(worker, env);
  await webhook(worker, env, eventoDaSessao('completed', x.encomenda, x.sessao, { pi: 'pi_mb', metodo: 'multibanco' }));
  const marcada = await painel(env, 'POST', `/encomendas/${x.encomenda}/estado`, { estado: 'paga', por: 'joyce@painel', avisar: false });
  assert.equal(marcada.status, 200, marcada.texto);
  assert.equal(marcada.json.estado, 'paga');
  assert.equal(marcada.json.stripe.payment_intent, 'pi_mb');
  const r = await painel(env, 'POST', `/encomendas/${x.encomenda}/reembolso`, { por: 'joyce@painel' });
  assert.equal(r.status, 409);
  assert.deepEqual(r.json, { erro: 'Esta encomenda não foi paga pela Stripe: não há nada a reembolsar.' });
  assert.equal(rede.stripe.reembolsos.length, 0, 'a Stripe nem é chamada');
});
