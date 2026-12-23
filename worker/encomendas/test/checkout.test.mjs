/* O /checkout de ponta a ponta: as contas (os escalões de quantidade, mesmo fora de ordem e nos empates, o código
   contra a quantidade, os portes de cada entrega), o 409 quando o total do site não bate, a sessão da Stripe (o meio
   escolhido, em português, meia hora, uma linha por vela, os portes à parte, o desconto num cupão de uso único), a
   encomenda gravada (§4), o CORS, o travão e as falhas (sem chave, a Stripe em baixo, o objeto em baixo). */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { RE_ID, RE_CHAVE } from '../encomenda.js';
import { DURACAO_SESSAO_SEGUNDOS, MARGEM_SESSAO_SEGUNDOS } from '../stripe.js';
import { lojaDeEnsaio, envFalso, redeFalsa, pedir, pedidoValido, pedidoComCodigo, clienteValido, linhaValida, lerDoObjecto, registar, ORIGEM } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

/* N velas «Floco de neve» (5,99 €, só com aroma) e, com `codigo`, o PRIMEIRA5; o total é o que o Worker tem de dar. */
const flocos = (qtd, sobre = {}) => ({ linhas: [{ produto: 'floco-de-neve', cor: '', aroma: 'canela', texto: '', obs: '', qtd }], ...sobre });

async function checkout(pedido, { loja = lojaDeEnsaio(), env = envFalso() } = {}) {
  rede = redeFalsa({ loja });
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedido });
  const enc = r.status === 200 ? await lerDoObjecto(env, r.json.encomenda) : null;
  const res = { r, enc, env, stripe: rede.stripe };
  rede.repor();
  rede = null;
  return res;
}

test('a resposta do contrato: o número, a chave, o endereço da Stripe e o total', async () => {
  const { r, enc } = await checkout(pedidoValido());
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(Object.keys(r.json).sort(), ['chave', 'encomenda', 'total_cents', 'url']);
  assert.match(r.json.encomenda, RE_ID);
  assert.match(r.json.encomenda, /^CC-\d{8}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
  assert.match(r.json.chave, RE_CHAVE);
  assert.match(r.json.url, /^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/);
  assert.equal(r.json.total_cents, 4089);
  assert.equal(enc.estado, 'pendente');
});

test('as contas do contrato: 34,99 € + 5,90 € de CTT; com o PRIMEIRA5, −1,75 € (round(3499 × 5 %) = 175) → 39,14 €', async () => {
  const sem = await checkout(pedidoValido({ total_cents: 4089 }));
  assert.equal(sem.r.status, 200, sem.r.texto);
  assert.equal(sem.enc.subtotal_cents, 3499);
  assert.equal(sem.enc.desconto, null);
  assert.equal(sem.enc.portes_cents, 590);
  assert.equal(sem.enc.total_cents, 4089);
  const com = await checkout(pedidoComCodigo({ total_cents: 3914 }));
  assert.equal(com.r.status, 200, com.r.texto);
  assert.deepEqual(com.enc.desconto, { tipo: 'codigo', codigo: 'PRIMEIRA5', percentagem: 5, cents: 175 });
  assert.equal(com.enc.total_cents, 3914);
});

test('os escalões de quantidade: 30 → 0 %, 31 → 5 %, 50 → 5 %, 51 → 10 %, 99 → 10 %, 100 → 15 % (e a ordem da lista não conta)', async () => {
  const casos = [[30, 0], [31, 5], [50, 5], [51, 10], [99, 10], [100, 15], [500, 15]];
  const desordenada = lojaDeEnsaio({ quantidade: [{ min: 100, percentagem: 15 }, { min: 31, percentagem: 5 }, { min: 51, percentagem: 10 }] });
  for (const loja of [lojaDeEnsaio(), desordenada]) {
    for (const [qtd, pct] of casos) {
      const subtotal = 599 * qtd;
      const desconto = Math.round((subtotal * pct) / 100);
      const total = subtotal - desconto;   // recolha: sem portes
      const { r, enc } = await checkout(flocos(qtd, { entrega: 'recolha', pagamento: 'cartao', cliente: clienteValido(), codigo: '', total_cents: total }), { loja });
      assert.equal(r.status, 200, `${qtd}: ${r.texto}`);
      assert.equal(enc.total_cents, total, `${qtd} unidades`);
      assert.deepEqual(enc.desconto, pct ? { tipo: 'quantidade', percentagem: pct, cents: desconto } : null, `${qtd} unidades`);
      assert.equal(enc.unidades, qtd);
    }
  }
});

test('o código contra a quantidade: não se somam; vale o maior; num empate fica o de quantidade (e o código não se gasta)', async () => {
  // 10 unidades: só o código (5 %)
  let x = await checkout(flocos(10, { entrega: 'recolha', pagamento: 'cartao', cliente: clienteValido(), codigo: 'PRIMEIRA5', total_cents: 5990 - 300 }));
  assert.equal(x.r.status, 200, x.r.texto);
  assert.deepEqual(x.enc.desconto, { tipo: 'codigo', codigo: 'PRIMEIRA5', percentagem: 5, cents: 300 });
  // 31 unidades: 5 % de quantidade = 5 % do código → empate → «Desconto de quantidade», sem reserva
  x = await checkout(flocos(31, { entrega: 'recolha', pagamento: 'cartao', cliente: clienteValido(), codigo: 'PRIMEIRA5', total_cents: 18569 - 928 }));
  assert.equal(x.r.status, 200, x.r.texto);
  assert.deepEqual(x.enc.desconto, { tipo: 'quantidade', percentagem: 5, cents: 928 });
  assert.equal(x.env.CODIGOS.instancias.size, 0, 'o código não se reservou');
  // 51 unidades: 10 % de quantidade ganha ao código
  x = await checkout(flocos(51, { entrega: 'recolha', pagamento: 'cartao', cliente: clienteValido(), codigo: 'PRIMEIRA5', total_cents: 30549 - 3055 }));
  assert.equal(x.r.status, 200, x.r.texto);
  assert.deepEqual(x.enc.desconto, { tipo: 'quantidade', percentagem: 10, cents: 3055 });
  // um código maior do que o escalão ganha-lhe (a percentagem do loja.json muda)
  x = await checkout(flocos(31, { entrega: 'recolha', pagamento: 'cartao', cliente: clienteValido(), codigo: 'PRIMEIRA5', total_cents: 18569 - 1300 }), { loja: lojaDeEnsaio({ desconto: { codigo: 'PRIMEIRA5', percentagem: 7, frase: '' } }) });
  assert.equal(x.r.status, 200, x.r.texto);
  assert.deepEqual(x.enc.desconto, { tipo: 'codigo', codigo: 'PRIMEIRA5', percentagem: 7, cents: 1300 });
});

test('os portes de cada entrega: CTT 5,90 €, ilhas 8,90 €, em mão 3,50 €, recolha 0 € (sem linha de portes na Stripe)', async () => {
  for (const [entrega, portes] of [['ctt', 590], ['ctt-ilhas', 890], ['mao', 350], ['recolha', 0]]) {
    const cliente = entrega === 'ctt-ilhas' ? clienteValido({ codigoPostal: '9000-018', localidade: 'Funchal' }) : clienteValido();
    const { r, enc, stripe } = await checkout(pedidoValido({ entrega, cliente, total_cents: 3499 + portes }));
    assert.equal(r.status, 200, `${entrega}: ${r.texto}`);
    assert.equal(enc.portes_cents, portes);
    assert.equal(enc.entrega, entrega);
    const p = stripe.sessoes.values().next().value.params;
    const nomes = [...p.keys()].filter((k) => /^line_items\[\d+\]\[price_data\]\[product_data\]\[name\]$/.test(k)).map((k) => p.get(k));
    if (portes) assert.deepEqual(nomes, ['Anos de Casado', `Portes: ${enc.entrega_nome}`]);
    else assert.deepEqual(nomes, ['Anos de Casado'], 'sem portes, sem linha');
  }
});

test('409 quando o total do site não bate (um preço mudou entretanto), com a frase do contrato; sem Stripe nem escritas', async () => {
  const { r, stripe, env } = await checkout(pedidoValido({ total_cents: 4088 }));
  assert.equal(r.status, 409);
  assert.deepEqual(r.json, { erro: 'Os preços mudaram entretanto. Confirme o total e carregue outra vez em «Encomendar e pagar».' });
  assert.equal(stripe.pedidos.length, 0);
  assert.equal(env.ORDERS.escritas, 0);
  // o preço mudou no loja.json publicado: o total antigo do site dá 409
  const maisCaro = lojaDeEnsaio();
  maisCaro.produtos.find((p) => p.id === 'anos-de-casado').preco = 36.5;
  assert.equal((await checkout(pedidoValido({ total_cents: 4089 }), { loja: maisCaro })).r.status, 409);
  assert.equal((await checkout(pedidoValido({ total_cents: 3650 + 590 }), { loja: maisCaro })).r.status, 200);
});

test('a sessão da Stripe (§2): o meio escolhido, em português, meia hora, os endereços de volta, uma linha por vela com as escolhas, o cupão', async () => {
  const antes = Math.floor(Date.now() / 1000);
  const pedido = pedidoComCodigo({
    linhas: [linhaValida(), { produto: 'calma-de-lavanda', cor: '', aroma: '', texto: '', obs: '', qtd: 2 }],
    pagamento: 'multibanco',
  });
  const { r, enc, stripe } = await checkout(pedido);
  assert.equal(r.status, 200, r.texto);
  const s = stripe.sessoes.get(enc.stripe.session_id);
  const p = s.params;
  assert.equal(p.get('ui_mode'), 'hosted_page');
  assert.equal(p.get('mode'), 'payment');
  assert.equal(p.get('locale'), 'pt');
  assert.deepEqual(p.getAll('payment_method_types[]'), ['multibanco']);
  assert.equal(p.get('customer_email'), 'ana.sousa@exemplo.pt');
  assert.equal(p.get('client_reference_id'), enc.encomenda);
  assert.equal(p.get('metadata[encomenda]'), enc.encomenda);
  assert.equal(p.get('payment_intent_data[metadata][encomenda]'), enc.encomenda);
  assert.equal(p.get('payment_intent_data[description]'), `Encomenda ${enc.encomenda} — Chama & Calma`);
  assert.equal(p.get('success_url'), `https://chamaecalma.pt/encomenda/obrigado/?e=${enc.encomenda}&c=${enc.chave}&s={CHECKOUT_SESSION_ID}`);
  assert.equal(p.get('cancel_url'), `https://chamaecalma.pt/encomenda/?cancelado=${enc.encomenda}&c=${enc.chave}`);
  const expira = Number(p.get('expires_at'));
  assert.ok(expira >= antes + DURACAO_SESSAO_SEGUNDOS && expira <= antes + DURACAO_SESSAO_SEGUNDOS + MARGEM_SESSAO_SEGUNDOS + 5, `expira em ${expira - antes} s`);
  assert.equal(s.idem, `chk_${enc.encomenda}`);
  // as linhas: a vela com as escolhas na descrição (a cor, o aroma e o texto), a outra sem descrição, e os portes
  assert.equal(p.get('line_items[0][quantity]'), '1');
  assert.equal(p.get('line_items[0][price_data][currency]'), 'eur');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '3499');
  assert.equal(p.get('line_items[0][price_data][product_data][name]'), 'Anos de Casado');
  assert.equal(p.get('line_items[0][price_data][product_data][description]'), 'Bege · Alecrim · «Ana & Rui»');
  assert.equal(p.get('line_items[1][quantity]'), '2');
  assert.equal(p.get('line_items[1][price_data][unit_amount]'), '1599');
  assert.equal(p.get('line_items[1][price_data][product_data][description]'), null, 'sem escolhas, sem descrição');
  assert.equal(p.get('line_items[2][price_data][product_data][name]'), 'Portes: Envio por CTT');
  assert.equal(p.get('line_items[2][price_data][unit_amount]'), '590');
  assert.ok(![...p.values()].some((v) => v.includes('25 anos')), 'as observações não vão para a Stripe');
  assert.ok(![...p.values()].some((v) => v.includes('912 345 678') || v.includes('123456789') || v.includes('Rua das Flores')), 'nem o telefone, o NIF ou a morada');
  // o desconto: um cupão de uso único com o valor calculado aqui
  assert.equal(stripe.cupoes.length, 1);
  const c = stripe.cupoes[0];
  assert.equal(c.params.get('amount_off'), String(Math.round(((3499 + 3198) * 5) / 100)));
  assert.equal(c.params.get('currency'), 'eur');
  assert.equal(c.params.get('duration'), 'once');
  assert.equal(c.params.get('max_redemptions'), '1');
  assert.equal(c.params.get('name'), 'Código PRIMEIRA5 (5%)');
  assert.equal(c.idem, `cup_${enc.encomenda}`);
  assert.equal(p.get('discounts[0][coupon]'), c.id);
  // o total da Stripe é o da encomenda: (as linhas + os portes) − o cupão
  assert.equal(3499 + 2 * 1599 + 590 - Number(c.params.get('amount_off')), enc.total_cents);
});

test('cada meio de pagamento abre a página só com ele: mbway → mb_way, multibanco → multibanco, cartao → card', async () => {
  for (const [pagamento, metodo] of [['mbway', 'mb_way'], ['multibanco', 'multibanco'], ['cartao', 'card']]) {
    const { r, enc, stripe } = await checkout(pedidoValido({ pagamento }));
    assert.equal(r.status, 200, r.texto);
    assert.deepEqual(stripe.sessoes.get(enc.stripe.session_id).params.getAll('payment_method_types[]'), [metodo]);
    assert.equal(enc.pagamento, pagamento);
  }
  // um meio que o loja.json já não mostra recusa-se
  const { r } = await checkout(pedidoValido({ pagamento: 'cartao' }), { loja: lojaDeEnsaio({ pagamentos: ['mbway'] }) });
  assert.deepEqual(r.json, { erro: 'Escolha a forma de pagamento.', campo: 'pagamento' });
});

test('a encomenda gravada tem a forma do §4 (com o nome da entrega, o prazo e quem vende), e os índices no KV', async () => {
  const pedido = pedidoComCodigo();
  const { r, enc, env } = await checkout(pedido);
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(Object.keys(enc).sort(), ['actualizada_em', 'avisos', 'chave', 'cliente', 'criada_em', 'desconto', 'empresa', 'encomenda', 'entrega', 'entrega_nome', 'estado', 'historico', 'linhas', 'notas_painel', 'pagamento', 'portes_cents', 'prazo', 'stripe', 'subtotal_cents', 'termos', 'total_cents', 'unidades', 'v', 'versao'].sort());
  assert.equal(enc.v, 1);
  assert.equal(enc.versao, 1);
  assert.deepEqual(enc.linhas, [{ produto: 'anos-de-casado', nome: 'Anos de Casado', qtd: 1, cor: 'bege', aroma: 'alecrim', texto: 'Ana & Rui', obs: '25 anos', escolhas: ['«Ana & Rui»', 'Bege', 'Alecrim'], personalizado: true, unidade_cents: 3499, total_cents: 3499 }]);
  assert.equal(enc.entrega_nome, 'Envio por CTT');
  assert.equal(enc.prazo, 'Envio ou entrega em até 72 horas.');
  assert.deepEqual(enc.empresa, { nome: 'Velas de Ensaio, Unipessoal Lda.', nif: '500000000', email: 'loja@exemplo.pt' });
  assert.deepEqual(enc.cliente, { nome: 'Ana Maria Sousa', email: 'ana.sousa@exemplo.pt', telefone: '912 345 678', nif: '123456789', morada: 'Rua das Flores, 10, 2.º Esq.', codigoPostal: '2735-000', localidade: 'Agualva-Cacém' });
  assert.deepEqual(enc.termos, { pagina: 'https://chamaecalma.pt/termos/', aceites_em: enc.criada_em });
  assert.deepEqual(enc.historico, [{ em: enc.criada_em, estado: 'pendente', por: 'site' }]);
  assert.deepEqual(enc.stripe, { session_id: enc.stripe.session_id });
  assert.deepEqual(enc.avisos, {});
  assert.deepEqual(enc.notas_painel, []);
  // o dia do id é o de Lisboa
  assert.match(enc.encomenda, new RegExp(`^CC-${enc.criada_em.slice(0, 4)}`));
  // o KV: a cópia com os metadados da lista, e o índice da sessão
  const kv = env.ORDERS.dados.get(`order:${enc.encomenda}`);
  assert.deepEqual(JSON.parse(kv.valor), enc);
  assert.equal(kv.metadata.estado, 'pendente');
  assert.equal(kv.metadata.telefone, '912 345 678');
  assert.equal(env.ORDERS.dados.get(`session:${enc.stripe.session_id}`).valor, enc.encomenda);
  // mais de 10 unidades: o prazo longo
  const muitas = await checkout(flocos(11, { entrega: 'recolha', pagamento: 'cartao', cliente: clienteValido(), codigo: '', total_cents: 599 * 11 }));
  assert.equal(muitas.enc.prazo, 'Mais de 10 unidades: entrega prevista em 10 dias.');
});

test('sem a STRIPE_SECRET_KEY: 503 «O pagamento no site ainda não está ligado.», sem ler o loja.json', async () => {
  const { r, stripe, env } = await checkout(pedidoValido(), { env: envFalso({ STRIPE_SECRET_KEY: '' }) });
  assert.equal(r.status, 503);
  assert.deepEqual(r.json, { erro: 'O pagamento no site ainda não está ligado.' });
  assert.equal(stripe.pedidos.length, 0);
  assert.equal(env.ORDERS.escritas, 0);
});

test('o loja.json por ler: 503 com a frase; a Stripe recusa a sessão: 502 e nada gravado; o objeto em baixo: 503 e a página fecha-se', async () => {
  let x = await checkout(pedidoValido(), { loja: null });
  assert.equal(x.r.status, 503);
  assert.deepEqual(x.r.json, { erro: 'Não consegui confirmar os preços agora. Tente daqui a um minuto.' });

  rede = redeFalsa();
  rede.stripe.falhas.sessao = () => Response.json({ error: { message: 'Invalid payment_method_types' } }, { status: 400 });
  const env = envFalso();
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido() });
  assert.equal(r.status, 502);
  assert.deepEqual(r.json, { erro: 'Não consegui abrir o pagamento. Tente outra vez daqui a pouco.' });
  assert.equal(env.ORDERS.escritas, 0, 'nada gravado');
  rede.repor();

  rede = redeFalsa();
  const env2 = envFalso();
  env2.ENCOMENDA.antes = (id, corpo) => { if (corpo.op === 'gravar') throw new Error('o objeto não respondeu'); };
  const r2 = await pedir(worker, env2, 'POST', '/checkout', { corpo: pedidoValido() });
  assert.equal(r2.status, 503);
  assert.deepEqual(r2.json, { erro: 'Não consegui registar a encomenda agora. Tente daqui a pouco.' });
  const [sessao] = [...rede.stripe.sessoes.values()];
  assert.equal(sessao.status, 'expired', 'a página da Stripe fecha-se: ninguém paga uma encomenda que não ficou registada');
});

test('o travão: o binding da Cloudflare diz que não → 429; sem binding (ou a falhar), o de memória trava ao 11.º pedido do mesmo IP', async () => {
  rede = redeFalsa();
  const env = envFalso({ TRAVAO_CHECKOUT: { limit: async () => ({ success: false }) } });
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido() });
  assert.equal(r.status, 429);
  assert.deepEqual(r.json, { erro: 'Foram muitos pedidos seguidos. Espere um minuto e tente outra vez.' });
  assert.equal(rede.stripe.pedidos.length, 0);

  const avariado = envFalso({ TRAVAO_CHECKOUT: { limit: async () => { throw new Error('em baixo'); } } });
  const estados = [];
  for (let i = 0; i < 11; i++) {
    const x = await pedir(worker, avariado, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { 'CF-Connecting-IP': '2001:db8:1:2:3:4:5:6' } });
    estados.push(x.status);
  }
  assert.deepEqual(estados, [...Array(10).fill(400), 429]);
  // a mesma rede /64 do IPv6 conta junta
  const outro = await pedir(worker, avariado, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { 'CF-Connecting-IP': '2001:db8:1:2:ffff::1' } });
  assert.equal(outro.status, 429);
  // e o binding conta pela chave da rede
  const chaves = [];
  const contado = envFalso({ TRAVAO_CHECKOUT: { limit: async ({ key }) => { chaves.push(key); return { success: true }; } } });
  await pedir(worker, contado, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { 'CF-Connecting-IP': '2001:DB8:1:2:3:4:5:6' } });
  await pedir(worker, contado, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { 'CF-Connecting-IP': '198.51.100.7' } });
  assert.deepEqual(chaves, ['checkout:2001:db8:1:2::/64', 'checkout:198.51.100.7']);
});

test('CORS: só as origens de ALLOWED_ORIGINS; OPTIONS nas rotas públicas; outra origem 403; sem Origin segue sem cabeçalhos', async () => {
  rede = redeFalsa();
  const env = envFalso({ ALLOWED_ORIGINS: `${ORIGEM}, http://127.0.0.1:8985` });
  for (const rota of ['/checkout', '/encomenda', '/encomenda/desistir']) {
    const o = await pedir(worker, env, 'OPTIONS', rota, { cabecalhos: { Origin: ORIGEM } });
    assert.equal(o.status, 204, rota);
    assert.equal(o.headers.get('Access-Control-Allow-Origin'), ORIGEM);
    assert.equal(o.headers.get('Access-Control-Allow-Methods'), 'GET, POST, OPTIONS');
    assert.equal(o.headers.get('Vary'), 'Origin');
  }
  assert.equal((await pedir(worker, env, 'OPTIONS', '/painel/saude', { cabecalhos: { Origin: ORIGEM } })).status, 401, 'o painel não é para browsers');
  assert.equal((await pedir(worker, env, 'OPTIONS', '/outra', { cabecalhos: { Origin: ORIGEM } })).status, 404);
  const ensaio = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(), cabecalhos: { Origin: 'http://127.0.0.1:8985' } });
  assert.equal(ensaio.status, 200);
  assert.equal(ensaio.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:8985');
  const fora = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(), cabecalhos: { Origin: 'https://outro.exemplo' } });
  assert.equal(fora.status, 403);
  assert.deepEqual(fora.json, { erro: 'Origem não autorizada.' });
  const semOrigem = await pedir(worker, env, 'GET', '/');
  assert.deepEqual(semOrigem.json, { ok: true, servico: 'chama-e-calma-encomendas' });
  assert.equal(semOrigem.headers.get('Access-Control-Allow-Origin'), null);
  // os erros também levam o CORS (o browser só os lê assim)
  const erro = await pedir(worker, env, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { Origin: ORIGEM } });
  assert.equal(erro.headers.get('Access-Control-Allow-Origin'), ORIGEM);
  assert.equal((await pedir(worker, env, 'GET', '/checkout')).status, 405);
  assert.deepEqual((await pedir(worker, env, 'GET', '/nada')).json, { erro: 'Rota desconhecida.' });
});

test('um erro não previsto: 500 com a frase (e o CORS), sem rebentar', async () => {
  rede = redeFalsa();
  const env = envFalso();
  env.ENCOMENDA.antes = () => { throw new Error('rebentou'); };
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(), cabecalhos: { Origin: ORIGEM } });
  assert.equal(r.status, 500);
  assert.deepEqual(r.json, { erro: 'Não consegui tratar o pedido agora. Tente outra vez daqui a pouco.' });
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGEM);
});

test('dois pedidos iguais seguidos são duas encomendas, com números e sessões diferentes', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const a = await registar(worker, env);
  const b = await registar(worker, env);
  assert.notEqual(a.encomenda, b.encomenda);
  assert.notEqual(a.sessao, b.sessao);
});
