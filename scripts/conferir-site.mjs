// Confere o site construído (_site/), depois do src/build.mjs:
//   node scripts/conferir-site.mjs [_site] [/base]              o que o workflow corre em «Conferir o que sai»
//   node scripts/conferir-site.mjs [_site] [/base] --final      no site final: sem noindex (menos o cesto, a encomenda, as
//                                                               legais e o 404), o robots.txt aberto e sem «[por confirmar]»
//   node scripts/conferir-site.mjs [_site] [/base] --pedidos    também o que a Joyce pediu até 9 dez 2026 (só à mão)
//
// O que se confere sempre: ligações, fragmentos (#…) e ficheiros que existem, um só <h1>, título, descrição e partilha
// em cada página, o noindex da pré-visualização, o robots.txt e o sitemap.xml (as páginas de destino, com a data de
// cada uma quando há a história do git), nada de «undefined», a faixa do topo com o código da primeira
// encomenda, o botão dos 5% e a janela dos 5% da primeira visita, as palavras do texto, as opiniões, a frase e os vídeos da capa na página inicial, as 4 horas nos cuidados, a
// página dos aromas (os que estão à venda, com a frase de cada um), «Conheça os nossos aromas» no rodapé, a «mensagem
// especial» no exemplo das observações, os produtos do cesto (loja.json), as miniaturas do painel, o Livro de
// Reclamações no rodapé, o botão «Encomendar e pagar», nenhum telefone à vista e nenhuma das frases que a lei proíbe
// (legal-comum). Os textos fixos vêm do código (src/conteudo.mjs): o painel não os muda.
//
// --pedidos: o CONTEÚDO como a Joyce o pediu até 5 dez 2026 (os preços, os tamanhos, as cores e as ocasiões dos
// personalizados…) e as 3 palavras das travessas coração (9 dez), congelado aqui. Serviu para conferir os pedidos dela antes do painel; DEPOIS DE ELA MEXER NO
// PAINEL, o que ela gravou vale mais do que isto (nunca se «corrige» o conteúdo dela para passar aqui). Fica fora do
// workflow.
//
// No GitHub Actions, cada falha vai também como anotação (::error): é o que o painel lê para dizer porque é que a
// publicação parou.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { procurarFrasesProibidas } from '../legal-comum/index.mjs';
import { conferirAssinatura } from '../src/assinatura-r-digital.mjs';
import { historia } from '../src/datas.mjs';
import { MARCA, EMAIL, CATALOGO, IMAGENS, FOTOS, TODOS_AROMAS } from '../src/util.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const final = process.argv.includes('--final');
const pedidos = process.argv.includes('--pedidos');
const site = resolve(raiz, args[0] || '_site');
const base = (args[1] || '').replace(/\/$/, '');
const catalogo = CATALOGO;
const erros = [];
const daJoyce = [];   // as que se corrigem no painel (um texto dela): vão para as anotações sem «(Não se corrige no painel.)»
const falha = (f, m, { texto = false } = {}) => { const e = `${f.replace(site, '')}: ${m}`; erros.push(e); if (texto) daJoyce.push(e); };
/* O máximo de palavras do texto de um produto (texto.palavras, um inteiro positivo), ou 0 sem limite. */
const palavrasDe = (p) => (Number.isInteger(p?.texto?.palavras) && p.texto.palavras > 0 ? p.texto.palavras : 0);
/* Quantas palavras tem um texto: o que está entre espaços (como no site.js e no Worker). */
const contarPalavras = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

const paginas = [];
(function andar(d) {
  for (const n of readdirSync(d)) {
    const f = join(d, n);
    if (statSync(f).isDirectory()) { if (n !== 'assets') andar(f); } else if (n.endsWith('.html')) paginas.push(f);
  }
})(site);
// início, loja, categorias, produtos e: aromas, cesto, encomenda, obrigado, sobre, ajuda, contactos, termos, privacidade, 404
const esperadas = 1 + 1 + catalogo.categorias.length + catalogo.produtos.length + 10;
if (paginas.length !== esperadas) falha(site, `esperava ${esperadas} páginas, há ${paginas.length}`);
// as que ficam fora do Google também no site final (noindex) e fora do sitemap; as outras são as páginas de destino
const FORA = new Set(['/cesto/', '/encomenda/', '/encomenda/obrigado/', '/termos/', '/privacidade/', '/404.html']);
const caminhoDe = (f) => f.slice(site.length).replace(/index\.html$/, '');
const enderecoDe = new Map();   // caminho → o og:url da página (o endereço completo dela)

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
  if (!/<meta name="description" content="[^"]+">/.test(h)) falha(f, 'sem descrição');
  const fora = !final || FORA.has(caminhoDe(f));
  if (fora !== h.includes('name="robots" content="noindex')) falha(f, !final ? 'a pré-visualização tem de ser noindex' : fora ? 'tem de ser noindex (fica fora do Google)' : 'o site final não pode ser noindex');
  const ogUrl = h.match(/<meta property="og:url" content="([^"]+)">/)?.[1];
  if (!ogUrl) falha(f, 'sem og:url'); else enderecoDe.set(caminhoDe(f), ogUrl.replace(/&amp;/g, '&'));
  const canonico = h.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (fora ? canonico : canonico !== ogUrl) falha(f, fora ? 'uma página fora do Google não leva o canonical' : 'o canonical tem de ser o endereço da página (o og:url)');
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
  for (const [, href] of h.matchAll(/href="mailto:([^"?]+)/g)) if (href !== EMAIL) falha(f, `email que não é o da marca (o dos dados legais): ${href}`);
  const og = h.match(/property="og:image" content="([^"]+)"/);
  if (!og) falha(f, 'sem og:image');
  else { const p = og[1].replace(/^https?:\/\/[^/]+/, ''); if (!existe(p)) falha(f, `og:image em falta: ${p}`); }
  const texto = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const p of procurarFrasesProibidas(texto)) falha(f, `a frase «${p.frase}» não pode estar no site: tira-a do texto`, { texto: true });
  for (const fr of ['mudar de ideias', 'sem dar justificação', 'sem indicar o motivo', 'basta dizer', 'Como desistir', 'sem complicações', 'para se arrepender']) if (texto.toLowerCase().includes(fr.toLowerCase())) falha(f, `a frase «${fr}» não pode estar no site: tira-a do texto`, { texto: true });
  // Um número à vista leva sempre o custo da chamada ao lado (DL 59/2021, art. 3.º; 27 dez 2026: até aqui era proibido
  // tê-lo, e a lei pede o telefone de quem vende à distância: DL 24/2014, art. 4.º, n.º 1, a)).
  if (/(?:\b351\s?)?\b9\d{2}\s?\d{3}\s?\d{3}\b(?!\s*\(?Chamada para )/.test(texto)) falha(f, 'tem um número de telefone sem o custo da chamada ao lado: tira-o do texto, ou põe a nota a seguir', { texto: true });
  if (/n[ãa]o (s[ãa]o )?t[óo]xic|meio ambiente/i.test(texto)) falha(f, '«não tóxicas» e «meio ambiente» são alegações que se têm de provar: tira-as do texto', { texto: true });
  if (!/Livro de Reclamações/.test(h)) falha(f, 'sem a ligação ao Livro de Reclamações no rodapé');
  for (const e of conferirAssinatura(h)) falha(f, e);
  if (!/<div class="faixa">/.test(h) || !h.includes(MARCA.desconto.codigo)) falha(f, `falta a faixa do topo com o código ${MARCA.desconto.codigo}`);
  if (/data-pagina="inicio"/.test(h) && !/class="seccao contentor opinioes"/.test(h)) falha(f, 'a página inicial não tem as opiniões');
  // o botão dos 5% em todo o site (menos na encomenda, que tem o campo do código, e no obrigado, que vem depois dela), a
  // frase em grande e os vídeos da capa pela ordem da Joyce (4 dez), as promessas dela no fim da página inicial e o «O
  // que vendemos?» no Sobre (3 dez), as 4 horas seguidas nos cuidados
  const naEncomenda = /data-pagina="(encomenda|obrigado)"/.test(h);
  if (naEncomenda === /data-cupao>/.test(h)) falha(f, naEncomenda ? 'a encomenda e o obrigado não levam o botão dos 5%' : 'falta o botão dos 5%');
  // a janela dos 5% da primeira visita (a Joyce, 9 dez 2026), onde está o botão dos 5%
  if (naEncomenda === /<dialog [^>]*data-boas-vindas[ >]/.test(h)) falha(f, naEncomenda ? 'a encomenda e o obrigado não levam a janela dos 5%' : 'falta a janela dos 5% da primeira visita');
  // as contas da encomenda (o assets/js/contas.js que o build gera) antes do site.js, só onde se fazem
  const contas = h.indexOf('/assets/js/contas.js'), siteJs = h.indexOf('/assets/js/site.js');
  if (/data-pagina="(cesto|encomenda|obrigado)"/.test(h) ? !(contas > 0 && contas < siteJs) : contas >= 0) falha(f, 'o contas.js tem de ir antes do site.js no cesto, na encomenda e no obrigado (e só aí)');
  if (/data-pagina="inicio"/.test(h)) {
    if (!/class="quem__frase">Nenhuma vela é por acaso\.</.test(h)) falha(f, 'falta a frase «Nenhuma vela é por acaso.» em destaque');
    const ordem = ['capa-coco', 'capa-pavios', 'capa-margaridas'].map((n) => h.indexOf(`/assets/video/${n}.mp4`));
    if (ordem.some((i) => i < 0) || !(ordem[0] < ordem[1] && ordem[1] < ordem[2])) falha(f, 'os vídeos da capa não estão pela ordem da Joyce (coco, pavios, margaridas)');
    if (h.includes('/assets/video/capa-verter')) falha(f, 'o vídeo da cera a verter saiu da capa (a Joyce, 4 dez 20:01)');
    if (!['Queima lenta e limpa', 'Perfumam antes de acesas', 'Como no site', 'Prontas a oferecer'].every((t) => h.includes(`<strong>${t}</strong>`))) falha(f, 'faltam as promessas da Joyce no fim da página inicial');
  }
  if (/data-pagina="sobre"/.test(h) && !texto.includes('presentes, brindes, gestos, memórias, carinho e momentos')) falha(f, 'falta o «O que vendemos?» da Joyce (3 dez) no Sobre');
  if (/data-pagina="ajuda"/.test(h) && !texto.includes('mais de 4 horas seguidas')) falha(f, 'os cuidados não dizem as 4 horas seguidas');
  // «Conheça os nossos aromas» no rodapé, e a página com os aromas à venda e a frase de cada um (a Joyce, 4 dez à noite)
  if (!/href="[^"]*\/aromas\/">Conheça os nossos aromas</.test(h)) falha(f, 'o rodapé não tem «Conheça os nossos aromas»');
  if (/data-pagina="aromas"/.test(h)) {
    for (const a of catalogo.aromas) if (!h.includes(`<h2>${a.nome}</h2>`) || !texto.includes(a.descricao)) falha(f, `falta o aroma ${a.nome} (com a frase dele)`);
    if ((h.match(/<li class="aroma" /g) || []).length !== catalogo.aromas.length) falha(f, 'há aromas a mais ou a menos');
  }
  const exemplo = h.match(/name="obs"[^>]*placeholder="([^"]*)"/);
  if (exemplo && !exemplo[1].startsWith('Ex.: a data do evento') && !exemplo[1].includes('alguma mensagem especial')) falha(f, 'o exemplo das observações não tem «alguma mensagem especial»');
  if (!/data-cesto-contador/.test(h)) falha(f, 'o cabeçalho não tem o contador do cesto');
  if (/data-pagina="encomenda"/.test(h) && !/Encomendar e pagar/.test(h)) falha(f, 'a encomenda não tem o botão «Encomendar e pagar»');
  if (/data-pagina="produto"/.test(h) && !/data-produto=/.test(h)) falha(f, 'a ficha não tem o formulário');
  if (/(gerad[oa]s? (por|com) (IA|inteligência artificial))/i.test(texto)) falha(f, 'menção a imagens de IA');
  if (final && /por-confirmar/.test(h)) falha(f, 'ainda tem «[por confirmar]» (não pode ir para o ar assim)');
  if (pedidos && /\b70 ?%|\b30 ?% na entrega|momentos diferentes/.test(texto)) falha(f, 'pagar em duas vezes (70%/30%) saiu a pedido da Joyce');
}
// o sitemap: as páginas de destino (todas menos as FORA), pelo endereço de cada uma (o og:url), e cada uma com a data
// quando o repositório tem a história (src/datas.mjs; a cópia do ensaio do painel não a tem, e um checkout raso também
// não: aí o src/build.mjs avisa e as datas ficam de fora)
{
  const sm = join(site, 'sitemap.xml');
  if (!existsSync(sm)) falha(sm, 'falta o sitemap.xml');
  else {
    const x = readFileSync(sm, 'utf8');
    if (!x.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n') || !x.endsWith('</urlset>\n')) falha(sm, 'não tem o princípio e o fim de um sitemap');
    const urls = [...x.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)].map(([, loc, data]) => [loc.replace(/&amp;/g, '&'), data]);
    if (urls.length !== (x.match(/<url>/g) || []).length) falha(sm, 'cada <url> leva só o <loc> e o <lastmod>');
    const destino = paginas.map(caminhoDe).filter((c) => !FORA.has(c)).map((c) => enderecoDe.get(c));
    const locs = urls.map(([loc]) => loc);
    for (const e of destino) if (!locs.includes(e)) falha(sm, `falta ${e}`);
    for (const l of locs) if (!destino.includes(l)) falha(sm, `não pode ter ${l} (só as páginas de destino)`);
    if (new Set(locs).size !== locs.length) falha(sm, 'tem endereços repetidos');
    const { commits } = historia(raiz);
    for (const [loc, data] of urls) {
      if (data ? !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/.test(data) || Number.isNaN(Date.parse(data)) : commits) falha(sm, data ? `${loc}: «${data}» não é uma data com a hora e o fuso` : `${loc}: sem data (com a história do git, todas têm)`);
    }
  }
  // o robots.txt: na pré-visualização, fechado a todos menos às pré-visualizações das ligações (o facebookexternalhit e o
  // WhatsApp); no site final, aberto, com o endereço do sitemap
  const rb = join(site, 'robots.txt');
  const certo = final ? `User-agent: *\nAllow: /\nSitemap: ${enderecoDe.get('/')}sitemap.xml\n`
    : 'User-agent: facebookexternalhit\nAllow: /\n\nUser-agent: WhatsApp\nAllow: /\n\nUser-agent: *\nDisallow: /\n';
  if (!existsSync(rb) || readFileSync(rb, 'utf8') !== certo) falha(rb, final ? 'o do site final abre o site a todos e diz onde está o sitemap' : 'o da pré-visualização fecha o site a todos, menos ao facebookexternalhit e ao WhatsApp');
}
// o #… de cada ligação existe na página de destino (um id ou uma ocasião do filtro)
for (const [de, para, frag] of fragmentos) {
  const h = readFileSync(para, 'utf8');
  if (!h.includes(`id="${frag}"`) && !h.includes(`data-ocasiao="${frag}"`)) falha(de, `#${frag} não existe em ${para.replace(site, '')}`);
}
// os produtos do cesto: um por produto no site, com fotografia e ligação que existem, e preço
const j = join(site, 'loja.json');
if (!existsSync(j)) falha(j, 'falta o loja.json do cesto');
else {
  const loja = JSON.parse(readFileSync(j, 'utf8'));
  if (loja.produtos.length !== catalogo.produtos.length) falha(j, `${loja.produtos.length} produtos em vez de ${catalogo.produtos.length}`);
  for (const p of loja.produtos) {
    if (!existe(p.url)) falha(j, `${p.id}: ligação partida ${p.url}`);
    if (!existe(p.foto)) falha(j, `${p.id}: fotografia em falta ${p.foto}`);
    if (typeof p.preco !== 'number') falha(j, `${p.id}: sem preço (o cesto precisa dele)`);
    // o que o Worker das encomendas confere (docs/ENCOMENDAS.md §1): as escolhas são as da ficha
    if (!Array.isArray(p.cores) || !Array.isArray(p.aromas) || typeof p.obs !== 'boolean') falha(j, `${p.id}: faltam as cores, os aromas ou as observações (versão 1)`);
    else {
      for (const c of p.cores) if (!loja.cores[c]) falha(j, `${p.id}: a cor ${c} não tem nome`);
      for (const a of p.aromas) if (!loja.aromas[a]) falha(j, `${p.id}: o aroma ${a} não tem nome`);
    }
    if (p.texto !== null && !(p.texto && typeof p.texto.rotulo === 'string' && Number.isInteger(p.texto.max) && typeof p.texto.obrigatorio === 'boolean')) falha(j, `${p.id}: o texto não está no formato do Worker`);
    // as palavras do texto (a Joyce, 9 dez 2026): o Worker conta-as pelo loja.json, e a ficha diz-as e conta-as
    const n = palavrasDe(catalogo.produtos.find((x) => x.id === p.id));
    if (n ? p.texto?.palavras !== n : p.texto && 'palavras' in p.texto) falha(j, `${p.id}: as palavras do texto não são as do produto (${n || 'sem limite'})`);
    const ficha = join(site, 'produto', p.id, 'index.html');
    if (existsSync(ficha)) {
      const hf = readFileSync(ficha, 'utf8');
      const campo = /<input name="texto"[^>]*>/.exec(hf)?.[0] || '';
      if (n && (!campo.includes(`data-palavras="${n}"`) || !hf.includes(`até ${n} palavra${n === 1 ? '' : 's'}`))) falha(ficha, `a ficha não diz «até ${n} palavras» ou o campo não as conta`);
      if (!n && /data-palavras|palavras\)/.test(campo + (/<span class="campo__rotulo">[\s\S]*?<\/span>\s*<input name="texto"/.exec(hf)?.[0] || ''))) falha(ficha, 'a ficha fala de palavras sem o produto as limitar');
    }
  }
  if (loja.versao !== 1) falha(j, `versão ${loja.versao} (o Worker das encomendas só lê a 1)`);
  if (!Array.isArray(loja.pagamentos) || !loja.pagamentos.length || !loja.pagamentos.every((x) => ['mbway', 'multibanco', 'cartao'].includes(x))) falha(j, `formas de pagamento que o Worker não conhece: ${JSON.stringify(loja.pagamentos)}`);
  if (!loja.empresa || !loja.empresa.nome || !/^\d{9}$/.test(loja.empresa.nif || '') || !/@/.test(loja.empresa.email || '')) falha(j, 'falta quem vende (empresa: nome, NIF e email) para os emails das encomendas');
  for (const x of loja.entregas) if (typeof x.preco !== 'number' || typeof x.morada !== 'boolean') falha(j, `a entrega ${x.id} não tem preço ou «morada»`);
  // a página da encomenda só oferece as formas de pagamento que o Worker conhece, pelos ids
  const enc = readFileSync(join(site, 'encomenda/index.html'), 'utf8');
  const valores = [...enc.matchAll(/name="pagamento" value="([^"]*)"/g)].map((m) => m[1]);
  if (valores.join() !== loja.pagamentos.join()) falha(j, `a encomenda oferece ${valores.join(', ')} e o loja.json diz ${loja.pagamentos.join(', ')}`);
}
// as contas no browser: as mesmas do Worker (src/lib/contas.mjs)
{
  const c = join(site, 'assets/js/contas.js');
  if (!existsSync(c)) falha(c, 'falta o contas.js (o build gera-o a partir de src/lib/contas.mjs)');
  else {
    const janela = {};
    new Function('window', readFileSync(c, 'utf8'))(janela);
    const K = janela.CCContas;
    const lj = { quantidade: [{ min: 31, percentagem: 5 }, { min: 51, percentagem: 10 }], desconto: { codigo: 'PRIMEIRA5', percentagem: 5 } };
    const r = K && K.contas({ linhas: [{ preco: 34.99, qtd: 1 }, { preco: 2.5, qtd: 3 }], loja: lj, entrega: { preco: 5.9 }, codigo: true });
    if (!r || r.subtotal !== 4249 || r.desconto !== 212 || r.portes !== 590 || r.total !== 4627) falha(c, `as contas no browser não dão o que deviam: ${JSON.stringify(r)}`);
  }
}
// as fotografias do site: cada uma das usadas tem as versões web; e todas, as duas do painel (o projeto
// chama-e-calma-painel vai buscá-las pelo nome: /assets/painel/fotos/<nome>.webp e /assets/painel/grandes/<nome>.webp)
for (const p of catalogo.produtos) for (const f of p.fotos) if (!IMAGENS[f]) falha(site, `${p.id}: a fotografia ${f} não tem as versões web`);
// 27 dez 2026: cada ficha diz se a vela tem os 14 dias, quem a faz e os avisos; e as páginas legais, só o que acontece.
{
  const textoDe = (rel) => { const f = join(site, rel); return existsSync(f) ? readFileSync(f, 'utf8').replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ') : ''; };
  const morada = String(MARCA.empresa?.morada || '').trim();
  for (const p of catalogo.produtos) {
    const f = `/produto/${p.id}/index.html`;
    const t = textoDe(f);
    const diz = (cond, m) => { if (!cond) falha(site + f, m); };
    diz(t.includes(`Feita por: ${MARCA.nome}`) && t.includes(EMAIL) && (!morada || t.includes(morada)), 'a ficha não diz quem faz a vela, com a morada e o email');
    diz(/Atenção: .*Não deixar a vela acesa sem ninguém a ver/.test(t), 'a ficha não traz os avisos da vela');
    diz(p.personalizado ? /não tem os 14 dias para desistir/.test(t) : /Tem 14 dias para desistir da compra/.test(t), 'a ficha não diz se a vela tem os 14 dias para desistir');
    if (/donut|bolachas|chocolate|gengibre/i.test(p.frase)) diz(/É cera, não se come\./.test(t), 'parece comida, e a ficha não diz que não se come');
    if ((p.ocasioes || []).includes('criancas')) diz(/Não é um brinquedo\./.test(t), 'é para crianças, e a ficha não diz que não é um brinquedo');
  }
  const termos = textoDe('/termos/index.html');
  const legais = [
    [!/em anexo/.test(termos), 'os Termos prometem um anexo que não vai'],
    [!/durante 10 anos|guardadas 10 anos/.test(termos + textoDe('/privacidade/index.html')), 'diz que guarda as encomendas 10 anos, e o servidor apaga-as aos 400 dias (só as faturas ficam 10 anos)'],
    [/chega no máximo em 30 dias/.test(termos) && /chega no máximo em 30 dias/.test(textoDe('/ajuda/index.html')), 'falta a data-limite da entrega (Termos e Ajuda)'],
    [termos.includes(`o código ${MARCA.desconto.codigo} dá ${MARCA.desconto.percentagem}%`), 'os Termos não dizem as condições do código da primeira encomenda'],
    [!morada || termos.split(MARCA.empresa.nome).length > 2, 'o formulário de desistência está sem o nome de quem vende'],
    [['CTT', 'Autoridade Tributária', 'manutenção do site e dos painéis', 'guardar as encomendas feitas no site'].every((x) => textoDe('/privacidade/index.html').includes(x)), 'a privacidade não diz todos os que recebem os dados'],
  ];
  if (new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' }) > MARCA.natal.fim) legais.push([!/Encomendas( de Natal)? até \d+ de/i.test(textoDe('/ajuda/index.html') + textoDe('/loja/natal/index.html')), 'o prazo do Natal já passou e ainda se vê']);
  for (const [cond, m] of legais) if (!cond) falha(site, m);
}
for (const c of catalogo.categorias) if (!IMAGENS[c.foto]) falha(site, `${c.id}: a fotografia ${c.foto} não tem as versões web`);
for (const n of Object.keys(IMAGENS).filter((x) => FOTOS[x])) {
  for (const t of ['fotos', 'grandes']) if (!existsSync(join(site, 'assets/painel', t, `${n}.webp`))) falha(site, `falta a ${t === 'fotos' ? 'miniatura' : 'grande'} do painel de ${n}`);
}

// ——— --pedidos: o conteúdo como a Joyce o pediu até 5 dez 2026 (ver o cabeçalho: depois do painel, vale o dela) ———
if (pedidos) {
  const C = 'content/produtos/';
  // as velas de aroma a 15,99 € (4 dez), cada uma com o seu aroma, e lá estão a de frutos vermelhos e a de canela; as
  // travessas coração são sempre de 500 ml
  const velasDeAroma = catalogo.produtos.filter((p) => p.categoria === 'aromas');
  for (const p of velasDeAroma) {
    if (p.preco !== 15.99) falha(C, `${p.id}: as velas de aroma são a 15,99 €`);
    if (!TODOS_AROMAS.some((a) => a.id === p.aroma)) falha(C, `${p.id}: sem aroma (ou um aroma que não existe)`);
  }
  for (const id of ['frutos-vermelhos', 'energia-de-canela']) if (!velasDeAroma.some((p) => p.id === id)) falha(C, `falta a vela de aroma ${id}`);
  for (const p of catalogo.produtos) if (/^Travessa coração/.test(p.nome) && p.tamanho !== '500 ml') falha(C, `${p.id}: a travessa coração é sempre de 500 ml`);
  // a vela de Natal da educadora passou a «Miminho de Natal», a 4,99 € e com 80 ml (4 dez 19:33 e 19:41)
  const miminho = catalogo.produtos.find((p) => p.id === 'miminho-de-natal');
  if (!miminho || miminho.nome !== 'Miminho de Natal' || miminho.preco !== 4.99 || miminho.tamanho !== '80 ml' || !/^O miminho ideal para ti/.test(miminho.frase)) falha(C, 'o Miminho de Natal não está como a Joyce pediu (nome, 4,99 €, 80 ml, a descrição dela)');
  // os personalizados (4 dez, 20:01–20:59)
  const pers = catalogo.produtos.filter((p) => p.categoria === 'personalizados');
  const nomeOc = (id) => catalogo.ocasioes.find((o) => o.id === id)?.nome;
  const deOc = (id) => pers.filter((p) => p.ocasioes.includes(id)).map((p) => p.id);
  if (nomeOc('com-nome') !== 'Personalizadas com Nome' || !deOc('com-nome').length) falha(C, 'falta a categoria «Personalizadas com Nome»');
  if (nomeOc('namorados') !== 'Namorados' || deOc('namorados').length < 10) falha(C, 'falta a categoria «Namorados» com as velas dela');
  if (nomeOc('agradecimento') !== 'Agradecimentos e felicitações') falha(C, 'a categoria é «Agradecimentos e felicitações»');
  if (catalogo.ocasioes.some((o) => o.id === 'cha-de-bebe') || catalogo.produtos.some((p) => (p.ocasioes || []).includes('cha-de-bebe')) || /ch[áa]s? de beb[ée]/i.test(JSON.stringify(catalogo))) falha(C, 'o «Chá de bebé» saiu de todo o site, também dos brindes (fica só «Nascimento»)');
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
  // o que estava nos álbuns dela de 3 dez e faltava (revisto a 5 dez): a travessa do álbum «Nascimento bebé unissexo», os
  // copinhos com estrelas do álbum dos brindes de menino, e as 48 horas das velas de aroma
  if (!/48 horas/.test(catalogo.categorias.find((c) => c.id === 'aromas')?.frase || '') || catalogo.produtos.some((p) => p.categoria === 'aromas' && !/48 horas/.test(p.frase))) falha(C, 'as velas de aroma duram cerca de 48 horas (a Joyce, 3 dez: «As nossas velas duram 48h»)');
  if (!deOc('nascimento').includes('travessa-nascimento')) falha(C, 'falta a travessa de nascimento (o álbum «Nascimento bebé unissexo» dela)');
  if (!catalogo.produtos.some((p) => p.id === 'brinde-copinho-estrelas' && p.categoria === 'brindes')) falha(C, 'faltam os copinhos com estrelas (brindes de menino)');
  // as velas em forma de coração levam no máximo 3 palavras (a Joyce, 9 dez 2026: «se não ficar pré-definido, acham que
  // aquilo tem que caber um testamento»), e o exemplo de cada uma cabe nelas
  const coracoes = catalogo.produtos.filter((p) => /^Travessa coração/.test(p.nome));
  if (coracoes.length !== 13) falha(C, `as travessas coração eram 13 a 9 dez (há ${coracoes.length})`);
  for (const p of coracoes) {
    if (palavrasDe(p) !== 3) falha(C, `${p.id}: a travessa coração leva no máximo 3 palavras (a Joyce, 9 dez)`);
    const ex = String(p.texto?.exemplo || '').replace(/^Ex\.:\s*/, '');
    if (contarPalavras(ex) > 3) falha(C, `${p.id}: o exemplo «${ex}» tem mais de 3 palavras`);
  }
}

if (erros.length) {
  console.error(`${erros.length} problema(s):\n` + erros.slice(0, 60).join('\n'));
  if (process.env.GITHUB_ACTIONS === 'true') {
    const dados = (t) => String(t).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    // os textos dela primeiro, com «Textos» por título; o resto não se corrige no painel
    for (const e of daJoyce.slice(0, 10)) console.log(`::error title=Textos::${dados(e)}`);
    for (const e of erros.filter((x) => !daJoyce.includes(x)).slice(0, Math.max(0, 10 - daJoyce.length))) console.log(`::error::${dados(`${e} (Não se corrige no painel.)`)}`);
  }
  process.exit(1);
}
console.log(`ok: ${paginas.length} páginas, ligações, fragmentos, imagens, miniaturas do painel, partilhas, ${final ? 'indexáveis (menos as de fora)' : 'noindex'}, o robots.txt, o sitemap, um <h1> por página, a faixa, as opiniões, o cesto e os textos legais conferidos${pedidos ? ', e os pedidos da Joyce até 9 dez' : ''}`);
