// A lista das páginas do site (o corpo de cada uma vem do src/a.mjs).
import { MARCA, produtos, categorias, categoria, jpgDe, IMAGENS, absoluto } from './util.mjs';
import { TERMOS, PRIVACIDADE, AJUDA, CONTACTOS, QUEM, PAGINA_AROMAS } from './conteudo.mjs';
import { ldInicio } from './layout.mjs';
import { lojaJson } from './partes.mjs';

const migalhas = (itens) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: itens.map(([nome, caminho], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: absoluto(caminho) })),
});
const minusc = (t) => t.charAt(0).toLowerCase() + t.slice(1);

export function listaDePaginas(v) {
  const L = [];
  L.push({ id: 'inicio', caminho: '/', inicio: true, titulo: MARCA.nome, corpo: v.inicio(), ld: ldInicio(), preload: v.preloadInicio?.() });
  L.push({
    id: 'loja', caminho: '/loja/', titulo: 'Loja', corpo: v.loja(null),
    descricao: 'Velas personalizadas, brindes para eventos, velas de aroma e o Natal 2026, feitos à mão em cera de soja.',
    ld: [migalhas([['Início', '/'], ['Loja', '/loja/']])],
  });
  for (const c of categorias) {
    L.push({
      id: 'loja', sub: c.id, caminho: `/loja/${c.id}/`, titulo: c.nome, corpo: v.loja(c), classe: 'pg-categoria',
      descricao: `${c.nome} da Chama & Calma: ${minusc(c.frase)}`,
      ld: [migalhas([['Início', '/'], ['Loja', '/loja/'], [c.nome, `/loja/${c.id}/`]])],
    });
  }
  for (const p of produtos) {
    const f = p.fotos[0];
    const ld = {
      '@context': 'https://schema.org', '@type': 'Product', name: p.nome, description: p.frase,
      image: p.fotos.map(jpgDe), brand: { '@type': 'Brand', name: MARCA.nome },
    };
    if (typeof p.preco === 'number') ld.offers = { '@type': 'Offer', price: p.preco.toFixed(2), priceCurrency: 'EUR', availability: 'https://schema.org/InStock', url: absoluto(`/produto/${p.id}/`) };
    const c = categoria(p.categoria);
    L.push({
      id: 'produto', produto: p, caminho: `/produto/${p.id}/`, titulo: p.nome, corpo: v.produto(p), descricao: p.frase,
      imagem: jpgDe(f), imagemW: IMAGENS[f].w, imagemH: IMAGENS[f].h,
      ld: [ld, migalhas([['Início', '/'], ['Loja', '/loja/'], [c.nome, `/loja/${c.id}/`], [p.nome, `/produto/${p.id}/`]])],
    });
  }
  L.push({
    id: 'aromas', caminho: '/aromas/', titulo: PAGINA_AROMAS.titulo, corpo: v.aromas(), descricao: PAGINA_AROMAS.descricao,
    ld: [migalhas([['Início', '/'], [PAGINA_AROMAS.titulo, '/aromas/']])],
  });
  L.push({ id: 'cesto', caminho: '/cesto/', titulo: 'Cesto', corpo: v.cesto(), indexar: false, descricao: 'As velas que escolheu, com as personalizações.' });
  L.push({ id: 'encomenda', caminho: '/encomenda/', titulo: 'Encomenda', corpo: v.encomenda(), indexar: false, descricao: 'Os seus dados, a entrega e o pagamento.' });
  L.push({ id: 'obrigado', caminho: '/encomenda/obrigado/', titulo: 'Obrigada', corpo: v.obrigado(), indexar: false, descricao: 'A sua encomenda.' });
  L.push({ id: 'sobre', caminho: '/sobre/', titulo: 'Sobre', corpo: v.sobre(), descricao: `${QUEM.titulo} ${QUEM.texto[0]}` });
  L.push({ id: 'ajuda', caminho: '/ajuda/', titulo: AJUDA.titulo, corpo: v.ajuda(), descricao: 'Como encomendar, prazos, entregas e portes, pagamento, trocas e os cuidados com a vela.' });
  L.push({ id: 'contactos', caminho: '/contactos/', titulo: CONTACTOS.titulo, corpo: v.contactos(), descricao: 'Fale com a Chama & Calma por WhatsApp, email ou Instagram. Agualva-Cacém, Sintra.' });
  L.push({ id: 'termos', caminho: '/termos/', titulo: TERMOS.titulo, corpo: v.legal(TERMOS), indexar: false, classe: 'pg-legal' });
  L.push({ id: 'privacidade', caminho: '/privacidade/', titulo: PRIVACIDADE.titulo, corpo: v.legal(PRIVACIDADE), indexar: false, classe: 'pg-legal' });
  L.push({ id: 'erro', caminho: '/404.html', titulo: 'Página não encontrada', corpo: v.erro(), indexar: false });
  return L;
}

export const pecasJson = lojaJson;
