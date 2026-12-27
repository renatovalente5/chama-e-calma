// Testes rápidos do conteúdo e das regras (correm antes de cada publicação):  node scripts/testar.mjs
// O site construído confere-se depois, com o scripts/conferir-site.mjs (no workflow, em «Conferir o que sai»).
//
// O CONTEÚDO MUDA NO PAINEL (o projeto chama-e-calma-painel): os preços, as fotografias, os produtos, os aromas e as
// cores são da Joyce. No conteúdo de hoje confere-se só o que pararia ou estragaria o site (o que bloqueia, e um
// produto no site que o gerador esconderia); um aviso, ou um produto fora do site («No site» desligado), não pára nada.
// As contas das regras (o desconto de quantidade, os portes, as cores e os aromas de cada produto) conferem-se em dados
// CONGELADOS AQUI como estavam a 5 dez 2026: um preço novo no painel nunca pára a publicação. No GitHub Actions, cada
// falha vai também como anotação (::error), como as do gerador: é o que o painel lê para dizer porque é que a
// publicação parou.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../src/lib/regras.mjs';
import { emailDe } from '../src/util.mjs';
import * as util from '../src/util.mjs';
import { historia, dataDe, fontesDoHtml } from '../src/datas.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const ler = (f) => JSON.parse(readFileSync(RAIZ + f, 'utf8'));
const loja = ler(R.FICHEIROS.loja);
const catalogo = ler(R.FICHEIROS.catalogo);
const fotos = ler(R.FICHEIROS.fotos);
const produtos = Object.fromEntries(readdirSync(RAIZ + R.PASTAS.produtos).filter((f) => f.endsWith('.json')).sort()
  .map((f) => [f.slice(0, -5), ler(`${R.PASTAS.produtos}/${f}`)]));

let ok = 0;
const falhas = [];
const conferir = (cond, msg) => (cond ? ok++ : falhas.push(msg));

// 1. O conteúdo de hoje: nada que bloqueie, e nenhum produto no site escondido (também com o que há em media/fotos/,
//    como o gerador). Os avisos e os produtos fora do site não contam: o painel deixa gravá-los, e o gerador segue.
const conteudo = { loja, catalogo, produtos, fotos };
const nomesEm = (pasta) => { try { return readdirSync(RAIZ + pasta); } catch { return []; } };
const ficheiros = { fotos: nomesEm(R.PASTAS.fotos).filter((f) => /\.jpg$/i.test(f)).map((f) => f.replace(/\.jpg$/i, '')) };
const paramOSite = (lista, prods = produtos) => lista.filter((p) => p.classe === 'bloqueia' || (p.classe === 'neutraliza' && R.noSite(prods[String(p.chave).split(':')[1]])));
const doConteudo = [];
for (const [lista, oQue] of [[R.problemas(conteudo), 'problemas no conteúdo'], [R.problemas({ ...conteudo, ficheiros }), 'problemas com os ficheiros']]) {
  const maus = paramOSite(lista);
  doConteudo.push(...maus);
  conferir(!maus.length, `${oQue}: ${maus.map((p) => p.mensagem).join(' | ')}`);
}

// 2. As contas das regras, em dados de 5 dez 2026 congelados aqui (só os campos que as regras lêem)
const LOJA = {
  entregas: [{ id: 'ctt', preco: 5.9 }, { id: 'mao', preco: 3.5 }, { id: 'recolha', preco: 0 }],
  quantidade: [{ min: 31, percentagem: 5, texto: 'Acima de 30 unidades' }, { min: 51, percentagem: 10, texto: 'Acima de 50 unidades' }, { min: 100, percentagem: 15, texto: 'A partir de 100 unidades' }],
};
const CAT = {
  aromas: [{ id: 'alecrim', nome: 'Alecrim' }, { id: 'frutos-vermelhos', nome: 'Frutos vermelhos', disponivel: false }, { id: 'lavanda', nome: 'Lavanda' }],
  cores: [{ id: 'branco', nome: 'Branco' }, { id: 'rosa', nome: 'Rosa', disponivel: false }, { id: 'azul', nome: 'Azul' }],
};
conferir(R.descontoDeQuantidade(LOJA, 30) === 0 && R.descontoDeQuantidade(LOJA, 31) === 5 && R.descontoDeQuantidade(LOJA, 50) === 5
  && R.descontoDeQuantidade(LOJA, 51) === 10 && R.descontoDeQuantidade(LOJA, 99) === 10 && R.descontoDeQuantidade(LOJA, 100) === 15
  && R.descontoDeQuantidade(LOJA, 400) === 15 && R.descontoDeQuantidade({}, 400) === 0, 'o desconto de quantidade: 5% acima de 30, 10% acima de 50, 15% a partir de 100 (o maior escalão atingido)');
conferir(R.portesDe(LOJA, 'ctt') === 590 && R.portesDe(LOJA, 'mao') === 350 && R.portesDe(LOJA, 'recolha') === 0 && R.portesDe(LOJA, 'drone') === null, 'os portes de cada entrega, em cêntimos (a recolha a 0; uma que não existe, null)');
conferir(R.precoDe({ preco: 15.99 }) === 1599 && R.precoDe({ preco: 3.85 }) === 385 && R.precoDe({ preco: 0 }) === null && R.precoDe({}) === null && R.precoDe({ preco: '15' }) === null, 'o preço em cêntimos (sem preço, ou a 0, null)');
conferir(R.centimos(0.1 + 0.2) === 30 && R.centimos(34.99 * 3) === 10497, 'os cêntimos arredondam as contas');
conferir(R.coresDe({ cores: ['azul', 'rosa', 'branco', 'nao-existe'] }, CAT).map((c) => c.id).join() === 'azul,branco' && R.coresDe({}, CAT).length === 0,
  'as cores de um produto: as dele que estão disponíveis, pela ordem dele');
conferir(R.aromasDe({ aromas: true }, CAT).map((a) => a.id).join() === 'alecrim,lavanda' && R.aromasDe({ aromas: false }, CAT).length === 0,
  'os aromas de um produto: todos os disponíveis, se o cliente escolhe');
conferir(R.noSite({}) && !R.noSite({ publicado: false }) && R.compravel({ preco: 5 }) && !R.compravel({ preco: 5, publicado: false }) && !R.compravel({ preco: 0 }),
  'no site e comprável');
conferir(R.ordemDe({ ordem: 20 }) === 20 && R.ordemDe({}) === 10000 && R.ordemDe({ ordem: 'x' }) === 10000, 'a ordem (sem número, no fim)');

// 3. O que cada regra apanha: cópias do conteúdo de hoje com UMA coisa mudada. Os produtos mudados são dois de ensaio,
//    juntos à cópia (o da Joyce pode deixar de ter cores, aromas ou texto: os testes não dependem disso).
const noSite = Object.entries(produtos).filter(([, p]) => R.noSite(p));
const C0 = catalogo.categorias[0].id;
const O0 = catalogo.ocasioes[0].id;
const A0 = catalogo.aromas[0].id;
const K0 = catalogo.cores[0].id;
const E0 = loja.entregas[0].id;
const FOTO = Object.keys(fotos).find((n) => ficheiros.fotos.includes(n));
const P = 'produto-de-ensaio';
const VELA = 'vela-de-aroma-de-ensaio';
const ENSAIO = {
  [P]: { nome: 'Produto de ensaio', categoria: C0, ocasioes: [O0], preco: 12.5, frase: 'Uma frase.', aromas: true, cores: catalogo.cores.slice(0, 2).map((k) => k.id),
    texto: { rotulo: 'O nome', max: 20, obrigatorio: true, exemplo: 'Maria' }, personalizado: true, fotos: [FOTO], ordem: 1, publicado: true },
  [VELA]: { nome: 'Vela de ensaio', categoria: C0, ocasioes: [], preco: 15.99, frase: 'Uma frase.', aromas: false, aroma: A0, fotos: [FOTO], ordem: 2, publicado: true },
};
const com = (mudar, comFicheiros = false) => { const c = structuredClone({ ...conteudo, produtos: { ...produtos, ...ENSAIO } }); mudar(c); return R.problemas(comFicheiros ? { ...c, ficheiros } : c); };
const tem = (lista, classe, chave) => lista.some((p) => p.classe === classe && p.chave === chave);
const chavesQueContam = (lista) => lista.filter((p) => p.classe !== 'avisa').map((p) => p.chave).sort().join();
const semMudar = chavesQueContam(com(() => {}));
conferir(Boolean(FOTO) && !com(() => {}).some((p) => p.chave.startsWith(`produto:${P}`) || p.chave.startsWith(`produto:${VELA}`)), 'os dois produtos de ensaio passam as regras');
conferir(tem(com((c) => { c.loja.whatsapp = '+351 961'; }), 'bloqueia', 'loja:whatsapp'), 'WhatsApp que não é número: bloqueia');
conferir(tem(com((c) => { c.loja.instagram = 'chama e calma'; }), 'bloqueia', 'loja:instagram'), 'Instagram com espaços: bloqueia');
conferir(tem(com((c) => { c.loja.email = 'nao é email'; }), 'bloqueia', 'loja:email'), 'email que não é email: bloqueia');
conferir(tem(com((c) => { c.loja.frase = ' '; }), 'bloqueia', 'loja:frase') && tem(com((c) => { c.loja.descricao = ''; }), 'bloqueia', 'loja:descricao'), 'sem a frase ou a descrição da loja: bloqueia');
conferir(tem(com((c) => { c.loja.pagamentos = []; }), 'bloqueia', 'loja:pagamentos'), 'sem formas de pagamento: bloqueia');
conferir(tem(com((c) => { c.loja.entregas = []; }), 'bloqueia', 'loja:entregas'), 'sem formas de entrega: bloqueia');
conferir(tem(com((c) => { c.loja.entregas[0].preco = null; }), 'bloqueia', `loja:entregas:${E0}:preco`), 'uma entrega sem portes: bloqueia');
conferir(tem(com((c) => { c.loja.prazos.unidades = 0; }), 'bloqueia', 'loja:prazos'), 'prazos sem as unidades: bloqueia');
conferir(tem(com((c) => { c.loja.quantidade.reverse(); }), 'bloqueia', 'loja:quantidade') && tem(com((c) => { c.loja.quantidade = []; }), 'bloqueia', 'loja:quantidade'),
  'descontos de quantidade fora de ordem, ou nenhum: bloqueia');
conferir(tem(com((c) => { c.loja.desconto.codigo = 'primeira5'; }), 'bloqueia', 'loja:desconto') && tem(com((c) => { delete c.loja.desconto; }), 'bloqueia', 'loja:desconto'),
  'código de desconto em minúsculas, ou sem código: bloqueia (a faixa do topo mostra-o sempre)');
conferir(tem(com((c) => { c.loja.natal.fim = '2026-01-01'; }), 'bloqueia', 'loja:natal') && tem(com((c) => { delete c.loja.natal; }), 'bloqueia', 'loja:natal'),
  'o Natal a acabar antes de começar, ou sem Natal: bloqueia');
conferir(tem(com((c) => { c.loja.empresa.email = 'nao é email'; }), 'bloqueia', 'loja:empresa:email'), 'o email dos dados legais que não é email: bloqueia');
conferir(emailDe({ email: 'loja@exemplo.pt', empresa: { email: 'legal@exemplo.pt' } }) === 'legal@exemplo.pt'
  && emailDe({ email: 'loja@exemplo.pt', empresa: { email: ' ' } }) === 'loja@exemplo.pt' && emailDe({ email: 'loja@exemplo.pt', empresa: { email: null } }) === 'loja@exemplo.pt',
  'o site mostra o email dos dados legais (o que o painel muda); sem ele, o da loja');
conferir(chavesQueContam(com((c) => { c.loja.empresa.morada = null; c.loja.empresa.nif = null; })) === semMudar, 'sem morada e sem NIF, a pré-visualização segue (só a produção os pede)');
// A morada nos Termos e na Privacidade (o Renato, 9 dez 2026): a morada completa só se pede à Joyce depois de o site
// estar pago; até lá, a pré-visualização mostra a localidade, sem marcar a falta. O site final continua a marcá-la, e
// o «Conferir o que sai» com --final pára: o site não sai do noindex sem a morada.
const morada = (...a) => util.moradaHtml?.(...a);
const LOCAL = 'Agualva-Cacém, Sintra';
conferir(morada({ morada: null }, { previa: true, local: LOCAL }) === 'Agualva-Cacém, Sintra',
  'sem morada, a pré-visualização mostra a localidade, sem «[por confirmar]»');
conferir(/por-confirmar/.test(morada({ morada: null }, { previa: false, local: LOCAL }) ?? ''),
  'sem morada, o site final marca a falta (e o --final pára)');
conferir(morada({ morada: ' Rua A, 1, 2735-000 Cacém ' }, { previa: true, local: LOCAL }) === 'Rua A, 1, 2735-000 Cacém'
  && morada({ morada: 'Rua A, 1' }, { previa: false, local: LOCAL }) === 'Rua A, 1',
  'com a morada, mostra-a, na pré-visualização e no site final');
conferir(/por-confirmar/.test(morada({ morada: '' }, { previa: true, local: ' ' }) ?? ''),
  'sem morada nem localidade, a pré-visualização marca a falta');
conferir(tem(com((c) => { c.catalogo.categorias[0].foto = 'nao-existe'; }), 'bloqueia', `categoria:${C0}:foto`), 'categoria com uma fotografia que não existe: bloqueia');
conferir(['nome', 'curto', 'frase'].every((k) => tem(com((c) => { c.catalogo.categorias[0][k] = ''; }), 'bloqueia', `categoria:${C0}:${k}`)), 'categoria sem nome, nome curto ou frase: bloqueia');
conferir(tem(com((c) => { c.catalogo.ocasioes[0].nome = ''; }), 'bloqueia', `ocasiao:${O0}:nome`), 'ocasião sem nome: bloqueia');
conferir(tem(com((c) => { c.catalogo.aromas[0].cor = 'red;background:url(x)'; }), 'bloqueia', `aroma:${A0}:cor`), 'cor de aroma que não é #RRGGBB: bloqueia');
conferir(!com((c) => { c.catalogo.aromas[0].cor = '#ead6ad #b47544'; }).some((p) => p.chave === `aroma:${A0}:cor`), 'um aroma de duas cores («#RRGGBB #RRGGBB»): aceite');
conferir(tem(com((c) => { c.catalogo.aromas[0].descricao = ''; }), 'bloqueia', `aroma:${A0}:descricao`), 'aroma sem descrição: bloqueia');
conferir(tem(com((c) => { c.catalogo.aromas.push({ ...c.catalogo.aromas[0] }); }), 'bloqueia', `aroma:${A0}:repetido`), 'aroma repetido: bloqueia');
conferir(tem(com((c) => { c.catalogo.aromas.push({ id: 'Novo Aroma', nome: 'x' }); }), 'bloqueia', 'aroma:id'), 'aroma sem identificador: bloqueia');
conferir(tem(com((c) => { c.catalogo.cores[0].hex = 'branco'; }), 'bloqueia', `cor:${K0}:hex`), 'cor sem o tom #RRGGBB: bloqueia');
conferir(tem(com((c) => { c.catalogo.cores.push({ ...c.catalogo.cores[0] }); }), 'bloqueia', `cor:${K0}:repetida`), 'cor repetida: bloqueia');
conferir(tem(com((c) => { c.produtos[P].preco = 0; }), 'neutraliza', `produto:${P}:preco`), 'preço 0: esconde o produto');
conferir(tem(com((c) => { c.produtos[P].frase = ''; }), 'neutraliza', `produto:${P}:frase`), 'sem frase: esconde o produto');
conferir(tem(com((c) => { c.produtos[P].fotos = []; }), 'neutraliza', `produto:${P}:fotos`), 'sem fotografias: esconde o produto');
conferir(tem(com((c) => { c.produtos[P].categoria = 'velas'; }), 'neutraliza', `produto:${P}:categoria`), 'numa categoria que não existe: esconde o produto');
conferir(com((c) => { delete c.produtos[P].categoria; }).some((p) => p.chave === `produto:${P}:categoria` && p.classe === 'neutraliza' && !/undefined/.test(p.mensagem)),
  'sem categoria: esconde o produto, e a mensagem não diz «undefined»');
conferir(tem(com((c) => { c.produtos[P].ocasioes = ['primavera']; }), 'avisa', `produto:${P}:ocasiao`), 'numa ocasião que não existe: só avisa');
conferir(tem(com((c) => { delete c.produtos[P].aromas; }), 'neutraliza', `produto:${P}:aromas`), 'sem dizer se o cliente escolhe o aroma: esconde o produto');
conferir(tem(com((c) => { c.produtos[VELA].aroma = 'nao-existe'; }), 'neutraliza', `produto:${VELA}:aroma`), 'vela de aroma com um aroma que não existe: esconde o produto');
conferir(tem(com((c) => { c.produtos[P].cores = ['nao-existe']; }), 'neutraliza', `produto:${P}:cor`), 'uma cor que não existe: esconde o produto');
conferir(tem(com((c) => { for (const k of c.catalogo.cores) if (c.produtos[P].cores.includes(k.id)) k.disponivel = false; }), 'neutraliza', `produto:${P}:cores`),
  'nenhuma das cores do produto disponível: esconde o produto');
conferir(tem(com((c) => { for (const a of c.catalogo.aromas) a.disponivel = false; }), 'neutraliza', `produto:${P}:aromas`), 'nenhum aroma disponível para escolher: esconde o produto');
conferir(chavesQueContam(com((c) => { c.catalogo.aromas[0].disponivel = false; c.catalogo.cores[0].disponivel = false; }).filter((p) => !p.chave.startsWith('produto:'))) === chavesQueContam(com(() => {}).filter((p) => !p.chave.startsWith('produto:')))
  && !tem(com((c) => { c.catalogo.cores[0].disponivel = false; }), 'neutraliza', `produto:${P}:cores`), 'um aroma ou uma cor fora de venda não pára nada (o produto fica com as outras cores)');
conferir(tem(com((c) => { c.produtos[P].texto.max = R.LIMITES.texto + 1; }), 'neutraliza', `produto:${P}:texto`)
  && tem(com((c) => { c.produtos[P].texto.rotulo = ''; }), 'neutraliza', `produto:${P}:texto`), 'o texto do cliente sem rótulo, ou com mais de 120 letras: esconde o produto');
conferir(tem(com((c) => { c.produtos[P].unidade = ''; }), 'neutraliza', `produto:${P}:unidade`), 'a unidade do preço vazia: esconde o produto');
conferir(tem(com((c) => { c.produtos[P].ordem = 'primeiro'; }), 'avisa', `produto:${P}:ordem`), 'a ordem que não é número: só avisa');
{
  const c = structuredClone({ ...conteudo, produtos: { ...produtos, ...ENSAIO } });
  c.produtos[P].publicado = false; c.produtos[P].preco = 0; c.produtos[P].fotos = [];
  conferir(!paramOSite(R.problemas(c), c.produtos).length, 'um produto fora do site, mesmo por acabar (sem preço, sem fotografias), não pára a publicação');
}

// 4. Os ficheiros (o que há em media/fotos/): uma fotografia sem ficheiro esconde o produto; uma sem descrição bloqueia
const semFicheiro = R.problemas({ ...conteudo, produtos: { ...produtos, ...ENSAIO }, ficheiros: { fotos: ficheiros.fotos.filter((f) => f !== FOTO) } });
conferir(semFicheiro.some((p) => p.classe === 'neutraliza' && p.chave === `produto:${P}:foto`), 'uma fotografia sem ficheiro esconde o produto');
conferir(R.problemas({ ...conteudo, ficheiros: { fotos: [...ficheiros.fotos, 'sem-descricao'] } }).some((p) => p.chave === 'foto:sem-descricao:alt' && p.classe === 'bloqueia'),
  'uma fotografia sem descrição bloqueia (como o imagens.py)');
for (const [slug, p] of noSite) for (const f of p.fotos || []) conferir(Boolean(fotos[f]?.alt), `${slug}: a fotografia ${f} tem descrição`);

// 5. O ecrã do painel de cada problema, e o que a lei pede em produção
conferir(Object.values(R.ECRAS).every(Boolean) && R.ecraDe('produto:x:preco') === 'Produtos' && R.ecraDe('foto:x:alt') === 'Produtos' && R.ecraDe('aroma:x:cor') === 'Aromas'
  && R.ecraDe('cor:x:hex') === 'Cores' && R.ecraDe('categoria:x:foto') === 'Categorias e ocasiões' && R.ecraDe('ocasiao:x:nome') === 'Categorias e ocasiões'
  && R.ecraDe('loja:whatsapp') === 'Dados da loja' && R.ecraDe('nada') === '', 'o ecrã de cada problema');
conferir(com((c) => { c.loja.whatsapp = 'x'; c.produtos[P].preco = 0; c.catalogo.aromas[0].cor = 'x'; c.catalogo.cores[0].hex = 'x'; }, true).every((p) => p.ecra), 'cada problema diz o ecrã');
{
  // Com dados de faz-de-conta, nunca os de hoje: a morada não se pede antes do tempo.
  const pronta = { ...loja, empresa: { nome: 'A', nif: '1', morada: 'M', email: 'e@x.pt' } };
  const semNif = { ...pronta, empresa: { ...pronta.empresa, nif: null } };
  const chaves = (l) => R.problemasDeProducao(l).map((p) => p.chave).sort().join();
  conferir(chaves(pronta) === '' && chaves(semNif) === 'loja:legal' && R.problemasDeProducao(semNif).every((p) => p.classe === 'bloqueia' && p.ecra === 'Dados da loja'),
    'em produção: os dados legais param a publicação');
}

// 6. Nada de alegações que se têm de provar nos textos do conteúdo (dizem o ecrã onde se corrigem)
const ALEGACOES = /n[ãa]o t[óo]xic\w*|meio ambiente|amig\w+ do ambiente|ecol[óo]gic\w*|sustent[áa]ve\w*|biodegrad\w*|eco-?friendly/i;
const alegacoes = [];
const procurar = (onde, obj) => { const m = ALEGACOES.exec(JSON.stringify(obj)); if (m) alegacoes.push(`${onde} diz «${m[0]}», que é uma alegação que se tem de provar: tira-a do texto.`); };
procurar('Dados da loja:', { frase: loja.frase, descricao: loja.descricao, pagamentos: loja.pagamentos, entregas: loja.entregas, natal: loja.natal, desconto: loja.desconto, quantidade: loja.quantidade });
for (const c of catalogo.categorias) procurar(`Categorias e ocasiões: a categoria «${c.nome}»`, c);
for (const a of catalogo.aromas) procurar(`Aromas: o aroma «${a.nome}»`, a);
for (const [, p] of noSite) procurar(`Produtos: «${p.nome}»`, { nome: p.nome, frase: p.frase, tamanho: p.tamanho, texto: p.texto });
for (const a of alegacoes) conferir(false, a);
conferir(true, 'as alegações procuradas no conteúdo');

// 7. As datas do sitemap (src/datas.mjs): a do último commit que mexeu no que a página mostra
{
  const C = [
    { data: '2026-12-07T10:00:00+00:00', ficheiros: ['content/produtos/vela.json'] },
    { data: '2026-12-06T09:00:00+00:00', ficheiros: ['media/fotos/vela-1.jpg', 'content/catalogo.json'] },
    { data: '2026-12-05T08:00:00+00:00', ficheiros: ['src/layout.mjs'] },
  ];
  conferir(dataDe(C, ['content/catalogo.json']) === '2026-12-06T09:00:00+00:00', 'sitemap: a data do último commit que mexeu no ficheiro');
  conferir(dataDe(C, ['src/', 'content/produtos/travessa.json']) === '2026-12-05T08:00:00+00:00', 'sitemap: uma pasta («/» no fim) conta o que está dentro');
  conferir(dataDe(C, ['src', 'content/produtos/travessa.json']) === '', 'sitemap: sem a barra, é um ficheiro; nenhum commit mexeu: sem data');
  conferir(dataDe(C, ['content/produtos/', 'media/fotos/vela-1.jpg']) === '2026-12-07T10:00:00+00:00', 'sitemap: ganha a mais recente');
  conferir(dataDe([{ data: '2026-12-07T10:00:00+01:00', ficheiros: ['a'] }, { data: '2026-12-07T09:30:00+00:00', ficheiros: ['a'] }], ['a']) === '2026-12-07T09:30:00+00:00',
    'sitemap: compara as horas com o fuso, seja qual for a ordem dos commits');
  // uma pasta dentro do repositório (e a cópia do ensaio do painel, que não é um repositório): sem datas
  conferir(historia(RAIZ + 'src/').commits === null, 'sitemap: uma pasta que não é a raiz de um repositório não dá datas');
  const h = historia(RAIZ);
  conferir(h.commits === null || (h.commits.length > 0 && h.commits.every((c) => !Number.isNaN(Date.parse(c.data)) && /T\d{2}:\d{2}:\d{2}/.test(c.data))),
    `sitemap: os commits do repositório, cada um com a data e a hora (${h.porque})`);

  // o que cada página mostra, pelo HTML dela
  const tabelas = { fotos: { 'vela-1': { resumo: 'ab12', ficheiro: 'media/fotos/vela-1.JPG' }, 'vela-10': { resumo: 'cd34', ficheiro: 'media/fotos/vela-10.jpg' } }, videos: ['capa'], produtos: ['vela', 'vela-grande'] };
  const fontes = (html) => fontesDoHtml(html, tabelas).join(' ');
  conferir(fontes('<img src="/assets/img/vela-1-ab12-640.webp">') === 'content/fotos.json media/fotos/vela-1.JPG scripts/imagens.py', 'sitemap: a fotografia que a página mostra (o ficheiro como está na pasta)');
  conferir(fontes('<img src="/assets/img/vela-10-cd34-640.webp"><a href="/produto/vela-grande/">') === 'content/fotos.json content/produtos/vela-grande.json media/fotos/vela-10.jpg scripts/imagens.py',
    'sitemap: um nome que começa como outro não conta o outro (vela-10 não é vela-1; vela-grande não é vela)');
  conferir(fontes('<video poster="/assets/video/capa-poster.webp"><source src="/assets/video/capa.mp4?v=1"></video>').split(' ').includes('media/videos/capa.mp4'), 'sitemap: o vídeo que a página mostra');
  conferir(fontes('<body data-pagina="loja">').includes('content/produtos/') && !fontes('<body data-pagina="produto"><a href="/produto/vela/">').split(' ').includes('content/produtos/'),
    'sitemap: as listas contam a pasta dos produtos toda; a ficha, só os produtos que mostra');
  conferir(fontes('<body data-pagina="ajuda"><p>Texto</p>') === '', 'sitemap: uma página só com texto fica só com o que é comum');
}

// a letra pequena da ficha (27 dez 2026), em velas inventadas: os 14 dias ou não, e o aviso que cada vela pede
{
  const { avisoDaVela, letraPequena } = await import('../src/conteudo.mjs');
  const vela = (mais = {}) => ({ nome: 'Vela', frase: 'Uma vela.', ...mais });
  conferir(/Tem 14 dias para desistir da compra\./.test(letraPequena(vela())) && /não tem os 14 dias para desistir/.test(letraPequena(vela({ personalizado: true }))), 'a ficha: os 14 dias para desistir, menos com o nome');
  conferir(/não se come/.test(avisoDaVela(vela({ nome: 'Vela donut' }))) && /não se come/.test(avisoDaVela(vela({ frase: 'Uma tablete de chocolate.' }))) && !/não se come/.test(avisoDaVela(vela())), 'a ficha: o que parece comida diz que não se come');
  conferir(/Não é um brinquedo\./.test(avisoDaVela(vela({ ocasioes: ['criancas'] }))) && !/brinquedo/.test(avisoDaVela(vela())), 'a ficha: a vela para crianças diz que não é um brinquedo');
  conferir([vela(), vela({ frase: 'Com laço.' })].every((p) => /Não deixar a vela acesa sem ninguém a ver/.test(avisoDaVela(p))), 'a ficha: todas dizem para não deixar a vela acesa sozinha');
}

console.log(`${ok} testes certos${falhas.length ? `, ${falhas.length} falhas:\n - ` + falhas.join('\n - ') : ''}`);
// As anotações (no GitHub Actions): os problemas do conteúdo com a frase das regras (o ecrã antes de «: »), como as do
// gerador, e as alegações (com o ecrã); o resto, com «(Não se corrige no painel.)».
if (falhas.length && process.env.GITHUB_ACTIONS === 'true') {
  const dados = (t) => String(t).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const propriedade = (t) => dados(t).replace(/:/g, '%3A').replace(/,/g, '%2C');
  const anotar = (t) => { const m = /^([^:]{3,80}?): (.+)$/s.exec(String(t)); console.log(m ? `::error title=${propriedade(m[1])}::${dados(m[2])}` : `::error::${dados(t)}`); };
  const doConteudoSo = [...new Map(doConteudo.map((p) => [p.chave, p])).values()];
  const daJoyce = [...doConteudoSo.map((p) => p.mensagem), ...alegacoes];
  for (const m of daJoyce.slice(0, 10)) anotar(m);
  const outras = falhas.filter((f) => !/^problemas (no conteúdo|com os ficheiros): /.test(f) && !alegacoes.includes(f));
  for (const f of outras.slice(0, Math.max(0, 10 - daJoyce.length))) anotar(`${f} (Não se corrige no painel.)`);
}
process.exit(falhas.length ? 1 : 0);
