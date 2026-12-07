/* AS CONTAS DA ENCOMENDA, NUM SÓ SÍTIO (docs/ENCOMENDAS.md §2).
 *
 * Quem as faz: o site (o build põe uma cópia em assets/js/contas.js, para o browser: window.CCContas) e o Worker das
 * encomendas (worker/encomendas, que importa este ficheiro). Assim o total que a pessoa vê é o que a Stripe cobra.
 * É um ES module puro: nenhum import, nada de node:*, e só `export function` / `export const` no topo (o build tira
 * os `export` para fazer o script do browser).
 *
 * Tudo em cêntimos, inteiros. Os descontos não se somam: fica o maior (o de quantidade ou o do código).
 */

/** Euros (número do loja.json) → cêntimos inteiros. */
export function cents(euros) {
  return Math.round(Number(euros) * 100);
}

/** A percentagem de quantidade: a do maior escalão atingido (`min` ≤ unidades), ou 0. A ordem da lista não conta. */
export function pctQuantidade(escaloes, unidades) {
  let melhor = null;
  for (const e of escaloes || []) {
    if (!e || typeof e !== 'object') continue;   // um escalão vazio (o painel a meio) não rebenta as contas
    if (unidades >= e.min && (!melhor || e.min > melhor.min)) melhor = e;
  }
  return melhor ? melhor.percentagem : 0;
}

/**
 * As contas de uma encomenda.
 *   linhas:  [{ preco, qtd }]  (preco em euros, como no loja.json)
 *   loja:    o loja.json (quantidade, desconto)
 *   entrega: a entrega escolhida ({ preco }), ou null
 *   codigo:  true se o código de desconto passou
 * → { subtotal, unidades, pctQuantidade, pctCodigo, pct, tipo: null | 'quantidade' | 'codigo', rotulo, desconto, portes, total }
 */
export function contas({ linhas, loja, entrega, codigo }) {
  let subtotal = 0;
  let unidades = 0;
  for (const l of linhas || []) {
    subtotal += cents(l.preco) * l.qtd;
    unidades += l.qtd;
  }
  const pq = pctQuantidade(loja && loja.quantidade, unidades);
  const pc = codigo && loja && loja.desconto ? Number(loja.desconto.percentagem) || 0 : 0;
  const pct = Math.max(pq, pc);
  const tipo = !pct ? null : pc > pq ? 'codigo' : 'quantidade';
  const rotulo = !tipo ? '' : (tipo === 'codigo' ? `Código ${String(loja.desconto.codigo).trim()}` : 'Desconto de quantidade') + ` (${pct}%)`;
  const desconto = Math.round((subtotal * pct) / 100);
  const portes = entrega ? cents(entrega.preco || 0) : 0;
  return { subtotal, unidades, pctQuantidade: pq, pctCodigo: pc, pct, tipo, rotulo, desconto, portes, total: subtotal - desconto + portes };
}
