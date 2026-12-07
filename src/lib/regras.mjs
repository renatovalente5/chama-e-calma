/* AS REGRAS DOS DADOS DA CHAMA & CALMA, NUM SÓ SÍTIO.
 *
 * Quem as lê: o gerador do site (src/util.mjs, src/build.mjs), o scripts/testar.mjs e o PAINEL (o projeto
 * chama-e-calma-painel: uma cópia byte a byte, no browser e no Worker). Por isso é um ES module puro: nenhum import,
 * nada de node:*, fs, process ou require.
 *
 * Um produto (content/produtos/<slug>.json; o slug é o fim do endereço, /produto/<slug>/, e não muda — está nos
 * cestos e nas partilhas). As chaves, por esta ordem:
 *   nome, categoria, ocasioes [id…], preco (euros), unidade? («unid.»: o preço é por unidade — os brindes),
 *   frase, tamanho? («180 ml»), aromas (true: o cliente escolhe o aroma, entre os disponíveis; false: não escolhe),
 *   aroma? (id: o aroma é fixo — as velas de aroma), observacoes? (false: a ficha não tem o campo das observações),
 *   cores? [id…] (o cliente escolhe uma destas cores), texto? { rotulo, max, obrigatorio, exemplo, ajuda? } (o
 *   cliente escreve o nome ou a frase), personalizado? (true: feito com o nome dele — o aviso de que não se troca),
 *   fotos [nome…] (a primeira é a capa), destaque?, ordem (número: a ordem na loja), publicado (false: fora do site,
 *   sem se apagar)
 *
 * O catálogo (content/catalogo.json), com ids que nunca mudam (estão nos endereços, nos produtos e nos cestos):
 *   categorias [{ id, nome, curto, frase, foto }]
 *   ocasioes   [{ id, nome }]                     (o filtro das páginas da loja: #casamento)
 *   aromas     [{ id, nome, descricao, cor, disponivel?: false }]
 *              (cor: «#RRGGBB», ou duas, «#RRGGBB #RRGGBB», nos aromas de dois; «disponivel: false»: o aroma sai das
 *              escolhas e da página dos aromas sem se apagar — um aroma que acabou e pode voltar)
 *   cores      [{ id, nome, hex (#RRGGBB), disponivel?: false }]   (as cores que o cliente escolhe na ficha)
 *
 * A loja (content/loja.json): nome, lema, frase, descricao, dona, desde, email, whatsapp (só algarismos, com o
 * indicativo), telefone, instagram, facebook, tiktok, local, concelho, empresa { nome, nif, morada, email },
 * pagamentos [textos: «MB WAY», «Multibanco», «cartão» — as que a Stripe recebe (FORMAS_DE_PAGAMENTO, idPagamento)],
 * entregas [{ id, nome, preco (euros), frase, morada (true: pede a morada) }],
 * prazos { unidades, ate, mais }, quantidade [{ min, percentagem, texto }] (o desconto de quantidade, pelo menos um
 * escalão: conta a encomenda toda e vale o maior escalão atingido), natal { inicio, fim (AAAA-MM-DD), texto } (a
 * faixa do topo mostra-o até ao fim), desconto { codigo, percentagem, frase } (o código da primeira encomenda, que a
 * faixa do topo mostra sempre; não se soma ao de quantidade). O site precisa dos três: nenhum é opcional.
 *
 * As fotografias: media/fotos/<nome>.jpg (a biblioteca, plana), cada uma com a descrição em content/fotos.json
 * ({ alt }: o texto alternativo da fotografia na ficha do produto). O scripts/imagens.py faz as versões web.
 *
 * O PAINEL usa estas regras tal e quais: os mesmos problemas, e o ecrã do painel onde cada um se corrige (ecraDe).
 */

export const FICHEIROS = Object.freeze({ loja: 'content/loja.json', catalogo: 'content/catalogo.json', fotos: 'content/fotos.json' });
export const PASTAS = Object.freeze({ produtos: 'content/produtos', fotos: 'media/fotos' });
export const LIMITES = Object.freeze({ texto: 120, percentagem: [1, 90] });
/* Uma cor vai para um atributo style: só #RRGGBB. */
export const COR = /^#[0-9A-Fa-f]{6}$/;
/* A cor de um aroma: uma, ou duas separadas por um espaço (os aromas de dois). */
export const COR_DO_AROMA = /^#[0-9A-Fa-f]{6}(?: #[0-9A-Fa-f]{6})?$/;
/* Os ids do catálogo vão para endereços e atributos: minúsculas, algarismos e hífens. */
export const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/* O código de desconto: maiúsculas e algarismos. */
export const CODIGO = /^[A-Z0-9]{3,20}$/;
export const DATA = /^\d{4}-\d{2}-\d{2}$/;
export const ORDEM_DAS_CHAVES = Object.freeze(['nome', 'categoria', 'ocasioes', 'preco', 'unidade', 'frase', 'tamanho', 'aromas', 'aroma',
  'observacoes', 'cores', 'texto', 'personalizado', 'fotos', 'destaque', 'ordem', 'publicado']);

export const centimos = (v) => Math.round(Number(v) * 100);
const eObjecto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const texto = (v) => typeof v === 'string' && v.trim().length > 0;
const numero = (v) => typeof v === 'number' && Number.isFinite(v);

export const noSite = (p) => eObjecto(p) && p.publicado !== false;
export const compravel = (p) => noSite(p) && numero(p.preco) && p.preco > 0;
/** Um aroma ou uma cor que está à venda (sem «disponivel: false»). */
export const disponivel = (x) => eObjecto(x) && x.disponivel !== false;
/** A ordem de um produto na loja (sem número, vai para o fim). */
export const ordemDe = (p) => (numero(p?.ordem) ? p.ordem : 10000);

/** As cores que o cliente pode escolher num produto (as do produto que estão disponíveis, pela ordem do produto). */
export function coresDe(p, catalogo) {
  const todas = new Map((catalogo?.cores || []).filter(eObjecto).map((c) => [c.id, c]));
  return (Array.isArray(p?.cores) ? p.cores : []).map((id) => todas.get(id)).filter(disponivel);
}
/** Os aromas que o cliente pode escolher num produto: todos os disponíveis, se o produto tem «aromas: true». */
export const aromasDe = (p, catalogo) => (p?.aromas === true ? (catalogo?.aromas || []).filter(disponivel) : []);

/** O preço de um produto, em cêntimos (null sem preço). */
export const precoDe = (p) => (numero(p?.preco) && p.preco > 0 ? centimos(p.preco) : null);
/** A percentagem do desconto de quantidade para tantas unidades (0 abaixo do primeiro escalão). */
export function descontoDeQuantidade(loja, unidades) {
  const esc = (Array.isArray(loja?.quantidade) ? loja.quantidade : []).filter((x) => numero(x?.min) && unidades >= x.min);
  return esc.length ? Math.max(...esc.map((x) => (numero(x.percentagem) ? x.percentagem : 0))) : 0;
}
/** Os portes de uma forma de entrega (cêntimos). null = não existe. */
export function portesDe(loja, entregaId) {
  const e = (loja?.entregas || []).find((x) => x?.id === entregaId);
  return e && numero(e.preco) ? centimos(e.preco) : null;
}
/** As formas de pagamento que a Stripe recebe (o Worker das encomendas não aceita outras), por esta ordem: [id, texto]. */
export const FORMAS_DE_PAGAMENTO = Object.freeze([['mbway', 'MB WAY'], ['multibanco', 'Multibanco'], ['cartao', 'cartão']]);
/** O id de uma forma de pagamento do loja.json («MB WAY» → mbway, «Multibanco» → multibanco, «cartão» → cartao); null
 *  para uma que a Stripe não faz. */
export function idPagamento(t) {
  const s = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  return s === 'mbway' ? 'mbway' : s === 'multibanco' ? 'multibanco' : s.startsWith('cartao') ? 'cartao' : null;
}

/* O ecrã do painel onde se corrige cada problema (pelo princípio da chave). */
export const ECRAS = Object.freeze({
  loja: 'Dados da loja', catalogo: 'Categorias e ocasiões', categoria: 'Categorias e ocasiões', ocasiao: 'Categorias e ocasiões',
  aroma: 'Aromas', cor: 'Cores', produto: 'Produtos', foto: 'Produtos',
});
export const ecraDe = (chave) => ECRAS[String(chave ?? '').split(':')[0]] ?? '';

/* O QUE A LEI PEDE EM PRODUÇÃO: a identificação de quem vende. O painel usa-o quando o site constrói em produção
   (SITE_PRODUCAO), para não gravar o que pararia a publicação. */
export function problemasDeProducao(loja) {
  const out = [];
  const falta = ['nome', 'nif', 'morada', 'email'].filter((k) => !texto(loja?.empresa?.[k]));
  if (falta.length) out.push({ classe: 'bloqueia', chave: 'loja:legal', mensagem: 'Dados da loja: faltam os dados legais (' + falta.join(', ') + ').', ecra: ecraDe('loja') });
  return out;
}

/* ── Problemas do conteúdo (o gerador pára com os que bloqueiam e esconde os produtos que não se podem mostrar;
 *    o painel avisa e o Worker recusa só os problemas NOVOS que bloqueiam) ──
 * `ficheiros` (opcional; o gerador e o painel dão-no) é o que há em media/fotos/: { fotos: [nomes, sem .jpg] }. Com
 * ele confere-se também que cada fotografia usada existe e que cada uma tem descrição. */
export function problemas({ loja, catalogo, produtos, fotos, ficheiros = null }) {
  const lista = [];
  const add = (classe, chave, mensagem) => lista.push({ classe, chave, mensagem, ecra: ecraDe(chave) });
  const naPasta = eObjecto(ficheiros) && Array.isArray(ficheiros.fotos) ? new Set(ficheiros.fotos) : null;
  const temFoto = (f) => typeof f === 'string' && Boolean(fotos?.[f]) && (!naPasta || naPasta.has(f));
  const percentagem = (v) => numero(v) && v >= LIMITES.percentagem[0] && v <= LIMITES.percentagem[1];

  // A loja
  if (!eObjecto(loja) || !texto(loja.nome)) add('bloqueia', 'loja', 'Falta o nome da loja.');
  if (eObjecto(loja)) {
    if (!texto(loja.frase)) add('bloqueia', 'loja:frase', 'Dados da loja: falta a frase da loja.');
    if (!texto(loja.descricao)) add('bloqueia', 'loja:descricao', 'Dados da loja: falta a descrição da loja.');
    if (!/^[1-9][0-9]{8,14}$/.test(String(loja.whatsapp ?? ''))) add('bloqueia', 'loja:whatsapp', 'Dados da loja: o WhatsApp tem de ser um número de telemóvel.');
    if (!/^[A-Za-z0-9._]{1,30}$/.test(String(loja.instagram ?? ''))) add('bloqueia', 'loja:instagram', 'Dados da loja: o Instagram tem de ser o nome da conta, sem espaços.');
    if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(String(loja.email ?? ''))) add('bloqueia', 'loja:email', 'Dados da loja: o email não parece um email.');
    if (!Array.isArray(loja.pagamentos) || !loja.pagamentos.length || !loja.pagamentos.every(texto)) add('bloqueia', 'loja:pagamentos', 'Dados da loja: faltam as formas de pagamento.');
    else if (!loja.pagamentos.every(idPagamento)) add('bloqueia', 'loja:pagamentos', 'Dados da loja: as formas de pagamento só podem ser MB WAY, Multibanco e cartão.');
    const ents = Array.isArray(loja.entregas) ? loja.entregas : [];
    if (!ents.length) add('bloqueia', 'loja:entregas', 'Dados da loja: faltam as formas de entrega.');
    for (const e of ents) {
      if (!eObjecto(e) || !ID.test(String(e.id ?? ''))) { add('bloqueia', 'loja:entregas', 'Dados da loja: uma forma de entrega não tem identificador.'); continue; }
      if (!texto(e.nome)) add('bloqueia', `loja:entregas:${e.id}:nome`, `Dados da loja: uma forma de entrega (${e.id}) não tem nome.`);
      if (!(numero(e.preco) && e.preco >= 0 && e.preco <= 1000)) add('bloqueia', `loja:entregas:${e.id}:preco`, `Dados da loja: faltam os portes de «${e.nome || e.id}».`);
    }
    const pz = eObjecto(loja.prazos) ? loja.prazos : {};
    if (!(Number.isInteger(pz.unidades) && pz.unidades > 0) || !texto(pz.ate) || !texto(pz.mais)) add('bloqueia', 'loja:prazos', 'Dados da loja: faltam os prazos (as unidades, o prazo curto e o prazo das encomendas maiores).');
    let antes = 0;
    const escaloes = Array.isArray(loja.quantidade) ? loja.quantidade : [];
    if (!escaloes.length) add('bloqueia', 'loja:quantidade', 'Dados da loja: falta pelo menos um desconto de quantidade.');
    for (const q of escaloes) {
      if (!(Number.isInteger(q?.min) && q.min > antes) || !percentagem(q?.percentagem) || !texto(q?.texto)) { add('bloqueia', 'loja:quantidade', 'Dados da loja: os descontos de quantidade têm de ir por ordem, cada um com as unidades, a percentagem e o texto.'); break; }
      antes = q.min;
    }
    const d = loja.desconto;
    if (!eObjecto(d) || !CODIGO.test(String(d.codigo ?? '')) || !percentagem(d.percentagem) || !texto(d.frase)) add('bloqueia', 'loja:desconto', 'Dados da loja: o código de desconto tem de ter o código (letras maiúsculas e algarismos), a percentagem e a frase.');
    const n = loja.natal;
    if (!eObjecto(n) || !DATA.test(String(n.inicio ?? '')) || !DATA.test(String(n.fim ?? '')) || n.fim < n.inicio || !texto(n.texto)) add('bloqueia', 'loja:natal', 'Dados da loja: o Natal tem de ter o início, o fim (o fim depois do início) e o texto.');
    const email = loja.empresa?.email;
    if (email != null && email !== '' && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(String(email))) add('bloqueia', 'loja:empresa:email', 'Dados da loja: o email dos dados legais não parece um email.');
  }

  // As fotografias (com o que há na pasta): cada uma tem descrição (o scripts/imagens.py pára sem ela)
  if (naPasta) for (const n of naPasta) if (!texto(fotos?.[n]?.alt)) add('bloqueia', `foto:${n}:alt`, `A fotografia «${n}» não tem descrição.`);

  // O catálogo
  if (!eObjecto(catalogo) || !Array.isArray(catalogo.categorias) || !catalogo.categorias.length) add('bloqueia', 'catalogo', 'O catálogo não tem categorias.');
  for (const c of catalogo?.categorias || []) {
    if (!eObjecto(c) || !ID.test(String(c.id ?? ''))) { add('bloqueia', 'catalogo', 'Uma categoria não tem identificador.'); continue; }
    if (!texto(c.nome)) add('bloqueia', `categoria:${c.id}:nome`, `Uma categoria (${c.id}) não tem nome.`);
    if (!texto(c.curto)) add('bloqueia', `categoria:${c.id}:curto`, `A categoria «${c.nome || c.id}» não tem o nome curto.`);
    if (!texto(c.frase)) add('bloqueia', `categoria:${c.id}:frase`, `A categoria «${c.nome || c.id}» não tem frase.`);
    if (!temFoto(c.foto)) add('bloqueia', `categoria:${c.id}:foto`, `A categoria «${c.nome || c.id}» não tem fotografia.`);
  }
  for (const o of catalogo?.ocasioes || []) {
    if (!eObjecto(o) || !ID.test(String(o.id ?? ''))) { add('bloqueia', 'catalogo', 'Uma ocasião não tem identificador.'); continue; }
    if (!texto(o.nome)) add('bloqueia', `ocasiao:${o.id}:nome`, `Uma ocasião (${o.id}) não tem nome.`);
  }
  const vistos = new Set();
  for (const a of catalogo?.aromas || []) {
    if (!eObjecto(a) || !ID.test(String(a.id ?? ''))) { add('bloqueia', 'aroma:id', 'Um aroma não tem identificador.'); continue; }
    if (vistos.has(a.id)) add('bloqueia', `aroma:${a.id}:repetido`, `O aroma «${a.id}» aparece duas vezes.`);
    vistos.add(a.id);
    const nome = texto(a.nome) ? a.nome : a.id;
    if (!texto(a.nome)) add('bloqueia', `aroma:${a.id}:nome`, `Um aroma (${a.id}) não tem nome.`);
    if (!texto(a.descricao)) add('bloqueia', `aroma:${a.id}:descricao`, `O aroma «${nome}» não tem descrição.`);
    if (!COR_DO_AROMA.test(String(a.cor ?? ''))) add('bloqueia', `aroma:${a.id}:cor`, `O aroma «${nome}» não tem cor.`);
  }
  vistos.clear();
  for (const c of catalogo?.cores || []) {
    if (!eObjecto(c) || !ID.test(String(c.id ?? ''))) { add('bloqueia', 'cor:id', 'Uma cor não tem identificador.'); continue; }
    if (vistos.has(c.id)) add('bloqueia', `cor:${c.id}:repetida`, `A cor «${c.id}» aparece duas vezes.`);
    vistos.add(c.id);
    if (!texto(c.nome)) add('bloqueia', `cor:${c.id}:nome`, `Uma cor (${c.id}) não tem nome.`);
    if (!COR.test(String(c.hex ?? ''))) add('bloqueia', `cor:${c.id}:hex`, `A cor «${c.nome || c.id}» não tem o tom.`);
  }

  // Os produtos
  const cats = new Set((catalogo?.categorias || []).filter(eObjecto).map((c) => c.id));
  const ocs = new Set((catalogo?.ocasioes || []).filter(eObjecto).map((o) => o.id));
  const aromas = new Map((catalogo?.aromas || []).filter(eObjecto).map((a) => [a.id, a]));
  const cores = new Map((catalogo?.cores || []).filter(eObjecto).map((c) => [c.id, c]));
  for (const [slug, p] of Object.entries(produtos || {})) {
    if (!eObjecto(p)) { add('bloqueia', `produto:${slug}`, `O produto «${slug}» não se lê.`); continue; }
    const nome = texto(p.nome) ? p.nome : slug;
    if (!texto(p.nome)) add('neutraliza', `produto:${slug}:nome`, `O produto «${slug}» não tem nome.`);
    if (!cats.has(p.categoria)) add('neutraliza', `produto:${slug}:categoria`, texto(p.categoria) ? `«${nome}» está numa categoria que não existe (${p.categoria}).` : `«${nome}» não tem categoria.`);
    if (precoDe(p) === null) add('neutraliza', `produto:${slug}:preco`, `«${nome}» não tem preço.`);
    if (!texto(p.frase)) add('neutraliza', `produto:${slug}:frase`, `«${nome}» não tem frase.`);
    if (!Array.isArray(p.fotos) || !p.fotos.length) add('neutraliza', `produto:${slug}:fotos`, `«${nome}» não tem fotografias.`);
    for (const f of Array.isArray(p.fotos) ? p.fotos : []) if (!temFoto(f)) add('neutraliza', `produto:${slug}:foto`, `«${nome}» usa a fotografia «${f}», que não existe.`);
    if (!Array.isArray(p.ocasioes)) add('neutraliza', `produto:${slug}:ocasioes`, `«${nome}»: as ocasiões não se lêem.`);
    for (const o of Array.isArray(p.ocasioes) ? p.ocasioes : []) if (!ocs.has(o)) add('avisa', `produto:${slug}:ocasiao`, `«${nome}» está numa ocasião que não existe (${o}).`);
    if (typeof p.aromas !== 'boolean') add('neutraliza', `produto:${slug}:aromas`, `«${nome}»: falta dizer se o cliente escolhe o aroma.`);
    if (p.aromas === true && ![...aromas.values()].some(disponivel)) add('neutraliza', `produto:${slug}:aromas`, `«${nome}»: não há nenhum aroma disponível para escolher.`);
    if (p.aroma != null && !aromas.has(p.aroma)) add('neutraliza', `produto:${slug}:aroma`, `«${nome}» usa o aroma «${p.aroma}», que não existe.`);
    if (p.cores != null) {
      if (!Array.isArray(p.cores)) add('neutraliza', `produto:${slug}:cores`, `«${nome}»: as cores não se lêem.`);
      else {
        for (const c of p.cores) if (!cores.has(c)) add('neutraliza', `produto:${slug}:cor`, `«${nome}» usa a cor «${c}», que não existe.`);
        if (p.cores.length && p.cores.every((c) => cores.has(c)) && !p.cores.some((c) => disponivel(cores.get(c)))) add('neutraliza', `produto:${slug}:cores`, `«${nome}»: nenhuma das cores está disponível.`);
      }
    }
    if (p.texto != null) {
      const t = p.texto;
      if (!eObjecto(t) || !texto(t.rotulo) || !(Number.isInteger(t.max) && t.max >= 1 && t.max <= LIMITES.texto) || typeof t.obrigatorio !== 'boolean') add('neutraliza', `produto:${slug}:texto`, `«${nome}»: o texto que o cliente escreve precisa do rótulo, do máximo de letras e de dizer se é obrigatório.`);
    }
    if (p.unidade != null && !texto(p.unidade)) add('neutraliza', `produto:${slug}:unidade`, `«${nome}»: a unidade do preço não se lê.`);
    if (p.ordem != null && !numero(p.ordem)) add('avisa', `produto:${slug}:ordem`, `«${nome}»: a ordem não é um número.`);
  }
  return lista;
}
