/* O loja.json: a forma publicada é a que o Worker conhece (o _site/loja.json do build, quando o há; senão a cópia
   congelada), a cópia congelada tem a mesma forma, cada vela que o site vende hoje se encomenda no Worker, e um
   loja.json de outra versão (ou estragado) pára as encomendas com um 503 e a /painel/saude diz porquê. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { lerLoja, VERSAO_LOJA } from '../catalogo.js';
import { METODO_STRIPE } from '../validar.js';
import { ENTREGAS_POR_CTT, ENTREGAS_SEM_CTT } from '../encomenda.js';
import { lojaPublicada, lojaCongelada, lojaBase, lojaDeEnsaio, envFalso, redeFalsa, pedir, bearer, pedidoValido, clienteValido } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const CHAVES_DO_PRODUTO = ['id', 'nome', 'categoria', 'url', 'foto', 'preco', 'unidade', 'personalizado', 'minimo', 'cores', 'aromas', 'texto', 'obs'];
const CHAVES_DA_LOJA = ['versao', 'produtos', 'aromas', 'cores', 'entregas', 'pagamentos', 'desconto', 'quantidade', 'prazo', 'empresa'];

/* A forma que o Worker conhece (docs/ENCOMENDAS.md, §1), conferida num loja.json inteiro. */
function conferirForma(loja, nome) {
  assert.equal(loja.versao, VERSAO_LOJA, `${nome}: a versão`);
  assert.deepEqual(Object.keys(loja).sort(), [...CHAVES_DA_LOJA].sort(), `${nome}: as chaves de cima`);
  assert.ok(Array.isArray(loja.produtos) && loja.produtos.length > 0, `${nome}: os produtos`);
  const ids = new Set();
  for (const p of loja.produtos) {
    const quem = `${nome}: ${p.id}`;
    assert.deepEqual(Object.keys(p).sort(), [...CHAVES_DO_PRODUTO].sort(), `${quem}: as chaves`);
    assert.ok(typeof p.id === 'string' && /^[a-z0-9-]+$/.test(p.id) && !ids.has(p.id), `${quem}: o id é único`);
    ids.add(p.id);
    assert.ok(typeof p.nome === 'string' && p.nome.trim(), `${quem}: o nome`);
    assert.ok(p.preco === null || (typeof p.preco === 'number' && Number.isFinite(p.preco) && p.preco >= 0), `${quem}: o preço`);
    assert.equal(typeof p.personalizado, 'boolean', `${quem}: personalizado`);
    assert.ok(Number.isInteger(p.minimo) && p.minimo >= 1, `${quem}: o mínimo`);
    for (const c of p.cores) assert.ok(Object.hasOwn(loja.cores, c), `${quem}: a cor ${c} tem nome`);
    for (const a of p.aromas) assert.ok(Object.hasOwn(loja.aromas, a), `${quem}: o aroma ${a} tem nome`);
    if (p.texto !== null) {
      // `palavras` (o máximo de palavras) só vem nas velas que o têm: as travessas coração, 9 dez 2026
      assert.deepEqual(Object.keys(p.texto).filter((k) => k !== 'palavras').sort(), ['max', 'obrigatorio', 'rotulo'], `${quem}: o texto`);
      if ('palavras' in p.texto) assert.ok(Number.isInteger(p.texto.palavras) && p.texto.palavras > 0, `${quem}: o máximo de palavras`);
      assert.ok(typeof p.texto.rotulo === 'string' && p.texto.rotulo.trim(), `${quem}: o rótulo do texto`);
      assert.ok(Number.isInteger(p.texto.max) && p.texto.max > 0, `${quem}: o máximo do texto`);
      assert.equal(typeof p.texto.obrigatorio, 'boolean', `${quem}: obrigatório`);
    }
    assert.equal(typeof p.obs, 'boolean', `${quem}: obs`);
  }
  // as regras dos estados dependem destes ids: «enviada» é dos CTT, «pronta» e «entregue» da mão e da recolha
  assert.deepEqual(loja.entregas.map((e) => e.id).sort(), [...ENTREGAS_POR_CTT, ...ENTREGAS_SEM_CTT].sort(), `${nome}: as entregas`);
  for (const e of loja.entregas) {
    assert.deepEqual(Object.keys(e).sort(), ['frase', 'id', 'morada', 'nome', 'preco'], `${nome}: a entrega ${e.id}`);
    assert.ok(typeof e.preco === 'number' && e.preco >= 0 && typeof e.morada === 'boolean', `${nome}: a entrega ${e.id}`);
  }
  assert.equal(loja.entregas.find((e) => e.id === 'recolha').morada, false, `${nome}: a recolha não leva morada`);
  for (const id of loja.pagamentos) assert.ok(Object.hasOwn(METODO_STRIPE, id), `${nome}: o meio ${id} tem meio na Stripe`);
  assert.ok(typeof loja.desconto.codigo === 'string' && loja.desconto.codigo.trim() && Number.isFinite(loja.desconto.percentagem), `${nome}: o código`);
  for (const q of loja.quantidade) assert.ok(Number.isInteger(q.min) && Number.isFinite(q.percentagem), `${nome}: os escalões`);
  assert.ok(Number.isFinite(loja.prazo.unidades) && loja.prazo.curto.trim() && loja.prazo.longo.trim(), `${nome}: o prazo`);
  for (const k of ['nome', 'nif', 'email']) assert.ok(typeof loja.empresa[k] === 'string' && loja.empresa[k].trim(), `${nome}: empresa.${k}`);
}

test('o loja.json publicado (ou a cópia congelada, sem build) tem a forma que o Worker conhece', () => {
  const publicada = lojaPublicada();
  conferirForma(lojaBase(), publicada ? '_site/loja.json' : 'test/loja.json');
  if (!publicada) console.log('# sem _site/loja.json: só a cópia congelada (corra o build do site para conferir a publicada)');
});

test('a cópia congelada (test/loja.json) tem a forma da publicada, e os produtos congelados existem lá com as mesmas escolhas', () => {
  const congelada = lojaCongelada();
  conferirForma(congelada, 'test/loja.json');
  const publicada = lojaPublicada();
  if (!publicada) return;
  for (const p of congelada.produtos) {
    const vivo = publicada.produtos.find((x) => x.id === p.id);
    if (!vivo) { console.log(`# ${p.id} já não está no site (os cenários usam a cópia)`); continue; }
    // os preços mudam no painel: só a forma das escolhas se compara
    assert.equal(typeof vivo.personalizado, typeof p.personalizado, p.id);
    assert.equal(vivo.texto === null, p.texto === null, `${p.id}: com ou sem texto`);
  }
});

test('cada vela que o site vende hoje encomenda-se no Worker (a primeira cor, o primeiro aroma, um texto que cabe)', async () => {
  const loja = lojaBase();
  rede = redeFalsa({ loja });
  const env = envFalso();
  const aVenda = loja.produtos.filter((p) => typeof p.preco === 'number');
  assert.ok(aVenda.length > 0);
  for (const p of aVenda) {
    const cabe = p.texto ? 'Ana Rita Sousa e Rui'.split(' ').slice(0, p.texto.palavras || 99).join(' ').slice(0, p.texto.max).trim() : '';
    const linha = { produto: p.id, cor: p.cores[0] || '', aroma: p.aromas[0] || '', texto: cabe, obs: p.obs ? 'Sem pressa.' : '', qtd: p.minimo };
    const pedido = pedidoValido({ linhas: [linha], entrega: 'recolha', cliente: clienteValido({ email: `${p.id}@exemplo.pt` }) }, loja);
    const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedido });
    assert.equal(r.status, 200, `${p.id}: ${r.texto}`);
  }
});

test('lerLoja: a versão 1 lê-se; outra versão, HTTP de erro, não-JSON ou sem entregas lançam com a razão', async () => {
  const env = envFalso();
  const semVersao = lojaDeEnsaio();
  delete semVersao.versao;
  const casos = [
    [lojaDeEnsaio({ versao: 2 }), /versão 2, e o Worker só conhece a 1/],
    [semVersao, /versão null/],
    [lojaDeEnsaio({ versao: '1' }), /versão "1"/],
    [null, /HTTP 404/],
    ['<html>não é json</html>', /não é JSON/],
    [[1, 2], /sem a forma esperada/],
    [lojaDeEnsaio({ produtos: {} }), /sem a lista dos produtos/],
    [lojaDeEnsaio({ entregas: [{ id: 'ctt', preco: '5,90' }] }), /as entregas não têm a forma esperada/],
    [lojaDeEnsaio({ pagamentos: 'mbway' }), /sem os meios de pagamento/],
  ];
  for (const [loja, razao] of casos) {
    rede = redeFalsa({ loja });
    await assert.rejects(lerLoja(env), razao);
    rede.repor();
  }
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  assert.equal((await lerLoja(env)).versao, 1);
});

test('o loja.json lê-se com a cache da Cloudflare a 60 s, de CATALOGO_URL quando o há', async () => {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  await lerLoja(envFalso());
  assert.equal(rede.chamadas[0].url, 'https://chamaecalma.pt/loja.json');
  assert.deepEqual(rede.chamadas[0].init.cf, { cacheTtl: 60, cacheEverything: true });
  rede.repor();
  const vistos = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => { vistos.push(String(url)); return Response.json(lojaDeEnsaio()); };
  try {
    await lerLoja(envFalso({ SITE_URL: 'http://127.0.0.1:8985', CATALOGO_URL: 'https://chamaecalma.pt/loja.json' }));
    await lerLoja(envFalso({ SITE_URL: 'http://127.0.0.1:8985/' }));
  } finally { globalThis.fetch = original; }
  assert.deepEqual(vistos, ['https://chamaecalma.pt/loja.json', 'http://127.0.0.1:8985/loja.json']);
});

test('um loja.json de outra versão pára as encomendas (503) e a /painel/saude diz porquê', async () => {
  rede = redeFalsa({ loja: lojaDeEnsaio({ versao: 2 }) });
  const env = envFalso();
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido() });
  assert.equal(r.status, 503);
  assert.deepEqual(r.json, { erro: 'Não consegui confirmar os preços agora. Tente daqui a um minuto.' });
  assert.equal(rede.stripe.pedidos.length, 0, 'sem sessão na Stripe');
  const s = await pedir(worker, env, 'GET', '/painel/saude', { cabecalhos: bearer() });
  assert.equal(s.status, 200);
  assert.match(s.json.catalogo, /versão 2, e o Worker só conhece a 1/);
});
