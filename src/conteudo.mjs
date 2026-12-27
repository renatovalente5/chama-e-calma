// O conteúdo do site: as frases do site, a ajuda e as
// páginas legais. Os textos da lei vêm da legal-comum; o que a Joyce ainda não disse aparece «[por confirmar: …]»
// (só na pré-visualização; a morada, até ela a dar, mostra a localidade: moradaHtml no util.mjs). Os textos são na 1.ª pessoa («eu»), como ela escreve desde 2026. A identificação NÃO vai
// no rodapé: Contactos, Termos e Privacidade. O Livro de Reclamações só no rodapé, discreto.
import {
  COMO_SE_FAZ_A_ENCOMENDA, LIVRE_RESOLUCAO, SEM_LIVRE_RESOLUCAO_PERSONALIZADO, FORMULARIO_LIVRE_RESOLUCAO, formularioLivreResolucao,
  textoGarantia, ralHtml, destinatariosHtml, direitosHtml, correioDe, avisoDe, LIVRO_URL, livroReclamacoes, BOTAO_ENCOMENDA,
  VARIACOES_DO_FEITO_A_MAO, notaChamada,
} from '../legal-comum/index.mjs';
import { MARCA, EMAIL, esc, url, euros, porConfirmar, moradaHtml, mailto, instagramUrl, whatsappUrl, icone, fora } from './util.mjs';
import { idPagamento } from './lib/regras.mjs';

const e = MARCA.empresa;
const valor = (v, falta) => (typeof v === 'string' && v.trim() ? esc(v.trim()) : porConfirmar(falta));
export const emailHtml = `<a href="mailto:${esc(EMAIL)}">${esc(EMAIL)}</a>`;
const paragrafos = (t) => t.split('\n\n').map((x) => `<p>${esc(x)}</p>`).join('');

// O número à vista (Contactos, Termos e Privacidade), sempre com o custo da chamada ao lado: a lei pede o telefone de
// quem vende à distância (DL 24/2014, art. 4.º, n.º 1, a)) e a nota (DL 59/2021, art. 3.º). Um número que a legal-comum
// não reconheça pára a construção.
export const TELEFONE = MARCA.telefone;
export const NOTA_TELEFONE = TELEFONE ? notaChamada(TELEFONE) : '';
if (TELEFONE && !NOTA_TELEFONE) throw new Error(`O telefone (${TELEFONE}) não é um número português reconhecido: sem ele não há nota do custo da chamada.`);

export const identificacao = () => `<ul class="identificacao">
  <li><span>Nome</span> ${valor(e.nome, 'nome de quem vende')}</li>
  <li><span>NIF</span> ${valor(e.nif, 'NIF')}</li>
  <li><span>Morada</span> ${moradaHtml(e)}</li>
  <li><span>Email</span> ${emailHtml}</li>${TELEFONE ? `
  <li><span>Telemóvel</span> ${esc(TELEFONE)} (${esc(NOTA_TELEFONE)})</li>` : ''}
</ul>`;

export const livro = () => livroReclamacoes({ variante: 'discreto' });
export { BOTAO_ENCOMENDA };

// ——— Prazos e descontos de quantidade (da Joyce, 4 dez 2026) ———
const PZ = MARCA.prazos;
export const PRAZO_CURTO = `Envio ou entrega em até ${PZ.ate}`;
export const PRAZO_ATE = `Até ${PZ.unidades} unidades: envio ou entrega em até ${PZ.ate}`;
export const PRAZO_MAIS = `Mais de ${PZ.unidades} unidades: entrega prevista em ${PZ.mais}`;
const minusc = (s) => s.charAt(0).toLowerCase() + s.slice(1);
/** «5% acima de 30 unidades, 10% acima de 50 e 15% a partir de 100». */
export const descontosQuantidadeTexto = () => {
  const t = MARCA.quantidade.map((d, i) => `${d.percentagem}% ${minusc(i ? d.texto.replace(/ unidades$/, '') : d.texto)}`);
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} e ${t.at(-1)}` : t[0] || '';
};
// a data-limite, para além do prazo de saída (DL 24/2014, art. 4.º, n.º 1, al. j)
export const PRAZO_MAXIMO = 'Sem outra data combinada, a encomenda chega no máximo em 30 dias.';
export const NAO_SE_SOMAM = 'Os descontos não se somam: fica o maior.';

// ——— A faixa do topo: os 5% da primeira encomenda (sempre; a Joyce, 4 dez 2026) e o Natal até ao fim do prazo ———
// (o site.js tira o Natal no dia seguinte ao prazo, mesmo sem construir outra vez). No telemóvel, os textos curtos
// cabem numa linha cada, até nos 320 px.
const D = MARCA.desconto;
const HOJE = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const MESES = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const [, mesNatal, diaNatal] = MARCA.natal.fim.split('-').map(Number);
export const FAIXA = [
  { longo: `${D.percentagem}% na primeira encomenda com o código ${D.codigo}`, curto: `${D.percentagem}% na 1.ª encomenda: ${D.codigo}`, href: url('/loja/') },
  ...(HOJE <= MARCA.natal.fim ? [{
    longo: MARCA.natal.texto, curto: `Encomendas de Natal até ${diaNatal} ${MESES[mesNatal - 1]}`, href: url('/loja/natal/'), ate: MARCA.natal.fim,
  }] : []),
];

// ——— A página inicial ———
export const INICIO = {
  sobretitulo: 'Velas feitas à mão · Agualva-Cacém',
  titulo: 'Há presentes que se esquecem. E há os que ficam acesos.',
  frase: 'Velas de cera de soja feitas por mim, com o nome, a cor e o aroma que escolher.',
  botoes: [
    { t: 'Ver a loja', href: url('/loja/') },
    { t: 'Natal 2026', href: url('/loja/natal/') },
  ],
};

/** O que se diz uma vez só, no fim da página inicial: o que a Joyce promete («O que prometemos? Porque comprar
 *  connosco?», WhatsApp, 3 dez). «Feitas à mão» e «personalizadas» já estão na capa, e os portes no rodapé.
 *  Ficaram de fora: «seguros para o meio ambiente» e «não tóxicas» (alegações que a lei pede provadas) e «preços
 *  competitivos». As 48 horas estão nas velas de aroma (180 ml). */
export const GARANTIAS = [
  { icone: 'chama', t: 'Queima lenta e limpa', d: 'Sem fuligem e até ao fim, sem desperdício.' },
  { icone: 'folha', t: 'Perfumam antes de acesas', d: 'Um aroma presente, mas suave, que não incomoda.' },
  { icone: 'certo', t: 'Como no site', d: 'Chegam com o aspeto e o cheiro que o site promete.' },
  { icone: 'presente', t: 'Prontas a oferecer', d: 'Embaladas com cuidado e com um cartão que pode assinar.' },
];

/** Quem faz: a secção da página inicial e o «Sobre». */
export const QUEM = {
  foto: 'joyce',
  alt: 'Joyce Rocha, que faz as velas da Chama & Calma',
  titulo: 'Olá, sou a Joyce.',
  // a frase de que ela gosta, em grande na página inicial (pediu-a a 4 dez)
  frase: 'Nenhuma vela é por acaso.',
  curto: 'Faço cada vela à mão, em casa, a pensar em quem a vai receber.',
  texto: [
    'Faço as velas da Chama & Calma à mão, em casa, em Agualva-Cacém, desde novembro de 2023.',
    // «O que vendemos?», nas palavras dela (WhatsApp, 3 dez)
    'O que faço são presentes, brindes, gestos, memórias, carinho e momentos em forma de velas personalizadas.',
    'Antes de começar uma vela, quero saber para quem é: o nome, a data, o aroma de que gosta. É isso que a torna um presente e não só uma vela.',
    'Uso cera de soja, pavios de algodão e frascos de vidro que pode voltar a usar.',
  ],
  factos: [
    { t: 'Desde 2023', d: 'A primeira vela saiu em novembro de 2023.' },
    { t: 'Cera de soja', d: 'Vegetal, com pavio de algodão.' },
    { t: 'Feitas por encomenda', d: `Até ${PZ.unidades} unidades, saem em ${PZ.ate} ou menos.` },
  ],
};

// ——— A ficha de um produto: as linhas por baixo do botão (nos brindes junta-se o desconto de quantidade) ———
export const LINHAS_DA_FICHA = [
  { icone: 'relogio', html: `${esc(PRAZO_CURTO)} (mais de ${PZ.unidades} unidades: ${esc(PZ.mais)})` },
  { icone: 'carrinha', html: `Envio por CTT desde ${euros(Math.min(...MARCA.entregas.filter((x) => x.id === 'ctt').map((x) => x.preco)))} ou entrega em mão na Linha de Sintra` },
];

// ——— Por baixo do formulário da ficha, em letra pequena (27 dez 2026): se a vela tem os 14 dias para desistir (DL 24/2014,
// art. 4.º), quem a faz, com a morada e o email, e os avisos de segurança (Regulamento (UE) 2023/988, art. 19.º). Os
// avisos seguem o que a vela é (as palavras da frase e as ocasiões que a Joyce escreve no painel): uma vela nova já os traz.
const PARECE_COMIDA = /\b(doces|donuts?|bolachas?|chocolates?|tabletes?|gengibre)\b/i;
const TEM_ENFEITES = /\b(gipsofila|laços?|fitas?|celofane|sisal|casca de coco)\b/i;
export function avisoDaVela(p) {
  const t = `${p.nome} ${p.frase || ''}`;
  const extra = [
    /casca de coco/i.test(t) ? 'Apagar antes de a chama chegar perto da casca.' : '',
    (p.ocasioes || []).some((o) => o === 'criancas' || o === 'nascimento') ? 'Não é um brinquedo.' : '',
  ].filter(Boolean).join(' ');
  return avisoDe([TEM_ENFEITES.test(t) ? 'vela-enfeitada' : 'vela', PARECE_COMIDA.test(t) ? 'cera-que-parece-comida' : ''], { extra });
}
export const letraPequena = (p) => `<div class="compra__letra">
    <p>${p.personalizado ? 'Com o seu nome ou a sua frase, não tem os 14 dias para desistir.' : 'Tem 14 dias para desistir da compra.'} <a href="${url('/termos/#livre-resolucao')}">Saber mais</a></p>
    <p>Feita por: ${esc(MARCA.nome)} · ${moradaHtml(e)} · ${esc(EMAIL)}</p>
    <p><strong>Atenção:</strong> ${esc(avisoDaVela(p))} <a href="${url('/ajuda/#cuidados')}">Cuidados com a vela</a></p>
  </div>`;
export const NOTA_OBSERVACOES = 'Em branco, faço igual à fotografia. Se pedir algo diferente e for preciso, falo consigo antes de começar.';

// ——— O cesto e a encomenda ———
export { idPagamento };   // das regras (as mesmas do painel): só as formas que a Stripe recebe
// Os textos do site só dizem as formas que a encomenda deixa escolher: uma que a Stripe não faz (a transferência,
// escrita à mão no loja.json) não aparece em lado nenhum, em vez de ser prometida e faltar no fim.
export const PAGAMENTOS = (MARCA.pagamentos || []).filter((t) => idPagamento(t));
export const pagamentosTexto = () => {
  const p = PAGAMENTOS;
  return p.length > 1 ? `${p.slice(0, -1).join(', ')} ou ${p.at(-1)}` : p[0] || '';
};
export const ENTREGAS = MARCA.entregas;
export const AVISO_PERSONALIZADO = 'As velas com nome, frase ou feitas à sua medida são personalizadas: não têm livre resolução (pode ver as condições).';
export const NOTA_PREVIA = 'Isto é a pré-visualização do site: o pagamento ainda não está ligado e nenhuma encomenda é enviada.';

// ——— Ajuda (uma página, com uma secção por assunto) ———
export const AJUDA = {
  titulo: 'Ajuda',
  frase: 'Como encomendar, os prazos, as entregas e os cuidados com a vela.',
  seccoes: () => [
    {
      id: 'encomendar', t: 'Como encomendar', html: `
<p>Escolha a vela, escreva o nome ou a frase, a cor e o aroma, e junte-a ao cesto. Depois, no cesto, escolha a entrega e pague por ${esc(pagamentosTexto())}.</p>
<p>Se quiser alguma coisa diferente da fotografia, escreva nas observações. Em branco, faço igual à fotografia.</p>`,
    },
    {
      id: 'prazos', t: 'Prazos', html: `
<p>Cada vela é feita depois da encomenda.</p>
<ul>
  <li>${esc(PRAZO_ATE)}.</li>
  <li>${esc(PRAZO_MAIS)} (é o caso dos brindes).</li>
</ul>
<p>${esc(PRAZO_MAXIMO)}</p>${HOJE <= MARCA.natal.fim ? `\n<p>${esc(MARCA.natal.texto)}.</p>` : ''}`,
    },
    {
      id: 'entregas', t: 'Entregas e portes', html: `
<ul class="lista-entregas">
${ENTREGAS.map((x) => `  <li><strong>${esc(x.nome)}</strong> <span>${esc(x.frase)}</span> <b>${x.preco ? euros(x.preco) : 'Grátis'}</b></li>`).join('\n')}
</ul>
<p>Os portes aparecem no cesto antes de pagar.</p>`,
    },
    {
      id: 'pagamento', t: 'Pagamento', html: `
<p>${esc(pagamentosTexto())}, no fim da encomenda. A encomenda fica confirmada com o pagamento e recebe a confirmação por email.</p>`,
    },
    {
      id: 'descontos', t: 'Descontos', html: `
<ul class="lista-entregas lista-descontos">
${MARCA.quantidade.map((d) => `  <li><strong>${esc(d.texto)}</strong> <b>${d.percentagem}%</b></li>`).join('\n')}
</ul>
<p>Contam todas as unidades da encomenda e o desconto aparece logo no cesto. Na primeira encomenda, o código ${esc(MARCA.desconto.codigo)} dá ${MARCA.desconto.percentagem}%. ${esc(NAO_SE_SOMAM)}</p>`,
    },
    {
      id: 'trocas', t: 'Trocas e devoluções', html: `
<p><strong>Velas sem personalização</strong> (as de aroma e as que leva iguais à fotografia, sem nome nem frase): tem 14 dias, a contar da entrega, para desistir da compra. <a href="${url('/termos/#livre-resolucao')}">Como fazer</a>.</p>
<p><strong>Velas personalizadas</strong> (com nome, frase ou feitas à sua medida): são feitas para si e não têm livre resolução.</p>
<p><strong>Se a vela chegar partida ou com defeito,</strong> diga-me com uma fotografia e envio outra sem custos. Tem também a garantia legal de 3 anos.</p>
<p>Cada vela é feita à mão: a cor e o acabamento podem variar um pouco de vela para vela.</p>`,
    },
    {
      id: 'cuidados', t: 'Cuidados com a vela', html: `
<ol class="lista-cuidados">
  <li>Na primeira vez, deixe a cera derreter até às bordas do frasco.</li>
  <li>Não a deixe acesa mais de 4 horas seguidas: apague-a e volte a acendê-la noutra altura.</li>
  <li>Antes de acender, corte o pavio a meio centímetro.</li>
  <li>Acenda sempre numa superfície plana, longe de cortinas, crianças e animais.</li>
  <li>Nunca deixe a vela acesa sem ninguém por perto.</li>
  <li>Pare quando restar cerca de 1 cm de cera no fundo.</li>
</ol>`,
    },
  ],
};

// ——— «Conheça os nossos aromas» (a Joyce pediu-a a 4 dez, com este nome: no rodapé, ao lado das velas de aroma) ———
// As frases de cada aroma estão em content/catalogo.json → aromas (várias são do Instagram dela, as «personalidades dos
// aromas»); ela escreve as dela no painel. A página mostra só os aromas à venda.
export const PAGINA_AROMAS = {
  titulo: 'Conheça os nossos aromas',
  frase: 'Os aromas que pode escolher para a sua vela.',
  descricao: 'Os aromas das velas de cera de soja da Chama & Calma: alecrim, baunilha, canela, coco, eucalipto, frutos vermelhos, lavanda e as misturas.',
};

// ——— Contactos ———
export const CONTACTOS = {
  titulo: 'Contactos',
  frase: 'Para dúvidas sobre uma vela, encomendas grandes ou uma ideia sua.',
  canais: () => [
    { icone: 'whatsapp', t: 'WhatsApp', d: TELEFONE || 'Enviar mensagem', nota: NOTA_TELEFONE, href: whatsappUrl('Olá Joyce!'), externo: true },
    { icone: 'email', t: 'Email', d: EMAIL, href: mailto('Olá, Chama & Calma!') },
    { icone: 'instagram', t: 'Instagram', d: '@' + MARCA.instagram, href: instagramUrl(), externo: true },
  ],
  local: 'Agualva-Cacém, Sintra. Recolhas combinadas na estação de comboios.',
};
export const canalHtml = (c, classe) => {
  const miolo = `<span class="${classe}__icone">${icone(c.icone)}</span>
  <span class="${classe}__texto"><strong>${esc(c.t)}</strong><span>${esc(c.d)}</span>${c.nota ? `<small class="${classe}__nota">${esc(c.nota)}</small>` : ''}</span>
  ${icone('seta', `icone ${classe}__seta`)}`;
  return c.externo ? fora(c.href, miolo, `class="${classe}"`) : `<a class="${classe}" href="${esc(c.href)}">${miolo}</a>`;
};
export const REDES = () => [
  { icone: 'instagram', t: 'Instagram', href: instagramUrl() },
  { icone: 'whatsapp', t: 'WhatsApp', href: whatsappUrl() },
  { icone: 'email', t: 'Email', href: `mailto:${EMAIL}` },
];
export const redesHtml = (classe = 'redes') => `<ul class="${classe}">${REDES().map((r) => `<li>${r.href.startsWith('http') ? fora(r.href, icone(r.icone), `aria-label="${esc(r.t)}"`) : `<a href="${esc(r.href)}" aria-label="${esc(r.t)}">${icone(r.icone)}</a>`}</li>`).join('')}</ul>`;

/* Os passos da encomenda da legal-comum, com os emails como são (worker/encomendas, docs/ENCOMENDAS.md §6): a
   confirmação chega quando o pagamento entra e leva ligações para os Termos, sem anexos (como na Franja Kids e no
   Armazém dos Pneus). */
const comoSeFazAEncomenda = () => COMO_SE_FAZ_A_ENCOMENDA({
  canal: 'site', pagamentos: PAGAMENTOS, urlTermos: url('/termos/'), classe: 'passos-legais',
  confirmacaoTexto: 'Assim que o pagamento entra, recebe por email a confirmação da encomenda, com o resumo, as condições de desistência e a ligação para estes termos e condições.',
});
/** O formulário de desistência já com o nome, a morada e o email de quem vende; sem algum deles, com os espaços por preencher. */
const formularioDeDesistencia = () => (e.nome && e.morada && EMAIL ? formularioLivreResolucao({ nome: e.nome, morada: e.morada, email: EMAIL }) : FORMULARIO_LIVRE_RESOLUCAO);

// ——— Páginas legais (iguais nas três; noindex e fora do mapa do site) ———
export const TERMOS = {
  titulo: 'Termos e condições',
  frase: 'As condições das encomendas na Chama & Calma.',
  html: () => `
<h2>1. Quem vende</h2>
${identificacao()}
<h2>2. Como se faz a encomenda</h2>
${comoSeFazAEncomenda()}
<h2>3. Preços e pagamento</h2>
<p>Os preços são finais, com os impostos aplicáveis incluídos. Os portes de cada forma de entrega aparecem no cesto, antes de pagar. Formas de pagamento: ${esc(pagamentosTexto())}. A encomenda fica confirmada com o pagamento.</p>
<p>Desconto de quantidade: ${esc(descontosQuantidadeTexto())}, contadas todas as unidades da encomenda. Na primeira encomenda de cada cliente, o código ${esc(D.codigo)} dá ${D.percentagem}% sobre o valor das peças; os portes não contam. ${esc(NAO_SE_SOMAM)}</p>
<h2>4. Prazos e entregas</h2>
<p>As velas são feitas depois da encomenda. Até ${PZ.unidades} unidades, o envio ou a entrega é feito em até ${esc(PZ.ate)} depois do pagamento; com mais de ${PZ.unidades} unidades, a entrega prevista é em ${esc(PZ.mais)}. ${esc(PRAZO_MAXIMO)}</p>
<ul>
${ENTREGAS.map((x) => `  <li><strong>${esc(x.nome)}</strong> (${esc(x.frase)}): ${x.preco ? euros(x.preco) : 'sem custo'}.</li>`).join('\n')}
</ul>
<h2>5. Personalização</h2>
<p>O nome, a frase, a cor e o aroma são feitos como os escreve na encomenda; confirme-os antes de pagar. Se pedir alguma coisa nas observações e for preciso, falo consigo antes de começar.</p>
<p>${esc(VARIACOES_DO_FEITO_A_MAO)} A cor da cera e o acabamento podem variar um pouco de vela para vela.</p>
<h2 id="livre-resolucao">6. Direito de livre resolução</h2>
<p>${esc(LIVRE_RESOLUCAO)}</p>
<p>${esc(SEM_LIVRE_RESOLUCAO_PERSONALIZADO)}</p>
<p>Pode dizer-me por email para ${emailHtml} ou usar este formulário:</p>
<pre>${esc(formularioDeDesistencia())}</pre>
<h2>7. Garantia</h2>
${paragrafos(textoGarantia({ feitoAMao: true }))}
<p>Se a vela chegar partida ou com defeito, diga-me por email ou WhatsApp, com uma fotografia se puder, e envio outra sem custos.</p>
<h2>8. Litígios e reclamações</h2>
${ralHtml({ ambito: 'nacional' })}
<p>Pode também usar o ${fora(LIVRO_URL, 'Livro de Reclamações Eletrónico')}.</p>`,
};

/** Quem recebe dados (a legal-comum). A Cloudflare tem o site, o DNS e o Worker das encomendas (worker/encomendas): guarda
 *  as encomendas feitas no site e manda os emails delas (Email Sending). */
const destinatarios = () => destinatariosHtml({
  alojamento: 'cloudflare', dns: 'cloudflare', encomendas: 'cloudflare', email: correioDe(EMAIL) || undefined, pagamentos: 'stripe',
  whatsapp: true, instagram: true, entregas: 'ctt', faturas: true, manutencao: { nome: 'R-Digital' },
}, { formato: 'lista' });

export const PRIVACIDADE = {
  titulo: 'Política de privacidade',
  frase: 'Que dados trato, para quê, e os seus direitos.',
  html: () => `
<h2>Quem trata os dados</h2>
${identificacao()}
<h2>Que dados e para quê</h2>
<ul>
  <li><strong>Encomendas:</strong> nome, email, telemóvel, morada de entrega, NIF (se o der) e o texto das personalizações, para fazer, entregar e faturar a encomenda (execução do contrato e obrigações fiscais). As encomendas ficam guardadas o tempo que a lei obriga; as faturas, 10 anos.</li>
  <li><strong>Pagamentos:</strong> são feitos na página segura da Stripe (MB WAY, Multibanco ou cartão); eu não vejo os dados do cartão.</li>
  <li><strong>Mensagens:</strong> o nome, o contacto e o que me escreve por email, WhatsApp ou Instagram, para responder. Guardo estas mensagens enquanto fizerem falta para isso.</li>
  <li><strong>Este site</strong> não usa cookies. O cesto fica guardado só no seu browser (armazenamento local), para não se perder de página para página.</li>
  <li><strong>Visitas:</strong> para saber quantas são, conto as páginas vistas no próprio site, sem guardar nada no seu browser nem o endereço IP: só a página, de onde veio a visita (por exemplo, do Google) e o país (interesse legítimo).</li>
</ul>
<h2>A quem os dou</h2>
${destinatarios()}
<h2>Os seus direitos</h2>
${direitosHtml({ email: EMAIL })}`,
};

export const ERRO = {
  titulo: 'Esta página não existe.',
  frase: 'Mas as velas continuam todas na loja.',
};
