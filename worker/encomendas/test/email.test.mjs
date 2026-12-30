/* Os emails (docs/ENCOMENDAS.md, §6): cada um em texto E HTML com os mesmos factos, curto, com o logótipo e as cores do
   site (os contrastes medidos), na primeira pessoa da Joyce e por «você» (nunca «nós»), sem a frase do botão da lei
   sobre o pagamento (montada por pedaços em ajuda.mjs), sem o NIF do cliente nos emails ao cliente, com a livre
   resolução certa para o que é e o que não é personalizado, e o da loja feito para produzir (o texto, a cor, o aroma e
   as observações em destaque; o telefone e o email que se tocam). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mensagens, avisar, fraseDaDesistencia, MOMENTOS, dataCurta, responderPara } from '../email.js';
import { CORES, CORES_ESCURAS } from '../email-html.js';
import { envFalso, emailFalso, semAcentos, FRASE_PROIBIDA, PLURAL, textoDoHtml, clone, EMPRESA_DE_ENSAIO, LOJA_EMAIL, REMETENTE } from './ajuda.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const env = envFalso();

const NIF_CLIENTE = '245678905';
const MB_EMAIL = Object.freeze({ entidade: '21312', referencia: '987 654 321', validade: 1800600000, url: 'https://payments.stripe.com/multibanco/voucher/x' });
const ANOS = { produto: 'anos-de-casado', nome: 'Anos de Casado', qtd: 1, cor: 'bege', aroma: 'alecrim', texto: 'Ana & Rui', obs: '25 anos\nOs nomes à frente, a data atrás.', escolhas: ['«Ana & Rui»', 'Bege', 'Alecrim'], personalizado: true, unidade_cents: 3499, total_cents: 3499 };
const LAVANDA = { produto: 'calma-de-lavanda', nome: 'Calma de Lavanda', qtd: 2, cor: '', aroma: '', texto: '', obs: '', escolhas: [], personalizado: false, unidade_cents: 1599, total_cents: 3198 };
const FLOCO = { produto: 'floco-de-neve', nome: 'Floco de neve', qtd: 1, cor: '', aroma: 'canela', texto: '', obs: '', escolhas: ['Canela'], personalizado: false, unidade_cents: 599, total_cents: 599 };
const ENC = Object.freeze({
  v: 1, encomenda: 'CC-20261207-7K2Q9M', chave: 'ABCDEFGHJKLMNPQRSTUV', estado: 'paga', entrega: 'ctt', entrega_nome: 'Envio por CTT', pagamento: 'mbway',
  linhas: [ANOS, LAVANDA],
  subtotal_cents: 6697, desconto: { tipo: 'codigo', codigo: 'PRIMEIRA5', percentagem: 5, cents: 335 }, portes_cents: 590, total_cents: 6952, unidades: 3,
  prazo: 'Envio ou entrega em até 72 horas.', empresa: { ...EMPRESA_DE_ENSAIO },
  cliente: { nome: 'Ana Maria Sousa', email: 'ana.sousa@exemplo.pt', telefone: '912 345 678', nif: NIF_CLIENTE, morada: 'Rua das Flores, 10, 2.º Esq.', codigoPostal: '2735-000', localidade: 'Agualva-Cacém' },
  termos: { pagina: 'https://chamaecalma.pt/termos/', aceites_em: '2026-12-07T15:02:11.000Z' },
  stripe: { session_id: 'cs_1', payment_intent: 'pi_1', metodo: 'mb_way', pago_em: '2026-12-07T15:05:00.000Z', reembolsado_cents: 6952 },
  historico: [{ em: '2026-12-07T15:02:11.000Z', estado: 'pendente', por: 'site' }, { em: '2026-12-07T15:05:00.000Z', estado: 'paga', por: 'stripe' }],
  notas_painel: [], avisos: {}, criada_em: '2026-12-07T15:02:11.000Z', actualizada_em: '2026-12-07T15:05:00.000Z',
});
const NOTA = 'Registo CTT: RR000111222PT';

/* A encomenda de cada momento: «pronta» é da entrega em mão; o «multibanco» é de uma pendente com a referência. */
function paraMomento(momento, base = ENC) {
  const e = clone(base);
  e.estado = momento === 'multibanco' ? 'pendente' : momento;
  if (momento === 'pronta') { e.entrega = 'mao'; e.entrega_nome = 'Entrega em mão'; e.portes_cents = 350; e.total_cents = 6697 - 335 + 350; }
  // dois reembolsos que falharam: o email é o do último
  if (momento === 'reembolso_falhou') { e.estado = 'reembolsada'; e.stripe.reembolsos_falhados = [{ id: 're_1', valor_cents: 1000 }, { id: 're_2', valor_cents: 1250 }]; }
  if (momento === 'multibanco') { e.stripe = { session_id: 'cs_1', payment_intent: 'pi_1', multibanco: { ...MB_EMAIL } }; e.historico = e.historico.slice(0, 1); }
  return e;
}
const EXTRAS = { nota: NOTA, origem: 'stripe' };
const todas = () => MOMENTOS.flatMap((momento) => {
  const m = mensagens(env, momento, paraMomento(momento), EXTRAS);
  return [['cliente', m.cliente], ['loja', m.loja]].filter(([, x]) => x).map(([quem, x]) => ({ momento, quem, ...x }));
});
const so = (s) => String(s).replace(/\s+/g, ' ').trim();

test('os momentos do §6: paga, multibanco, pronta, enviada, anulada, reembolsada e reembolso_falhou (o «falhou» e o «expirou» não mandam nada)', () => {
  assert.deepEqual([...MOMENTOS].sort(), ['anulada', 'multibanco', 'paga', 'pronta', 'reembolsada', 'reembolso_falhou', 'enviada'].sort());
  for (const momento of ['falhou', 'expirou', 'entregue', 'pendente']) assert.deepEqual(mensagens(env, momento, paraMomento(momento)), { cliente: null, loja: null }, momento);
});

test('cada email ao cliente: o número no assunto, a saudação, o logótipo, o número e a data, o botão, o contacto, a assinatura e o rodapé', () => {
  for (const momento of MOMENTOS) {
    const { cliente } = mensagens(env, momento, paraMomento(momento), EXTRAS);
    if (momento === 'reembolso_falhou') { assert.equal(cliente, null, 'só à loja: o cliente ouve-o da Joyce'); continue; }
    assert.ok(cliente, momento);
    const { assunto, texto, html } = cliente;
    assert.ok(assunto.includes('CC-20261207-7K2Q9M'), `${momento}: o assunto leva o número`);
    assert.match(texto, /^Olá Ana,\n/, momento);
    assert.match(texto, /Qualquer dúvida, responda a este email\.\nJoyce · Chama & Calma$/, momento);
    assert.ok(texto.includes('Ver a encomenda: https://chamaecalma.pt/encomenda/obrigado/?e=CC-20261207-7K2Q9M&c=ABCDEFGHJKLMNPQRSTUV'), momento);
    assert.ok(texto.length > 150 && texto.length < 2000, `${momento}: curto (${texto.length})`);
    assert.match(html, /^<!DOCTYPE html/);
    assert.match(html, /<html lang="pt-PT"/);
    assert.ok(html.includes('<img src="https://chamaecalma.pt/assets/marca/logo-email.png" width="200" alt="Chama &amp; Calma"'), `${momento}: o logótipo`);
    assert.ok(html.includes('Encomenda CC-20261207-7K2Q9M · 7 de dezembro de 2026'), momento);
    assert.ok(html.includes('href="https://chamaecalma.pt/encomenda/obrigado/?e=CC-20261207-7K2Q9M&amp;c=ABCDEFGHJKLMNPQRSTUV"'), `${momento}: o botão`);
    assert.ok(html.includes('Recebeu este email porque fez uma encomenda em chamaecalma.pt. É sobre a sua encomenda, não é publicidade.'), momento);
    assert.doesNotMatch(html, /<script/i);
    assert.doesNotMatch(texto, /undefined|null|NaN|\[object/);
    assert.doesNotMatch(html, /undefined|NaN|\[object|>null</);
  }
});

test('o texto e o HTML dizem os mesmos factos (as velas, as escolhas, os valores, a entrega, a referência, as condições, o cliente)', () => {
  const comuns = ['CC-20261207-7K2Q9M', '1 × Anos de Casado', '34,99 €', '2 × Calma de Lavanda', '31,98 €', 'Código PRIMEIRA5 (5%)', '−3,35 €'];
  // ao cliente, as escolhas numa linha; à loja, uma por linha (os factos da loja dizem-nas)
  const escolhas = '«Ana & Rui» · Bege · Alecrim';
  const porMomento = {
    paga: { cliente: ['Recebi o seu pagamento. Obrigada pela encomenda!', 'Envio por CTT: Rua das Flores, 10, 2.º Esq., 2735-000 Agualva-Cacém.', 'Envio ou entrega em até 72 horas.', '5,90 €', '69,52 €', 'Vendido por Velas de Ensaio, Unipessoal Lda., NIF 500000000.'],
      loja: ['Encomenda paga CC-20261207-7K2Q9M — 69,52 €.', 'Texto', '«Ana & Rui»', 'Cor', 'Bege', 'Aroma', 'Alecrim', 'Observações', '25 anos', 'Os nomes à frente, a data atrás.', 'Ana Maria Sousa', '912 345 678', 'ana.sousa@exemplo.pt', 'Rua das Flores, 10, 2.º Esq., 2735-000 Agualva-Cacém', NIF_CLIENTE, 'Prazo: Envio ou entrega em até 72 horas.', 'Pagamento: MB WAY · Stripe: pi_1'] },
    multibanco: { cliente: ['Para concluir a encomenda, pague a referência Multibanco abaixo.', 'Entidade', '21312', 'Referência', '987 654 321', 'Valor', '69,52 €', 'Válida até', dataCurta(1800600000)] },
    pronta: { cliente: ['A sua encomenda está pronta. Combino consigo o dia e a hora por WhatsApp.', 'Entrega em mão', '3,50 €'] },
    enviada: { cliente: ['A sua encomenda seguiu pelos CTT para Rua das Flores, 10, 2.º Esq., 2735-000 Agualva-Cacém.', NOTA] },
    anulada: { cliente: ['A sua encomenda foi anulada. Como já estava paga, vou devolver-lhe o valor e mando-lhe um email quando estiver feito.', NOTA] },
    reembolsada: { cliente: ['Devolvi 69,52 € ao meio de pagamento que usou. O banco pode demorar alguns dias a mostrá-lo.'], loja: ['A Stripe devolveu 69,52 € da encomenda CC-20261207-7K2Q9M ao cliente.'] },
    reembolso_falhou: { loja: ['O reembolso de 12,50 € da encomenda CC-20261207-7K2Q9M falhou, e o cliente não recebeu o dinheiro. É preciso devolvê-lo de outra forma, por exemplo por MB WAY.', '912 345 678', 'ana.sousa@exemplo.pt', 'Pagamento: MB WAY · Stripe: pi_1'] },
  };
  let conferidos = 0;
  for (const m of todas()) {
    const factos = [...comuns, ...(m.quem === 'cliente' ? [escolhas] : []), ...((porMomento[m.momento] || {})[m.quem] || [])];
    const texto = so(m.texto);
    const html = so(textoDoHtml(m.html));
    for (const f of factos) {
      assert.ok(texto.includes(so(f)), `${m.momento}/${m.quem}: o texto não diz «${f}»`);
      assert.ok(html.includes(so(f)), `${m.momento}/${m.quem}: o HTML não diz «${f}»`);
      conferidos += 1;
    }
  }
  assert.ok(conferidos >= 100, `${conferidos} factos`);
});

test('a Joyce fala sozinha e trata por você: nunca «nós» (nem «nossa», «connosco», «enviámos»…) nem «tu»', () => {
  for (const m of todas()) {
    for (const parte of [m.assunto, m.texto, textoDoHtml(m.html)]) {
      assert.doesNotMatch(parte, PLURAL, `${m.momento}/${m.quem}: ${(PLURAL.exec(parte) || [])[0]}`);
      assert.doesNotMatch(parte, /(?<!\p{L})(tu|teu|tua|contigo|recebeste|fizeste)(?!\p{L})/iu, `${m.momento}/${m.quem}`);
    }
  }
  // o detetor apanha o que deve (e deixa o «nos» de «nos Termos»)
  assert.match('Enviámos a sua encomenda.', PLURAL);
  assert.match('A nossa loja', PLURAL);
  assert.match('Fale connosco', PLURAL);
  assert.doesNotMatch('As condições estão nos Termos.', PLURAL);
});

test('nenhum email tem a frase do botão da lei sobre o pagamento', () => {
  for (const m of todas()) {
    for (const parte of [m.assunto, m.texto, m.html]) assert.doesNotMatch(semAcentos(parte), FRASE_PROIBIDA, `${m.momento}/${m.quem}`);
  }
  assert.match(semAcentos('Encomenda com obrigação  de pagar'), FRASE_PROIBIDA, 'o detetor funciona');
});

test('o NIF do cliente nunca vai num email ao cliente; vai no da loja (que fatura)', () => {
  for (const m of todas()) {
    const tudo = [m.assunto, m.texto, m.html].join('\n');
    if (m.quem === 'cliente') assert.ok(!tudo.includes(NIF_CLIENTE), `${m.momento}: o NIF do cliente no email ao cliente`);
  }
  const loja = mensagens(env, 'paga', paraMomento('paga'), EXTRAS).loja;
  assert.ok(loja.texto.includes(`NIF: ${NIF_CLIENTE}`));
  const semNif = paraMomento('paga');
  delete semNif.cliente.nif;
  assert.ok(mensagens(env, 'paga', semNif, EXTRAS).loja.texto.includes('NIF: (não indicado)'));
});

test('a livre resolução numa frase, só no «Encomenda paga»: certa para o personalizado, o que não é e a mistura; com os Termos e quem vende', () => {
  const comLinhas = (linhas) => ({ ...paraMomento('paga'), linhas });
  const casos = [
    [[ANOS], 'As velas personalizadas não têm devolução por desistência.'],
    [[LAVANDA, FLOCO], 'Tem 14 dias, a contar da entrega, para desistir da compra.'],
    [[ANOS, LAVANDA], 'Tem 14 dias, a contar da entrega, para desistir das velas sem personalização; as personalizadas não têm devolução por desistência.'],
  ];
  for (const [linhas, frase] of casos) {
    const e = comLinhas(linhas);
    assert.equal(fraseDaDesistencia(e), frase);
    const { cliente } = mensagens(env, 'paga', e, EXTRAS);
    assert.ok(cliente.texto.includes(`${frase} As condições estão nos Termos: https://chamaecalma.pt/termos/#livre-resolucao`));
    assert.ok(so(textoDoHtml(cliente.html)).includes(`${frase} As condições estão nos Termos.`));
    assert.ok(cliente.html.includes('href="https://chamaecalma.pt/termos/#livre-resolucao"'));
    assert.ok(cliente.texto.includes('Vendido por Velas de Ensaio, Unipessoal Lda., NIF 500000000.'));
  }
  // um copo «personalizado» sem o texto opcional escrito conta como uma vela como as outras (validar.js marca-o)
  assert.equal(fraseDaDesistencia(comLinhas([{ ...FLOCO, personalizado: false }])), 'Tem 14 dias, a contar da entrega, para desistir da compra.');
  // nos outros momentos não se fala de desistir
  for (const m of todas().filter((x) => x.momento !== 'paga')) assert.doesNotMatch(m.texto, /desist/i, `${m.momento}/${m.quem}`);
  // nem a empurra: nada de «pode devolver», «reembolso garantido»…
  for (const m of todas()) assert.doesNotMatch(semAcentos(m.texto), /pode devolver|devolucao gratuita|garantid/, `${m.momento}/${m.quem}`);
});

test('o email da loja «Encomenda paga» é para produzir: o texto em destaque, a cor, o aroma e as observações em linhas suas; o telefone e o email tocam-se', () => {
  const { loja } = mensagens(env, 'paga', paraMomento('paga'), EXTRAS);
  assert.equal(loja.assunto, 'Encomenda paga CC-20261207-7K2Q9M — 69,52 €');
  assert.ok(loja.html.includes('<strong style="font-size:17px;line-height:24px;color:#6B1F2C;">«Ana &amp; Rui»</strong>'), 'o texto grande, a vinho');
  assert.ok(loja.html.includes('Cor:</span> <strong>Bege</strong>'));
  assert.ok(loja.html.includes('Aroma:</span> <strong>Alecrim</strong>'));
  assert.ok(loja.html.includes('Observações:</span> <strong>25 anos<br>Os nomes à frente, a data atrás.</strong>'));
  assert.ok(loja.html.includes('href="tel:912345678"'));
  assert.ok(loja.html.includes('href="mailto:ana.sousa@exemplo.pt"'));
  assert.ok(loja.html.includes('Responder a este email é responder ao cliente.'));
  assert.match(loja.texto, /^ {2}1 × Anos de Casado — 34,99 €\n {6}Texto: «Ana & Rui»\n {6}Cor: Bege\n {6}Aroma: Alecrim\n {6}Observações: 25 anos\n {8}Os nomes à frente, a data atrás\.$/m);
  assert.match(loja.texto, /^ {2}2 × Calma de Lavanda — 31,98 €$/m);
  // em mão: combinar pelo WhatsApp, com o número
  const mao = mensagens(env, 'paga', { ...paraMomento('paga'), entrega: 'mao', entrega_nome: 'Entrega em mão' }, EXTRAS).loja;
  assert.ok(mao.texto.includes('Combinar o dia e a hora pelo WhatsApp: 912 345 678'));
  // pelo painel não vai à loja (foi ela que marcou)
  assert.equal(mensagens(env, 'paga', paraMomento('paga'), { origem: 'painel' }).loja, null);
  // a loja só recebe o que lhe pede alguma coisa
  for (const momento of ['multibanco', 'pronta', 'enviada', 'anulada']) assert.equal(mensagens(env, momento, paraMomento(momento), EXTRAS).loja, null, momento);
  // o pagamento numa anulada: só a loja, para devolver
  const anulada = mensagens(env, 'paga', { ...paraMomento('paga'), estado: 'anulada' }, EXTRAS);
  assert.equal(anulada.cliente, null);
  assert.match(anulada.loja.texto, /entrou depois de a encomenda ser anulada\. É preciso devolvê-lo: no painel, na encomenda, «Reembolsar»\./);
});

/* O contraste (WCAG 2.x): a luminância relativa de cada cor e a razão entre as duas. */
const luminancia = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('as cores: o vinho e o creme do site (assets/css/a.css); cada par de texto mede 4,5:1 ou mais, no claro e no escuro; o HTML não usa outras', () => {
  const css = fs.readFileSync(path.resolve(AQUI, '../../../assets/css/a.css'), 'utf8');
  const doSite = (v) => (new RegExp(`--${v}:\\s*(#[0-9a-fA-F]{6})`).exec(css) || [])[1];
  assert.equal(CORES.vinho.toLowerCase(), '#6b1f2c');
  assert.equal(CORES.fundo.toLowerCase(), '#f7f1e9');
  assert.equal(CORES.vinho.toLowerCase(), doSite('marca'), 'o vinho é o --marca do site');
  assert.equal(CORES.fundo.toLowerCase(), doSite('fundo'), 'o creme é o --fundo do site');
  const C = CORES, E = CORES_ESCURAS;
  const pares = [
    ['texto no cartão', C.tinta, C.cartao], ['texto secundário no cartão', C.tintaSuave, C.cartao], ['ligações (e o texto da vela) no cartão', C.vinho, C.cartao],
    ['rodapé no fundo', C.tintaSuave, C.fundo], ['texto do botão', C.botaoTexto, C.vinho],
    ['caixa Multibanco: os números', C.botaoTexto, C.vinho], ['caixa Multibanco: os rótulos', C.rotuloVinho, C.vinho],
    ['escuro: texto no cartão', E.tinta, E.cartao], ['escuro: secundário no cartão', E.tintaSuave, E.cartao], ['escuro: rodapé no fundo', E.tintaSuave, E.fundo],
  ];
  for (const [nome, a, b] of pares) assert.ok(contraste(a, b) >= 4.5, `${nome}: ${contraste(a, b).toFixed(2)}:1`);
  const medidas = new Set([...Object.values(C), ...Object.values(E)].map((x) => x.toUpperCase()));
  for (const m of todas()) {
    for (const [cor] of m.html.matchAll(/#[0-9A-Fa-f]{6}\b/g)) assert.ok(medidas.has(cor.toUpperCase()), `${m.momento}/${m.quem}: ${cor} não está nas cores medidas`);
  }
});

test('avisar(): o remetente «Chama & Calma» <FROM_EMAIL>; ao cliente responde-se à loja, à loja responde-se ao cliente', async () => {
  const e = envFalso();
  const r = await avisar(e, 'paga', paraMomento('paga'), { origem: 'stripe' });
  assert.deepEqual({ ...r, em: 'x' }, { em: 'x', cliente: 'enviado', loja: 'enviado' });
  const [cliente, loja] = e.EMAIL.enviados;
  assert.deepEqual(cliente.from, { email: REMETENTE, name: 'Chama & Calma' });
  assert.equal(cliente.to, 'ana.sousa@exemplo.pt');
  assert.equal(cliente.replyTo, LOJA_EMAIL);
  assert.equal(typeof cliente.text, 'string');
  assert.equal(typeof cliente.html, 'string');
  assert.deepEqual(loja.from, { email: REMETENTE, name: 'Chama & Calma' });
  assert.equal(loja.to, LOJA_EMAIL);
  assert.equal(loja.replyTo, 'ana.sousa@exemplo.pt');
});

test('avisar(): o «Responder para» igual ao destinatário não vai (o filtro de spam castiga-o); diferente, vai', async () => {
  // A Joyce a encomendar com o email da loja (e o ensaio, onde a loja e o cliente são a mesma caixa).
  const e = envFalso();
  await avisar(e, 'paga', { ...paraMomento('paga'), cliente: { ...paraMomento('paga').cliente, email: ` ${LOJA_EMAIL.toUpperCase()} ` } }, { origem: 'stripe' });
  const [cliente, loja] = e.EMAIL.enviados;
  assert.equal(cliente.replyTo, undefined);
  assert.equal(loja.to, LOJA_EMAIL);
  assert.equal(loja.replyTo, undefined);
  assert.equal(responderPara('a@exemplo.pt', 'b@exemplo.pt'), 'b@exemplo.pt');
  assert.equal(responderPara('a@exemplo.pt', ' A@Exemplo.pt '), undefined);
  assert.equal(responderPara('a@exemplo.pt', ''), undefined);
  assert.equal(responderPara('a@exemplo.pt', undefined), undefined);
});

test('avisar(): sem STORE_EMAIL vai para o email da empresa (o do loja.json); sem nenhum, «sem destinatário»; sem binding, sem remetente ou sem email do cliente, di-lo', async () => {
  let e = envFalso({ STORE_EMAIL: '' });
  await avisar(e, 'paga', paraMomento('paga'), { origem: 'stripe' });
  assert.equal(e.EMAIL.enviados[1].to, EMPRESA_DE_ENSAIO.email);
  e = envFalso({ STORE_EMAIL: '' });
  const semLoja = await avisar(e, 'paga', { ...paraMomento('paga'), empresa: { nome: 'X', nif: '', email: '' } }, { origem: 'stripe' });
  assert.equal(semLoja.loja, 'sem destinatário');
  assert.equal(semLoja.cliente, 'enviado');
  assert.deepEqual({ ...(await avisar(envFalso({ EMAIL: undefined }), 'paga', paraMomento('paga'), { origem: 'stripe' })), em: 'x' }, { em: 'x', cliente: 'sem chave', loja: 'sem chave' });
  assert.deepEqual({ ...(await avisar(envFalso({ FROM_EMAIL: ' ' }), 'paga', paraMomento('paga'), { origem: 'stripe' })), em: 'x' }, { em: 'x', cliente: 'sem remetente', loja: 'sem remetente' });
  const semEmail = paraMomento('paga');
  semEmail.cliente.email = '';
  assert.equal((await avisar(envFalso(), 'paga', semEmail, { origem: 'stripe' })).cliente, 'sem email');
  // a Cloudflare recusa: «falhou» (o webhook pede então à Stripe que reentregue)
  const recusa = envFalso({ EMAIL: emailFalso() });
  recusa.EMAIL.falhar = () => true;
  assert.deepEqual({ ...(await avisar(recusa, 'pronta', paraMomento('pronta'))), em: 'x' }, { em: 'x', cliente: 'falhou', loja: 'não se aplica' });
  // num reenvio, só o que falhou
  const so = envFalso();
  assert.deepEqual({ ...(await avisar(so, 'paga', paraMomento('paga'), { origem: 'stripe', so: { cliente: false, loja: true } })), em: 'x' }, { em: 'x', cliente: 'não se aplica', loja: 'enviado' });
  assert.equal(so.EMAIL.enviados.length, 1);
});
