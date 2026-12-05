// Confere o site construído (_site/): ligações, fragmentos (#…) e ficheiros que existem, um só <h1>, título,
// descrição e partilha em cada página, noindex na pré-visualização, nada de «undefined», a faixa do topo com o código
// da primeira encomenda, o botão dos 5%, as opiniões, a frase e os vídeos da capa (pela ordem da Joyce) na página
// inicial, as 4 horas nos cuidados, nada de 70%/30%, «Conheça os nossos aromas» (a página e o rodapé), as velas de aroma
// a 15,99 € (com a de frutos vermelhos e a de canela), as travessas a 500 ml, o Miminho de Natal (4,99 €, 80 ml), a
// «mensagem especial» nas observações, as categorias e as velas dos personalizados como ela as pediu a 4 dez à noite
// (Personalizadas com Nome, Namorados, Agradecimentos e felicitações, professores, casamento…), os
// produtos do cesto (loja.json), o Livro de Reclamações no rodapé, o botão «Encomendar e pagar», nenhum telefone à vista
// e nenhuma das frases que a lei proíbe (legal-comum).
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

const paginas = [];
(function andar(d) {
  for (const n of readdirSync(d)) {
    const f = join(d, n);
    if (statSync(f).isDirectory()) { if (n !== 'assets') andar(f); } else if (n.endsWith('.html')) paginas.push(f);
  }
})(site);
// início, loja, categorias, produtos e: aromas, cesto, encomenda, sobre, ajuda, contactos, termos, privacidade, 404
const esperadas = 1 + 1 + catalogo.categorias.length + catalogo.produtos.length + 9;
if (paginas.length !== esperadas) falha(site, `esperava ${esperadas} páginas, há ${paginas.length}`);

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
  if (!/<div class="faixa">/.test(h) || !h.includes(MARCA.desconto.codigo)) falha(f, `falta a faixa do topo com o código ${MARCA.desconto.codigo}`);
  if (/data-pagina="inicio"/.test(h) && !/class="seccao contentor opinioes"/.test(h)) falha(f, 'a página inicial não tem as opiniões');
  // o que a Joyce pediu a 4 dez: o botão dos 5% em todo o site (menos na encomenda, que tem o campo do código), a frase
  // em grande, os vídeos da capa pela ordem dela, as 4 horas nos cuidados e nada de pagar em duas vezes (70%/30%)
  const naEncomenda = /data-pagina="encomenda"/.test(h);
  if (naEncomenda === /data-cupao>/.test(h)) falha(f, naEncomenda ? 'a encomenda não leva o botão dos 5%' : 'falta o botão dos 5%');
  if (/data-pagina="inicio"/.test(h)) {
    if (!/class="quem__frase">Nenhuma vela é por acaso\.</.test(h)) falha(f, 'falta a frase «Nenhuma vela é por acaso.» em destaque');
    const ordem = ['capa-coco', 'capa-pavios', 'capa-margaridas'].map((n) => h.indexOf(`/assets/video/${n}.mp4`));
    if (ordem.some((i) => i < 0) || !(ordem[0] < ordem[1] && ordem[1] < ordem[2])) falha(f, 'os vídeos da capa não estão pela ordem da Joyce (coco, pavios, margaridas)');
    if (h.includes('/assets/video/capa-verter')) falha(f, 'o vídeo da cera a verter saiu da capa (a Joyce, 4 dez 20:01)');
    // «O que prometemos? Porque comprar connosco?» (a Joyce, 3 dez): as promessas dela no fim da página inicial
    if (!['Queima lenta e limpa', 'Perfumam antes de acesas', 'Como no site', 'Prontas a oferecer'].every((t) => h.includes(`<strong>${t}</strong>`))) falha(f, 'faltam as promessas da Joyce no fim da página inicial');
  }
  if (/data-pagina="sobre"/.test(h) && !texto.includes('presentes, brindes, gestos, memórias, carinho e momentos')) falha(f, 'falta o «O que vendemos?» da Joyce (3 dez) no Sobre');
  if (/meio ambiente|não (são )?tóxic/i.test(texto)) falha(f, '«meio ambiente» e «não tóxicas» são alegações que a lei pede provadas: ficam fora do site');
  if (/data-pagina="ajuda"/.test(h) && !texto.includes('mais de 4 horas seguidas')) falha(f, 'os cuidados não dizem as 4 horas seguidas');
  if (/\b70 ?%|\b30 ?% na entrega|momentos diferentes/.test(texto)) falha(f, 'pagar em duas vezes (70%/30%) saiu a pedido da Joyce');
  // o que a Joyce pediu a 4 dez à noite: «Conheça os nossos aromas» no rodapé (e a página, com todos os aromas e a frase
  // de cada um) e «alguma mensagem especial» no exemplo das observações (os brindes têm o exemplo deles)
  if (!/href="[^"]*\/aromas\/">Conheça os nossos aromas</.test(h)) falha(f, 'o rodapé não tem «Conheça os nossos aromas»');
  if (/data-pagina="aromas"/.test(h)) {
    for (const a of catalogo.aromas) if (!h.includes(`<h2>${a.nome}</h2>`) || !a.descricao || !texto.includes(a.descricao)) falha(f, `falta o aroma ${a.nome} (com a frase dele)`);
    if ((h.match(/<li class="aroma" /g) || []).length !== catalogo.aromas.length) falha(f, 'há aromas a mais ou a menos');
  }
  const exemplo = h.match(/name="obs"[^>]*placeholder="([^"]*)"/);
  if (exemplo && !exemplo[1].startsWith('Ex.: a data do evento') && !exemplo[1].includes('alguma mensagem especial')) falha(f, 'o exemplo das observações não tem «alguma mensagem especial»');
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
// os produtos do cesto: um por produto, com fotografia e ligação que existem, e preço
const j = join(site, 'loja.json');
if (!existsSync(j)) falha(j, 'falta o loja.json do cesto');
else {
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
// as velas de aroma a 15,99 € (a Joyce, 4 dez), cada uma com o seu aroma, e lá estão a de frutos vermelhos e a de canela;
// as travessas coração são sempre de 500 ml
const velasDeAroma = catalogo.produtos.filter((p) => p.categoria === 'aromas');
for (const p of velasDeAroma) {
  if (p.preco !== 15.99) falha('content/produtos.json', `${p.id}: as velas de aroma são a 15,99 €`);
  if (!catalogo.aromas.some((a) => a.id === p.aroma)) falha('content/produtos.json', `${p.id}: sem aroma (ou um aroma que não existe)`);
}
for (const id of ['frutos-vermelhos', 'energia-de-canela']) if (!velasDeAroma.some((p) => p.id === id)) falha('content/produtos.json', `falta a vela de aroma ${id}`);
for (const p of catalogo.produtos) if (/^Travessa coração/.test(p.nome) && p.tamanho !== '500 ml') falha('content/produtos.json', `${p.id}: a travessa coração é sempre de 500 ml`);
// a vela de Natal da educadora passou a «Miminho de Natal», a 4,99 € e com 80 ml (a Joyce, 4 dez 19:33 e 19:41)
const miminho = catalogo.produtos.find((p) => p.id === 'miminho-de-natal');
if (!miminho || miminho.nome !== 'Miminho de Natal' || miminho.preco !== 4.99 || miminho.tamanho !== '80 ml' || !/^O miminho ideal para ti/.test(miminho.frase)) falha('content/produtos.json', 'o Miminho de Natal não está como a Joyce pediu (nome, 4,99 €, 80 ml, a descrição dela)');
// o que a Joyce pediu a 4 dez, 20:01–20:59, para os personalizados
const C = 'content/produtos.json';
const pers = catalogo.produtos.filter((p) => p.categoria === 'personalizados');
const nomeOc = (id) => catalogo.ocasioes.find((o) => o.id === id)?.nome;
const deOc = (id) => pers.filter((p) => p.ocasioes.includes(id)).map((p) => p.id);
if (nomeOc('com-nome') !== 'Personalizadas com Nome' || !deOc('com-nome').length) falha(C, 'falta a categoria «Personalizadas com Nome»');
if (nomeOc('namorados') !== 'Namorados' || deOc('namorados').length < 10) falha(C, 'falta a categoria «Namorados» com as velas dela');
if (nomeOc('agradecimento') !== 'Agradecimentos e felicitações') falha(C, 'a categoria é «Agradecimentos e felicitações»');
if (catalogo.ocasioes.some((o) => o.id === 'cha-de-bebe') || catalogo.produtos.some((p) => (p.ocasioes || []).includes('cha-de-bebe')) || /ch[áa]s? de beb[ée]/i.test(JSON.stringify(catalogo))) falha(C,'o «Chá de bebé» saiu de todo o site, também dos brindes (fica só «Nascimento»)');
if (deOc('aniversario').join() !== 'vela-aniversario-coroa,travessa-aniversario,travessa-aniversario-frase') falha(C, 'em Aniversário só ficam as do álbum dela');
if (deOc('educadores').includes('vela-obrigada')) falha(C, 'a vela «Obrigada» saiu de Educadores');
if (deOc('maes').includes('travessa-com-nomes')) falha(C, 'a travessa com nomes saiu de Mães e avós');
for (const p of pers.filter((x) => x.ocasioes.includes('namorados'))) if ((p.cores || []).join() !== 'branco,rosa-clarinho') falha(C, `${p.id}: nos Namorados as cores são branco e rosa clarinho`);
const prof = pers.find((p) => p.id === 'vela-professora');
if (!prof || prof.nome !== 'Vela para professores' || prof.tamanho !== '220 ml' || (prof.cores || []).join() !== 'rosa,azul' || !/disciplina do professor\/a/.test(prof.texto?.rotulo || '')) falha(C, 'a vela para professores não está como a Joyce pediu (nome, 220 ml, rosa e azul, a disciplina)');
const educ = pers.find((p) => p.id === 'vela-educadora');
if (!educ || !/educadoras, auxiliares, pediatras, amas, enfermeiras/.test(educ.frase) || educ.fotos.length < 3) falha(C, 'a vela da educadora não está como a Joyce pediu (a frase dela e mais fotografias)');
for (const id of ['anos-de-casado', 'bodas-de-ouro']) {
  const p = pers.find((x) => x.id === id);
  if (!p || p.tamanho !== '500 ml' || (p.cores || []).join() !== 'bege,branco,dourado,perola,verde-seco,vermelho-vinho') falha(C, `${id}: 500 ml e as cores dela (bege, branco, dourado, pérola, verde seco, vermelho vinho)`);
}
if (pers.find((x) => x.id === 'bodas-de-ouro')?.texto?.rotulo !== 'Quantos anos de casamento se está a comemorar?') falha(C, 'nas Bodas de Ouro o campo é «Quantos anos de casamento se está a comemorar?»');
for (const id of ['vela-crianca-ursinho', 'vela-crianca-comboio', 'vela-crianca-carrinho', 'vela-crianca-rotulo', 'vela-bebe-ursinho-margarida', 'travessa-melhor-mae-borboleta', 'travessa-profissionais', 'vela-logotipo', 'vela-obrigada-gerbera', 'travessa-conseguiste']) if (!pers.some((x) => x.id === id)) falha(C, `falta ${id} (pedida pela Joyce a 4 dez)`);
// o que estava nos álbuns dela de 3 dez e faltava (revisto a 5 dez): a travessa do álbum «Nascimento bebé unissexo» e
// os copinhos com estrelas do álbum dos brindes de menino
if (!/48 horas/.test(catalogo.categorias.find((c) => c.id === 'aromas')?.frase || '') || catalogo.produtos.some((p) => p.categoria === 'aromas' && !/48 horas/.test(p.frase))) falha(C, 'as velas de aroma duram cerca de 48 horas (a Joyce, 3 dez: «As nossas velas duram 48h»)');
if (!deOc('nascimento').includes('travessa-nascimento')) falha(C,'falta a travessa de nascimento (o álbum «Nascimento bebé unissexo» dela)');
if (!catalogo.produtos.some((p) => p.id === 'brinde-copinho-estrelas' && p.categoria === 'brindes')) falha(C, 'faltam os copinhos com estrelas (brindes de menino)');

if (erros.length) { console.error(`${erros.length} problema(s):\n` + erros.slice(0, 60).join('\n')); process.exit(1); }
console.log(`ok: ${paginas.length} páginas, ligações, fragmentos, imagens, partilhas, noindex, um <h1> por página, a faixa, as opiniões, o cesto e os textos legais conferidos`);
