// Confere o site construído (_site/, as três propostas): ligações, fragmentos (#…) e ficheiros que existem, um só
// <h1>, título, descrição e partilha em cada página, noindex na pré-visualização, nada de «undefined», os produtos do
// cesto (loja.json), o rodapé (Livro de Reclamações e a última linha marcada), o botão «Encomendar e pagar», nenhum
// telefone à vista e nenhuma das frases que a lei proíbe (legal-comum).
// Corre depois de construir:  node scripts/testar.mjs [_site] [/base]   (--final: falha também com «[por confirmar]»)
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { procurarFrasesProibidas } from '../legal-comum/index.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const final = process.argv.includes('--final');
const site = join(raiz, args[0] || '_site');
const base = (args[1] || '').replace(/\/$/, '');
const catalogo = JSON.parse(readFileSync(join(raiz, 'content/produtos.json'), 'utf8'));
const MARCA = JSON.parse(readFileSync(join(raiz, 'content/marca.json'), 'utf8'));
const erros = [];
const falha = (f, m) => erros.push(`${f.replace(site, '')}: ${m}`);

const propostas = ['', ...['b', 'c'].filter((v) => existsSync(join(site, 'propostas', v, 'index.html'))).map((v) => `/propostas/${v}`)];
const paginas = [];
(function andar(d) {
  for (const n of readdirSync(d)) {
    const f = join(d, n);
    if (statSync(f).isDirectory()) { if (n !== 'assets') andar(f); } else if (n.endsWith('.html')) paginas.push(f);
  }
})(site);
const porProposta = 1 + 1 + catalogo.categorias.length + catalogo.produtos.length + 8;
if (paginas.length !== propostas.length * porProposta) falha(site, `esperava ${propostas.length * porProposta} páginas (${propostas.length} propostas × ${porProposta}), há ${paginas.length}`);

const existe = (href) => {
  let c = decodeURIComponent(href.split('#')[0].split('?')[0]);
  if (base && c.startsWith(base)) c = c.slice(base.length);
  if (c === '') return true;
  if (!c.startsWith('/')) return true;
  const f = join(site, c);
  return existsSync(f) && (statSync(f).isFile() || existsSync(join(f, 'index.html')));
};

const fragmentos = [];
const ficheiroDe = (href) => {
  let c = decodeURIComponent(href.split('#')[0].split('?')[0]);
  if (base && c.startsWith(base)) c = c.slice(base.length);
  const x = join(site, c);
  return statSync(x).isFile() ? x : join(x, 'index.html');
};
for (const f of paginas) {
  const h = readFileSync(f, 'utf8');
  if (!/<title>[^<]{5,}<\/title>/.test(h)) falha(f, 'sem <title>');
  if (!/<meta name="description" content="[^"]{20,}">/.test(h)) falha(f, 'sem descrição');
  if (!h.includes('name="robots" content="noindex')) falha(f, 'a pré-visualização tem de ser noindex');
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) falha(f, `tem ${(h.match(/<h1[\s>]/g) || []).length} <h1>`);
  if (/undefined|NaN|\[object /.test(h.replace(/<script[\s\S]*?<\/script>/g, ''))) falha(f, 'texto estragado (undefined/NaN/[object])');
  for (const [, href] of h.matchAll(/(?:href|src|poster|data-src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|tel:|data:)/.test(href)) continue;
    if (href.startsWith('#')) { if (href.length > 1) fragmentos.push([f, f, href.slice(1)]); continue; }
    if (!existe(href)) falha(f, `ligação partida: ${href}`);
    else if (href.includes('#')) fragmentos.push([f, ficheiroDe(href), href.split('#')[1]]);
  }
  for (const [, lista] of h.matchAll(/(?:srcset|data-srcset)="([^"]+)"/g)) {
    for (const parte of lista.split(',')) { const u = parte.trim().split(/\s+/)[0]; if (u && !existe(u)) falha(f, `imagem em falta: ${u}`); }
  }
  for (const [, href] of h.matchAll(/href="mailto:([^"?]+)/g)) if (href !== MARCA.email) falha(f, `email que não é o da marca: ${href}`);
  const og = h.match(/property="og:image" content="([^"]+)"/);
  if (!og) falha(f, 'sem og:image');
  else { const p = og[1].replace(/^https?:\/\/[^/]+/, ''); if (!existe(p)) falha(f, `og:image em falta: ${p}`); }
  const texto = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const p of procurarFrasesProibidas(texto)) falha(f, `frase proibida: «${p.frase}»`);
  for (const fr of ['mudar de ideias', 'sem dar justificação', 'sem indicar o motivo', 'basta dizer', 'Como desistir', 'sem complicações', 'para se arrepender']) if (texto.toLowerCase().includes(fr.toLowerCase())) falha(f, `frase que empurra a desistir: «${fr}»`);
  if (/\b9\d{2}\s?\d{3}\s?\d{3}\b|\b351\s?9\d{8}\b/.test(texto)) falha(f, 'número de telefone escrito à vista');
  if (!/Livro de Reclamações/.test(h)) falha(f, 'sem a ligação ao Livro de Reclamações no rodapé');
  if (!/data-ultima-linha/.test(h)) falha(f, 'o rodapé não marca a última linha (a barrinha das propostas precisa dela)');
  if (!/data-cesto-contador/.test(h)) falha(f, 'o cabeçalho não tem o contador do cesto');
  if (/data-pagina="encomenda"/.test(h) && !/Encomendar e pagar/.test(h)) falha(f, 'a encomenda não tem o botão «Encomendar e pagar»');
  if (/data-pagina="produto"/.test(h) && !/data-produto=/.test(h)) falha(f, 'a ficha não tem o formulário');
  if (/(gerad[oa]s? (por|com) (IA|inteligência artificial))/i.test(texto)) falha(f, 'menção a imagens de IA');
  if (final && /por-confirmar/.test(h)) falha(f, 'ainda tem «[por confirmar]» (não pode ir para o ar assim)');
}
// o #… de cada ligação existe na página de destino (um id ou uma ocasião do filtro)
for (const [de, para, frag] of fragmentos) {
  const h = readFileSync(para, 'utf8');
  if (!h.includes(`id="${frag}"`) && !h.includes(`data-ocasiao="${frag}"`)) falha(de, `#${frag} não existe em ${para.replace(site, '')}`);
}
// os produtos do cesto: um por produto em cada proposta, com fotografia e ligação que existem, e preço
for (const v of propostas) {
  const j = join(site, v, 'loja.json');
  if (!existsSync(j)) { falha(j, 'falta o loja.json do cesto'); continue; }
  const loja = JSON.parse(readFileSync(j, 'utf8'));
  if (loja.produtos.length !== catalogo.produtos.length) falha(j, `${loja.produtos.length} produtos em vez de ${catalogo.produtos.length}`);
  for (const p of loja.produtos) {
    if (!existe(p.url)) falha(j, `${p.id}: ligação partida ${p.url}`);
    if (!existe(p.foto)) falha(j, `${p.id}: fotografia em falta ${p.foto}`);
    if (typeof p.preco !== 'number') falha(j, `${p.id}: sem preço (o cesto precisa dele)`);
  }
}
// as fotografias do catálogo existem todas
const imagens = JSON.parse(readFileSync(join(raiz, 'content/imagens.json'), 'utf8'));
for (const p of catalogo.produtos) for (const f of p.fotos) if (!imagens[f]) falha('content/produtos.json', `${p.id}: fotografia desconhecida ${f}`);
for (const c of catalogo.categorias) if (!imagens[c.foto]) falha('content/produtos.json', `${c.id}: fotografia desconhecida ${c.foto}`);
const fotosUsadas = new Map();
for (const p of catalogo.produtos) for (const f of p.fotos) { if (fotosUsadas.has(f)) falha('content/produtos.json', `${f} em ${fotosUsadas.get(f)} e em ${p.id}`); fotosUsadas.set(f, p.id); }

if (erros.length) { console.error(`${erros.length} problema(s):\n` + erros.slice(0, 60).join('\n')); process.exit(1); }
console.log(`ok: ${paginas.length} páginas (${propostas.length} proposta${propostas.length > 1 ? 's' : ''}), ligações, fragmentos, imagens, partilhas, noindex, um <h1> por página, o cesto e os textos legais conferidos`);
