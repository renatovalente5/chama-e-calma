#!/usr/bin/env node
// O ENDEREÇO DO SITE PUBLICADO, para o workflow (.github/workflows/publicar.yml) passar ao gerador.
//
//   node scripts/endereco.mjs site   → a origem, sem barra no fim   (ex.: https://chamaecalma.pt)
//   node scripts/endereco.mjs base   → o caminho onde o site vive   (ex.: /chama-e-calma; vazio na raiz)
//
// Lê as VARIÁVEIS DO REPOSITÓRIO no GitHub (Settings → Secrets and variables → Actions → Variables), que o
// workflow passa no ambiente, e as do próprio GitHub:
//   SITE_URL     o endereço do site num domínio próprio (ex.: https://chamaecalma.pt). Sem ela, o do GitHub Pages:
//                https://<conta>.github.io
//   SITE_BASE    o caminho, se não for o de omissão: «/» para a raiz, ou «/pasta». Sem ela: a raiz com um
//                SITE_URL (um domínio próprio), e /<repositório> no GitHub Pages (a raiz, se o repositório se
//                chamar <conta>.github.io)
//   GITHUB_REPOSITORY   «conta/repositório» (o GitHub põe-na em todos os passos)
// Sem nenhuma das duas variáveis, sai o endereço que o GitHub Pages dá ao repositório. Um valor que não seja um
// endereço ou um caminho simples pára com erro (o workflow pára e diz porquê).
const [, , pedido] = process.argv;
const RE_ORIGEM = /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i;
const RE_CAMINHO = /^(\/[A-Za-z0-9._~-]+)*$/;

function parar(m) {
  console.error(`::error title=Endereço do site::${m}`);
  process.exit(1);
}

const repositorio = String(process.env.GITHUB_REPOSITORY ?? '').trim();
const [conta = '', nome = ''] = repositorio.split('/');
const varSite = String(process.env.SITE_URL ?? '').trim().replace(/\/+$/, '');
const varBase = String(process.env.SITE_BASE ?? '').trim();

let origem;
let base;
if (varSite) {
  let u;
  try { u = new URL(varSite); } catch { parar(`a variável SITE_URL («${varSite}») não é um endereço`); }
  if (!RE_ORIGEM.test(u.origin) || u.search || u.hash) parar(`a variável SITE_URL («${varSite}») tem de ser https://o-dominio, sem mais nada`);
  origem = u.origin;
  base = u.pathname.replace(/\/+$/, '');
} else {
  if (!conta || !nome) parar('falta GITHUB_REPOSITORY (conta/repositório) para o endereço do GitHub Pages');
  origem = `https://${conta.toLowerCase()}.github.io`;
  base = nome.toLowerCase() === `${conta.toLowerCase()}.github.io` ? '' : `/${nome}`;
}
if (varBase) base = varBase === '/' ? '' : varBase.replace(/\/+$/, '');
if (!RE_CAMINHO.test(base)) parar(`o caminho do site («${base}») tem de ser «/» ou «/pasta»`);

if (pedido === 'site') console.log(origem);
else if (pedido === 'base') console.log(base);
else parar('uso: node scripts/endereco.mjs site | base');
