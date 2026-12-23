/* As validações do /checkout (docs/ENCOMENDAS.md, §2): cada recusa com a frase, o `campo` que o formulário do site
   conhece e, nas linhas do cesto, a `linha`; e as peças: limpar, o NIF, o telemóvel, o código postal, o email canónico
   e a hora de Lisboa. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { limpar, nifValido, telefoneValido, emailCanonico, emailValido, hojeLisboa, horaDeLisboa, validarPedido, ErroDoPedido, cortar } from '../validar.js';
import { lojaDeEnsaio, envFalso, redeFalsa, pedir, pedidoValido, pedidoComCodigo, clienteValido, linhaValida, lerDoObjecto } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

test('limpar: controlo → espaço, invisíveis fora (os juntores dos emojis ficam), espaços juntos, só-juntores → vazio', () => {
  assert.equal(limpar('  Ana \t  Rui  '), 'Ana Rui');
  assert.equal(limpar('Ana​⁠Rui'), 'AnaRui', 'os espaços de largura zero e o word joiner saem');
  assert.equal(limpar('‮Ana'), 'Ana', 'as marcas de direção saem');
  assert.equal(limpar('Ana\u0000Rui'), 'Ana Rui');
  assert.equal(limpar('👩‍👩‍👧'), '👩‍👩‍👧', 'o ZWJ de um emoji fica');
  assert.equal(limpar('‍‌ '), '', 'só juntores é vazio');
  assert.equal(limpar('linha 1\r\n\r\n\r\nlinha 2', Infinity, { linhas: true }), 'linha 1\n\nlinha 2');
  assert.equal(limpar({ a: 1 }), '');
  assert.equal(limpar(['x']), '');
  assert.equal(limpar(12), '12');
  assert.equal(cortar('ab😀', 3), 'ab', 'não parte um emoji ao meio');
});

test('o NIF: 9 algarismos com o de controlo certo (módulo 11)', () => {
  for (const nif of ['123456789', '500000000', '245678905', '999999990']) assert.ok(nifValido(nif), nif);
  for (const nif of ['123456780', '12345678', '1234567890', '023456789', 'abcdefghi', '']) assert.ok(!nifValido(nif), nif);
  assert.ok(nifValido(' 123 456 789 '));
});

test('o telemóvel: 9 a 15 algarismos, só com «+» e espaços', () => {
  for (const t of ['912345678', '912 345 678', '+351 912 345 678', '00351912345678']) assert.ok(telefoneValido(t), t);
  for (const t of ['91234567', '9123-45678', '(91) 2345678', '+351 912 345 678 999 1', 'nove']) assert.ok(!telefoneValido(t), t);
});

test('o email canónico (a reserva do código): minúsculas, sem «+etiqueta», e sem pontos no Gmail', () => {
  assert.equal(emailCanonico(' Ana.Sousa+loja@Gmail.com '), 'anasousa@gmail.com');
  assert.equal(emailCanonico('ana.sousa@googlemail.com'), 'anasousa@gmail.com');
  assert.equal(emailCanonico('Ana.Sousa+x@Exemplo.pt'), 'ana.sousa@exemplo.pt', 'fora do Gmail os pontos contam');
  assert.ok(emailValido('ana@exemplo.pt'));
  assert.ok(!emailValido('ana@exemplo'));
  assert.ok(!emailValido(`${'a'.repeat(160)}@exemplo.pt`));
});

test('o dia de Lisboa: no verão, a meia-noite e meia de Lisboa já é o dia seguinte; no inverno, Lisboa = UTC', () => {
  assert.equal(hojeLisboa(new Date('2026-07-14T23:30:00Z')), '2026-07-15');
  assert.equal(hojeLisboa(new Date('2026-12-07T23:30:00Z')), '2026-12-07');
  assert.equal(hojeLisboa(new Date('2026-03-29T00:59:59Z')), '2026-03-29', 'ainda inverno');
  assert.equal(horaDeLisboa(new Date('2026-03-29T01:00:00Z')).getUTCHours(), 2, 'a hora de verão começa às 01:00 UTC');
  assert.equal(horaDeLisboa(new Date('2026-10-25T01:00:00Z')).getUTCHours(), 1, 'e acaba às 01:00 UTC');
});

/* Cada recusa do §2, pelo /checkout: [o que muda no pedido, o campo, a linha, a frase]. */
const ANOS = 'Anos de Casado';
const comLinha = (sobre, extra = {}) => ({ linhas: [linhaValida(sobre)], ...extra });
const RECUSAS = [
  // o cesto
  [{ linhas: [] }, 'linhas', null, 'O cesto está vazio.'],
  [{ linhas: 'x' }, 'linhas', null, 'O cesto está vazio.'],
  [{ linhas: Array.from({ length: 51 }, () => linhaValida()) }, 'linhas', null, 'O cesto tem mais de 50 linhas: divida a encomenda em duas.'],
  // cada linha
  [{ linhas: [linhaValida(), 'x'] }, 'linhas', 1, 'Uma das velas do cesto não se reconhece: tire-a do cesto e junte-a outra vez.'],
  [comLinha({ produto: 'vela-que-nao-existe' }), 'linhas', 0, 'Uma das velas do cesto já não se vende no site: tire-a do cesto para continuar.'],
  [comLinha({ produto: 'constructor' }), 'linhas', 0, 'Uma das velas do cesto já não se vende no site: tire-a do cesto para continuar.'],
  [comLinha({ qtd: 0 }), 'linhas', 0, `A quantidade de «${ANOS}» vai de 1 a 500: mude-a no cesto.`],
  [comLinha({ qtd: 501 }), 'linhas', 0, `A quantidade de «${ANOS}» vai de 1 a 500: mude-a no cesto.`],
  [comLinha({ qtd: 1.5 }), 'linhas', 0, `A quantidade de «${ANOS}» vai de 1 a 500: mude-a no cesto.`],
  [comLinha({ qtd: '2' }), 'linhas', 0, `A quantidade de «${ANOS}» vai de 1 a 500: mude-a no cesto.`],
  [comLinha({ cor: '' }), 'linhas', 0, `Falta a cor de «${ANOS}»: tire-a do cesto e junte-a outra vez.`],
  [comLinha({ cor: 'roxo' }), 'linhas', 0, `A cor escolhida para «${ANOS}» já não está disponível: tire-a do cesto e junte-a outra vez.`],
  [comLinha({ cor: 'rosa' }), 'linhas', 0, `A cor escolhida para «${ANOS}» já não está disponível: tire-a do cesto e junte-a outra vez.`],
  [comLinha({ cor: ['bege'] }), 'linhas', 0, `A cor escolhida para «${ANOS}» já não está disponível: tire-a do cesto e junte-a outra vez.`],
  [comLinha({ produto: 'calma-de-lavanda', cor: 'bege', aroma: '', texto: '', obs: '' }), 'linhas', 0, '«Calma de Lavanda» já não tem escolha de cor: tire-a do cesto e junte-a outra vez.'],
  [comLinha({ aroma: '' }), 'linhas', 0, `Falta o aroma de «${ANOS}»: tire-a do cesto e junte-a outra vez.`],
  [comLinha({ aroma: 'morango' }), 'linhas', 0, `O aroma escolhido para «${ANOS}» já não está disponível: tire-a do cesto e junte-a outra vez.`],
  [comLinha({ produto: 'calma-de-lavanda', cor: '', aroma: 'lavanda', texto: '', obs: '' }), 'linhas', 0, '«Calma de Lavanda» já não tem escolha de aroma: tire-a do cesto e junte-a outra vez.'],
  [comLinha({ texto: '' }), 'linhas', 0, `Falta o texto de «${ANOS}» (Nomes do casal): tire-a do cesto e junte-a outra vez.`],
  [comLinha({ texto: ' ​‍ ' }), 'linhas', 0, `Falta o texto de «${ANOS}» (Nomes do casal): tire-a do cesto e junte-a outra vez.`],
  [comLinha({ texto: 'A'.repeat(25) }), 'linhas', 0, `O texto de «${ANOS}» tem mais de 24 caracteres: tire-a do cesto e junte-a outra vez com um texto mais curto.`],
  [comLinha({ produto: 'barra-love-you', cor: 'branco', texto: 'Ana' }), 'linhas', 0, '«Barra «Love you»» já não leva texto: tire-a do cesto e junte-a outra vez.'],
  [comLinha({ obs: 'x'.repeat(301) }), 'linhas', 0, `As observações de «${ANOS}» têm mais de 300 caracteres: tire-a do cesto e junte-a outra vez com menos texto.`],
  [comLinha({ produto: 'calma-de-lavanda', cor: '', aroma: '', texto: '', obs: 'Sem pressa' }), 'linhas', 0, '«Calma de Lavanda» já não leva observações: tire-a do cesto e junte-a outra vez.'],
  // a entrega e o pagamento
  [{ entrega: 'drone' }, 'entrega', null, 'Escolha a entrega.'],
  [{ entrega: undefined }, 'entrega', null, 'Escolha a entrega.'],
  [{ pagamento: 'paypal' }, 'pagamento', null, 'Escolha a forma de pagamento.'],
  [{ pagamento: 'toString' }, 'pagamento', null, 'Escolha a forma de pagamento.'],
  // o cliente
  [{ cliente: clienteValido({ nome: '  ' }) }, 'nome', null, 'Escreva o seu nome.'],
  [{ cliente: clienteValido({ nome: 'A'.repeat(121) }) }, 'nome', null, 'Escreva o nome em 120 caracteres, no máximo.'],
  [{ cliente: clienteValido({ email: 'ana@exemplo' }) }, 'email', null, 'Escreva um email como nome@exemplo.pt.'],
  [{ cliente: clienteValido({ telefone: '91234' }) }, 'telefone', null, 'Escreva o telemóvel com 9 algarismos.'],
  [{ cliente: clienteValido({ nif: '123456780' }) }, 'nif', null, 'O NIF não está certo. Confirme-o ou deixe-o em branco.'],
  [{ cliente: clienteValido({ morada: '' }) }, 'morada', null, 'Escreva a morada.'],
  [{ cliente: clienteValido({ morada: 'R'.repeat(201) }) }, 'morada', null, 'Escreva a morada em 200 caracteres, no máximo.'],
  [{ cliente: clienteValido({ codigoPostal: '2735' }) }, 'codigoPostal', null, 'Escreva o código postal como 2735-000.'],
  [{ cliente: clienteValido({ codigoPostal: '9000-018' }) }, 'codigoPostal', null, 'Este código postal é da Madeira ou dos Açores: escolha o envio para as ilhas.'],
  [{ entrega: 'ctt-ilhas' }, 'codigoPostal', null, 'O envio para as ilhas é para a Madeira e os Açores: o código postal começa por 9.'],
  [{ entrega: 'ctt-ilhas', cliente: clienteValido({ codigoPostal: '9000-018', morada: '' }) }, 'morada', null, 'Escreva a morada.'],
  [{ cliente: clienteValido({ codigoPostal: '0123-456' }) }, 'codigoPostal', null, 'O envio por CTT é só para Portugal continental: o código postal começa por 1 a 8.'],
  [{ cliente: clienteValido({ localidade: '' }) }, 'localidade', null, 'Escreva a localidade.'],
  [{ cliente: clienteValido({ localidade: 'L'.repeat(81) }) }, 'localidade', null, 'Escreva a localidade em 80 caracteres, no máximo.'],
  [{ entrega: 'mao', cliente: clienteValido({ morada: '' }) }, 'morada', null, 'Escreva a morada.'],
  // o código
  [{ codigo: 'PRIMEIRA10' }, 'codigo', null, 'Este código não existe.'],
];

test('cada recusa do §2 pelo /checkout: 400 com a frase, o campo e (nas linhas do cesto) a linha', async () => {
  rede = redeFalsa();
  const env = envFalso();
  for (const [sobre, campo, linha, erro] of RECUSAS) {
    const pedido = { ...pedidoValido({ total_cents: 4089 }), ...sobre };
    const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedido });
    const esperado = { erro, campo, ...(linha === null ? {} : { linha }) };
    assert.equal(r.status, 400, `${JSON.stringify(sobre).slice(0, 80)} → ${r.texto}`);
    assert.deepEqual(r.json, esperado, JSON.stringify(sobre).slice(0, 80));
  }
  assert.equal(rede.stripe.pedidos.length, 0, 'nenhuma recusa abre a Stripe');
  assert.equal(env.ORDERS.escritas, 0, 'nem grava nada');
});

/* As palavras do texto (a Joyce, 9 dez 2026: nas travessas coração, «máximo 3 palavras»; o loja.json leva-as em
   texto.palavras). Uma palavra é o que está entre espaços, por isso o «&» também conta. */
test('as palavras: com texto.palavras, um texto com mais palavras é recusado; até lá passa', () => {
  const loja = lojaDeEnsaio();
  const p = loja.produtos.find((x) => x.id === 'anos-de-casado');
  p.texto = { ...p.texto, palavras: 3 };
  const comTexto = (texto) => pedidoValido({ linhas: [linhaValida({ texto })] }, loja);
  const recusa = `O texto de «${ANOS}» tem mais de 3 palavras: tire-a do cesto e junte-a outra vez com um texto mais curto.`;
  for (const longo of ['Ana Maria Rita Sousa', 'Ana & Rui Sousa', ' Ana  Rui   e   Rita ']) {
    assert.throws(() => validarPedido(comTexto(longo), loja),
      (e) => e instanceof ErroDoPedido && e.message === recusa && e.campo === 'linhas' && e.linha === 0, longo);
  }
  for (const curto of ['Ana & Rui', '  Ana   Rui  ', 'Bodas de Ouro', 'Ana']) {
    assert.doesNotThrow(() => validarPedido(comTexto(curto), loja), curto);
  }
});

test('as palavras: sem texto.palavras, ou com um valor que não é um inteiro positivo, só conta o máximo de letras', () => {
  const loja = lojaDeEnsaio();
  const p = loja.produtos.find((x) => x.id === 'anos-de-casado');
  const comTexto = (texto) => pedidoValido({ linhas: [linhaValida({ texto })] }, loja);
  for (const palavras of [undefined, null, 0, -1, 2.5, '3', true]) {
    p.texto = { rotulo: 'Nomes do casal', max: 24, obrigatorio: true, ...(palavras === undefined ? {} : { palavras }) };
    assert.doesNotThrow(() => validarPedido(comTexto('Ana Maria Rita Sousa'), loja), String(palavras));
  }
});

test('o pedido inválido inteiro: sem JSON, sem total, corpo enorme', async () => {
  rede = redeFalsa();
  const env = envFalso();
  assert.deepEqual((await pedir(worker, env, 'POST', '/checkout', { corpo: 'não é json' })).json, { erro: 'Pedido inválido.' });
  assert.deepEqual((await pedir(worker, env, 'POST', '/checkout', { corpo: '[1,2]' })).json, { erro: 'Pedido inválido.' });
  const semTotal = pedidoValido();
  delete semTotal.total_cents;
  assert.deepEqual((await pedir(worker, env, 'POST', '/checkout', { corpo: semTotal })).json, { erro: 'Pedido inválido: falta o total.' });
  assert.deepEqual((await pedir(worker, env, 'POST', '/checkout', { corpo: { ...pedidoValido(), total_cents: '4089' } })).json, { erro: 'Pedido inválido: falta o total.' });
  const enorme = await pedir(worker, env, 'POST', '/checkout', { corpo: JSON.stringify({ ...pedidoValido(), lixo: 'x'.repeat(70 * 1024) }) });
  assert.equal(enorme.status, 413);
  assert.deepEqual(enorme.json, { erro: 'Pedido demasiado grande.' });
});

test('o que passa: as escolhas por extenso (o texto à frente), o código postal normalizado, o NIF opcional, a recolha sem morada', async () => {
  const loja = lojaDeEnsaio();
  const p = validarPedido(pedidoValido({ cliente: clienteValido({ codigoPostal: '2735 000', nif: ' 123 456 789 ', email: ' Ana.Sousa@Exemplo.PT ' }) }), loja);
  assert.deepEqual(p.linhas[0].escolhas, ['«Ana & Rui»', 'Bege', 'Alecrim']);
  assert.equal(p.linhas[0].personalizado, true);
  assert.equal(p.linhas[0].unidade_cents, 3499);
  assert.equal(p.cliente.codigoPostal, '2735-000');
  assert.equal(p.cliente.nif, '123456789');
  assert.equal(p.cliente.email, 'ana.sousa@exemplo.pt');
  assert.equal(validarPedido(pedidoValido({ cliente: clienteValido({ codigoPostal: '2735000' }) }), loja).cliente.codigoPostal, '2735-000');
  // sem NIF: a chave não existe
  assert.ok(!('nif' in validarPedido(pedidoValido({ cliente: clienteValido({ nif: '' }) }), loja).cliente));
  // a recolha ignora a morada (e não a grava), mesmo inválida
  const recolha = validarPedido(pedidoValido({ entrega: 'recolha', cliente: clienteValido({ morada: '', codigoPostal: 'x', localidade: '' }) }), loja);
  assert.deepEqual(Object.keys(recolha.cliente).sort(), ['email', 'nif', 'nome', 'telefone']);
  // para as ilhas, os códigos da Madeira (9000 a 9385) e dos Açores (9500 a 9980)
  for (const codigoPostal of ['9000-018', '9400-162', '9500-321', '9980-024']) {
    const ilhas = validarPedido(pedidoValido({ entrega: 'ctt-ilhas', cliente: clienteValido({ codigoPostal, localidade: 'Funchal' }) }), loja);
    assert.equal(ilhas.cliente.codigoPostal, codigoPostal);
    assert.equal(ilhas.contas.portes, 890);
  }
  // na entrega em mão, um código postal das ilhas passa (as regras do código postal são só dos CTT)
  assert.equal(validarPedido(pedidoValido({ entrega: 'mao', cliente: clienteValido({ codigoPostal: '9000-018' }) }), loja).cliente.codigoPostal, '9000-018');
  // o código sem distinguir maiúsculas
  assert.equal(validarPedido(pedidoComCodigo({ codigo: ' primeira5 ' }), loja).comCodigo, true);
  // um texto opcional vazio: a vela «personalizada» sem texto escrito é uma vela como as outras (livre resolução)
  const copo = validarPedido(pedidoValido({ linhas: [{ produto: 'brinde-batizado-cruz', cor: 'azul', aroma: 'coco', texto: '', obs: '', qtd: 3 }] }), loja);
  assert.equal(copo.linhas[0].personalizado, false);
  assert.deepEqual(copo.linhas[0].escolhas, ['Azul', 'Coco']);
  const copoComTexto = validarPedido(pedidoValido({ linhas: [{ produto: 'brinde-batizado-cruz', cor: 'azul', aroma: 'coco', texto: 'Tomás', obs: '', qtd: 3 }] }), loja);
  assert.equal(copoComTexto.linhas[0].personalizado, true);
  // um produto sem escolhas aceita-as ausentes
  assert.deepEqual(validarPedido(pedidoValido({ linhas: [{ produto: 'calma-de-lavanda', qtd: 2 }] }), loja).linhas[0].escolhas, []);
  // e um produto sem preço (null) não se vende
  const semPreco = lojaDeEnsaio();
  semPreco.produtos.find((x) => x.id === 'floco-de-neve').preco = null;
  assert.throws(() => validarPedido(pedidoValido({ linhas: [{ produto: 'floco-de-neve', aroma: 'coco', qtd: 1 }] }), semPreco),
    (e) => e instanceof ErroDoPedido && e.campo === 'linhas' && e.linha === 0 && e.message === '«Floco de neve» já não se vende no site: tire-a do cesto para continuar.');
});

test('a encomenda gravada leva os textos limpos e o NIF sem espaços; o cliente da recolha não leva morada', async () => {
  rede = redeFalsa();
  const env = envFalso();
  const pedido = pedidoValido({
    linhas: [linhaValida({ texto: '  Ana​  &  Rui ', obs: 'linha 1\r\n\r\n\r\nlinha 2' })],
    entrega: 'recolha',
    cliente: clienteValido({ nif: '123 456 789' }),
  });
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedido });
  assert.equal(r.status, 200, r.texto);
  const enc = await lerDoObjecto(env, r.json.encomenda);
  assert.equal(enc.linhas[0].texto, 'Ana & Rui');
  assert.equal(enc.linhas[0].obs, 'linha 1\n\nlinha 2');
  assert.deepEqual(enc.cliente, { nome: 'Ana Maria Sousa', email: 'ana.sousa@exemplo.pt', telefone: '912 345 678', nif: '123456789' });
});
