// Constrói o site da Chama & Calma em _site/ (ou noutra pasta), com os ficheiros de assets/.
//   node src/build.mjs [--base=/chama-e-calma] [--site=https://…] [--final=sim] [--api=https://…] [--sem-imagens] [--saida=_site]
// --api: o Worker das encomendas (docs/ENCOMENDAS.md); sem ele, o botão de pagar só avisa que o pagamento não está ligado.
// As fotografias: python3 scripts/imagens.py (as versões web, com cache em .cache/imagens). Sem o manifesto, o gerador
// corre-o; com --sem-imagens (o workflow, que as prepara num passo à parte), não.
// O conteúdo está em content/ (o painel edita-o) e as regras em src/lib/regras.mjs: um problema que «bloqueia» pára a
// construção; um que «neutraliza» esconde só aquele produto; um que «avisa» só se escreve. No GitHub Actions, cada
// problema vai também como anotação (::error / ::warning): é o que o painel lê para dizer porque é que a publicação
// parou (o site publicado fica como estava).
import { mkdirSync, writeFileSync, readFileSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=?(.*)$/);
  return m ? [m[1], m[2]] : [a, ''];
}));
const cache = join(raiz, '.cache/imagens');
if (!('sem-imagens' in args) && !existsSync(join(cache, 'manifesto.json'))) execFileSync('python3', [join(raiz, 'scripts/imagens.py')], { stdio: 'inherit' });

const { CFG, PROBLEMAS, IMAGENS, FOTOS, CATALOGO } = await import('./util.mjs');
CFG.variante = args.variante || 'a';
CFG.base = (args.base || '').replace(/\/$/, '');
CFG.baseImg = (args['base-img'] ?? CFG.base).replace(/\/$/, '');
CFG.site = (args.site || CFG.site).replace(/\/$/, '');
CFG.previa = args.final !== 'sim';
CFG.versao = args.versao || String(Date.now()).slice(-6);
CFG.api = (args.api || '').replace(/\/$/, '');
const saida = resolve(raiz, args.saida || '_site');

// ——— as regras do conteúdo ———
const NO_CI = process.env.GITHUB_ACTIONS === 'true';
const escaparDados = (t) => String(t).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escaparPropriedade = (t) => escaparDados(t).replace(/:/g, '%3A').replace(/,/g, '%2C');
function anotar(nivel, t) {
  if (!NO_CI) return;
  const m = /^([^:]{3,80}?): (.+)$/s.exec(String(t));
  console.log(m ? `::${nivel} title=${escaparPropriedade(m[1])}::${escaparDados(m[2])}` : `::${nivel}::${escaparDados(t)}`);
}
function parar(titulo, erros, { tecnico = false } = {}) {
  console.error(`${titulo}\n` + erros.map((e) => ' - ' + e).join('\n'));
  for (const e of [...new Set(erros)].slice(0, 10)) anotar('error', tecnico ? `${e} (Não se corrige no painel.)` : e);
  process.exit(1);
}
for (const p of PROBLEMAS) console.log(`  ${p.classe === 'avisa' ? '!' : '×'} ${p.mensagem}`);
const bloqueiam = PROBLEMAS.filter((p) => p.classe === 'bloqueia');
if (bloqueiam.length) parar(`A publicação parou: ${bloqueiam.length === 1 ? 'um problema' : `${bloqueiam.length} problemas`} no conteúdo.`, bloqueiam.map((p) => p.mensagem));
for (const p of PROBLEMAS) anotar('warning', p.mensagem);
// cada fotografia que o conteúdo usa tem as versões web (o imagens.py fá-las a todas as de media/fotos)
const semVersoes = Object.keys(FOTOS).filter((n) => !IMAGENS[n] && existsSync(join(raiz, 'media/fotos', `${n}.jpg`)));
if (semVersoes.length) parar('Faltam as versões web de fotografias (correr python3 scripts/imagens.py):', semVersoes, { tecnico: true });

const { variante } = await import(`./${CFG.variante}.mjs`);
const { documento } = await import('./layout.mjs');
const { listaDePaginas, pecasJson } = await import('./paginas.mjs');

if (CFG.variante === 'a') {
  if (existsSync(saida)) rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });
  cpSync(join(raiz, 'assets'), join(saida, 'assets'), { recursive: true, filter: (f) => !f.endsWith('.DS_Store') });
  // as fotografias (.cache/imagens, do scripts/imagens.py): as versões web em assets/img/, e as duas do painel (o
  // projeto chama-e-calma-painel), com nomes que não mudam (nenhuma página as usa):
  //   assets/painel/fotos/<nome>.webp      a miniatura (320 px no lado maior)
  //   assets/painel/grandes/<nome>.webp    a grande (1024 px: a janela de cada fotografia)
  for (const pasta of ['img', 'painel/fotos', 'painel/grandes']) mkdirSync(join(saida, 'assets', pasta), { recursive: true });
  for (const [nome, m] of Object.entries(IMAGENS)) {
    if (!FOTOS[nome]) continue;
    const versoes = [...m.larguras.flatMap((w) => m.formatos.map((fmt) => `${nome}-${m.resumo}-${w}.${fmt}`)), `${nome}-${m.resumo}-${m.jpg}.jpg`];
    for (const f of versoes) cpSync(join(cache, f), join(saida, 'assets/img', f));
    for (const x of m.painel || []) {
      const destino = x.startsWith('miniatura-') ? `fotos/${x.slice('miniatura-'.length)}` : x.startsWith('grande-') ? `grandes/${x.slice('grande-'.length)}` : null;
      if (destino) cpSync(join(cache, x), join(saida, 'assets/painel', destino));
    }
  }
  // as contas da encomenda para o browser: as mesmas do Worker (src/lib/contas.mjs), como window.CCContas
  writeFileSync(join(saida, 'assets/js/contas.js'), contasParaOBrowser());
  writeFileSync(join(saida, '.nojekyll'), '');
  writeFileSync(join(saida, 'robots.txt'), CFG.previa ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n');
}

/** O src/lib/contas.mjs (só `export function` / `export const` no topo, sem imports) dentro de uma função, com o que
 *  exporta em window.CCContas. */
function contasParaOBrowser() {
  const fonte = readFileSync(join(raiz, 'src/lib/contas.mjs'), 'utf8');
  if (/^\s*import\b/m.test(fonte)) throw new Error('src/lib/contas.mjs não pode importar nada: vai tal e qual para o browser.');
  const nomes = [...fonte.matchAll(/^export (?:async )?(?:function|const|let) (\w+)/gm)].map((m) => m[1]);
  return `/* Gerado pelo src/build.mjs a partir de src/lib/contas.mjs: não mudar aqui. */\n(function () {\n'use strict';\n${fonte.replace(/^export /gm, '')}\nwindow.CCContas = { ${nomes.map((x) => `${x}: ${x}`).join(', ')} };\n})();\n`;
}

let n = 0;
for (const pg of listaDePaginas(variante)) {
  const html = documento(variante, pg);
  const ficheiro = pg.caminho.endsWith('.html') ? join(saida, pg.caminho) : join(saida, pg.caminho, 'index.html');
  mkdirSync(dirname(ficheiro), { recursive: true });
  writeFileSync(ficheiro, html);
  n += 1;
}
mkdirSync(saida, { recursive: true });
writeFileSync(join(saida, 'loja.json'), JSON.stringify(pecasJson()));
console.log(`site: ${n} páginas (${CATALOGO.produtos.length} produtos) em ${relative(raiz, saida)}/${CFG.base ? ` com base ${CFG.base}` : ''}${CFG.previa ? ', pré-visualização (noindex)' : ''}`);
