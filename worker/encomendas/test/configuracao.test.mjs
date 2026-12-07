/* O wrangler.toml (docs/ENCOMENDAS.md, §2 e §7): os dois Workers com as suas ligações, o remetente que o binding EMAIL
   deixa, o travão de 5 por minuto (1105 e 1106), e o ENSAIO: o site no Mac (127.0.0.1:8985), o loja.json publicado e
   os emails «à loja» na caixa de testes do Renato — NUNCA na da cliente. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as worker from '../index.js';
import { lojaPublicada } from './ajuda.mjs';
import { lojaDe } from '../email.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

/* Um leitor de TOML que chega para este ficheiro: tabelas, listas de tabelas, texto, números, booleanos, listas de
   texto e tabelas na linha ({ limit = 5, period = 60 }). Os comentários estão em linhas suas. */
function lerToml(texto) {
  const raiz = {};
  let atual = raiz;
  const descer = (caminho) => caminho.reduce((o, k) => (o[k] ??= {}), raiz);
  const valor = (v) => JSON.parse(v.trim().replace(/^\{(.*)\}$/, (_, d) => `{${d.replace(/([A-Za-z_][A-Za-z0-9_]*)\s*=/g, '"$1":')}}`));
  for (const bruta of texto.split('\n')) {
    const linha = bruta.trim();
    if (!linha || linha.startsWith('#')) continue;
    let m;
    if ((m = /^\[\[([^\]]+)\]\]$/.exec(linha))) {
      const caminho = m[1].split('.');
      const pai = descer(caminho.slice(0, -1));
      (pai[caminho.at(-1)] ??= []).push((atual = {}));
    } else if ((m = /^\[([^\]]+)\]$/.exec(linha))) {
      atual = descer(m[1].split('.'));
    } else if ((m = /^([A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(linha))) {
      atual[m[1]] = valor(m[2]);
    } else {
      throw new Error(`linha que o leitor não conhece: ${linha}`);
    }
  }
  return raiz;
}

const T = lerToml(fs.readFileSync(path.resolve(AQUI, '../wrangler.toml'), 'utf8'));
const ENSAIO = T.env.ensaio;

test('os dois Workers: o nome, o main, o KV de cada um, e os três objetos duráveis (exportados pelo index.js)', () => {
  assert.equal(T.name, 'chama-e-calma-encomendas');
  assert.equal(ENSAIO.name, 'chama-e-calma-encomendas-ensaio');
  assert.equal(T.main, 'index.js');
  assert.ok(fs.existsSync(path.resolve(AQUI, '..', T.main)));
  assert.equal(T.kv_namespaces.length, 1);
  assert.equal(T.kv_namespaces[0].binding, 'ORDERS');
  assert.equal(ENSAIO.kv_namespaces[0].binding, 'ORDERS');
  assert.notEqual(T.kv_namespaces[0].id, ENSAIO.kv_namespaces[0].id, 'o ensaio não escreve no KV a sério');
  for (const amb of [T, ENSAIO]) {
    assert.deepEqual(amb.durable_objects.bindings.map((b) => [b.name, b.class_name]), [['ENCOMENDA', 'Encomenda'], ['CONTADOR', 'Contador'], ['CODIGOS', 'Codigos']]);
    assert.deepEqual(amb.migrations, [{ tag: 'v1', new_sqlite_classes: ['Encomenda', 'Contador', 'Codigos'] }]);
    for (const b of amb.durable_objects.bindings) assert.equal(typeof worker[b.class_name], 'function', `o index.js exporta ${b.class_name}`);
  }
});

test('o travão do /checkout: 5 por minuto, namespace 1105 (e 1106 no ensaio)', () => {
  assert.deepEqual(T.ratelimits, [{ name: 'TRAVAO_CHECKOUT', namespace_id: '1105', simple: { limit: 5, period: 60 } }]);
  assert.deepEqual(ENSAIO.ratelimits, [{ name: 'TRAVAO_CHECKOUT', namespace_id: '1106', simple: { limit: 5, period: 60 } }]);
});

test('o remetente: FROM_EMAIL é o endereço que o binding EMAIL deixa, nos dois', () => {
  for (const [nome, amb] of [['produção', T], ['ensaio', ENSAIO]]) {
    assert.equal(amb.send_email.length, 1, nome);
    assert.equal(amb.send_email[0].name, 'EMAIL', nome);
    assert.ok(amb.send_email[0].allowed_sender_addresses.includes(amb.vars.FROM_EMAIL), `${nome}: ${amb.vars.FROM_EMAIL} não está em allowed_sender_addresses`);
    assert.equal(amb.vars.FROM_EMAIL, 'encomendas@chamaecalma.pt', nome);
  }
});

test('as vars da produção (§7): o site, as origens, o logótipo PNG, a versão da API da Stripe', () => {
  const v = T.vars;
  assert.equal(v.SITE_URL, 'https://chamaecalma.pt');
  assert.equal(v.ALLOWED_ORIGINS, 'https://chamaecalma.pt');
  assert.equal(v.CATALOGO_URL, undefined, 'o loja.json vem do SITE_URL');
  assert.match(v.LOGO_URL, /^https:\/\/chamaecalma\.pt\/assets\/marca\/logo-email\.png$/);
  assert.equal(v.STRIPE_API_VERSION, '2026-07-29.dahlia');
  assert.ok(v.STORE_EMAIL && v.STORE_EMAIL.includes('@'), 'a caixa da loja');
  // os segredos nunca no ficheiro
  for (const amb of [T.vars, ENSAIO.vars]) for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'PAINEL_SEGREDO']) assert.equal(amb[k], undefined, k);
  assert.doesNotMatch(fs.readFileSync(path.resolve(AQUI, '../wrangler.toml'), 'utf8'), /(sk|rk)_(live|test)_[A-Za-z0-9]|whsec_[A-Za-z0-9]/);
});

test('o ENSAIO: o site no Mac (127.0.0.1:8985), o loja.json publicado, e os emails à loja na caixa de TESTES, nunca na da cliente', () => {
  const v = ENSAIO.vars;
  assert.equal(v.SITE_URL, 'http://127.0.0.1:8985');
  assert.equal(v.ALLOWED_ORIGINS, 'http://127.0.0.1:8985');
  assert.equal(v.CATALOGO_URL, 'https://chamaecalma.pt/loja.json');
  assert.equal(v.LOGO_URL, T.vars.LOGO_URL);
  assert.equal(v.STRIPE_API_VERSION, T.vars.STRIPE_API_VERSION);
  // O ensaio nunca escreve à loja verdadeira: ENSAIO = "1", e a caixa de testes é um SEGREDO (este repositório é público),
  // por isso o STORE_EMAIL não está aqui. Sem o segredo, nenhum email à loja: nunca o empresa.email do loja.json.
  assert.equal(v.ENSAIO, '1', 'o ensaio diz que é o ensaio');
  assert.equal(v.STORE_EMAIL, undefined, 'a caixa de testes não fica no repositório público');
  assert.equal(T.vars.ENSAIO, undefined, 'a produção não é o ensaio');
  const daLoja = { empresa: { email: 'caixa-verdadeira@exemplo.pt' } };
  assert.equal(lojaDe({ ...v }, daLoja), '', 'o ensaio sem o segredo: nenhum email à loja');
  assert.equal(lojaDe({ ...v, STORE_EMAIL: 'testes@exemplo.pt' }, daLoja), 'testes@exemplo.pt', 'o ensaio com o segredo: a caixa de testes');
  assert.equal(lojaDe({ ...T.vars }, daLoja), T.vars.STORE_EMAIL, 'a produção: a caixa da loja');
  const publicada = lojaPublicada();
  if (publicada) assert.equal(T.vars.STORE_EMAIL.toLowerCase(), publicada.empresa.email.trim().toLowerCase(), 'a produção usa a caixa da loja');
});
