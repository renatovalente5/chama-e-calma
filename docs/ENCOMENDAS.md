# As encomendas da Chama & Calma: o contrato entre o site, o Worker e o painel

Escrito a 7 dez 2026. Vem do contrato da Franja Kids (`~/Websites/franjakids/docs/ENCOMENDAS.md`), que recebe pagamentos
pela Stripe desde 17 nov 2026, e é mais simples: só português, só pagamento online, um código de desconto e os
descontos de quantidade. São três peças, e cada uma constrói-se a partir deste ficheiro, sem ver as outras.

- **O site** (este repositório). O `assets/js/site.js` guarda o cesto no browser, em `localStorage['chamaecalma:cesto']`:
  `[{ id, texto, cor, aroma, obs, qtd }]`. Lê os preços do `loja.json` publicado (§1) e fala com o Worker no endereço
  que o build recebe em `--api=` (`<html data-api="…">`). Sem `--api`, o botão de pagar só avisa que o pagamento ainda
  não está ligado, como antes de 7 dez 2026.
- **O Worker das encomendas** (`worker/encomendas/`, Worker `chama-e-calma-encomendas`; o de ensaio é
  `chama-e-calma-encomendas-ensaio`):
  - refaz as contas com o `loja.json` publicado;
  - grava a encomenda num objecto durável e no KV;
  - abre a página segura da Stripe;
  - ouve os webhooks e manda os emails.
- **O painel** (`renatovalente5/chama-e-calma-painel`, privado): lista e marca as encomendas através do Worker, com o
  segredo partilhado `PAINEL_SEGREDO`. Nunca lê o KV diretamente.

## 1. O `loja.json` que o Worker lê (`SITE_URL/loja.json`; `CATALOGO_URL` se vier de outro sítio)

Faz-se em `src/partes.mjs` (`lojaJson`). O Worker lê só a `versao: 1`; com outra, responde 503 nas encomendas e a
`/painel/saude` diz porquê.

```json
{
  "versao": 1,
  "produtos": [{ "id": "anos-de-casado", "nome": "Anos de Casado", "categoria": "Personalizadas", "url": "/produto/anos-de-casado/",
                 "foto": "/assets/img/….webp", "preco": 34.99, "unidade": null, "personalizado": true, "minimo": 1,
                 "cores": ["bege", "branco"], "aromas": ["alecrim", "baunilha"],
                 "texto": { "rotulo": "Nomes do casal", "max": 24, "obrigatorio": true }, "obs": true }],
  "aromas": { "alecrim": "Alecrim" }, "cores": { "bege": "Bege" },
  "entregas": [{ "id": "ctt", "nome": "Envio por CTT", "preco": 5.9, "frase": "Para Portugal continental", "morada": true },
               { "id": "ctt-ilhas", "nome": "Envio por CTT para as ilhas", "preco": 8.9, "frase": "Para a Madeira e os Açores", "morada": true },
               { "id": "mao", "nome": "Entrega em mão", "preco": 3.5, "frase": "…", "morada": true },
               { "id": "recolha", "nome": "Recolha em Agualva-Cacém", "preco": 0, "frase": "…", "morada": false }],
  "pagamentos": ["mbway", "multibanco", "cartao"],
  "desconto": { "codigo": "PRIMEIRA5", "percentagem": 5, "frase": "5% na primeira encomenda" },
  "quantidade": [{ "min": 31, "percentagem": 5, "texto": "…" }, { "min": 51, "percentagem": 10, "texto": "…" }],
  "prazo": { "unidades": 10, "curto": "…", "longo": "…" },
  "empresa": { "nome": "…", "nif": "…", "email": "…" }
}
```

- `preco` está em euros. Um produto com `null` não se vende.
- `cores` e `aromas` são os ids que a ficha oferece. Uma lista vazia quer dizer que não há escolha. `texto` é `null`
  quando a vela não leva nome nem frase; `texto.palavras` só vem quando há um máximo de palavras. `obs: false` quer dizer que a ficha não tem «Observações».
- `pagamentos`: os meios que o finalizar mostra, já como ids. `mbway` → `mb_way` na Stripe, `multibanco` → `multibanco`,
  `cartao` → `card` (com o Apple Pay e o Google Pay).
- `empresa` é quem vende, para os emails: o nome, o NIF e o email da loja. A morada não vai aqui.

## 2. O que o site envia: `POST /checkout`

```json
{
  "linhas": [{ "produto": "anos-de-casado", "cor": "bege", "aroma": "alecrim", "texto": "Ana & Rui", "obs": "25 anos", "qtd": 1 }],
  "entrega": "ctt",
  "pagamento": "mbway",
  "codigo": "PRIMEIRA5",
  "cliente": { "nome": "…", "email": "…", "telefone": "…", "nif": "123456789",
               "morada": "…", "codigoPostal": "2735-000", "localidade": "…" },
  "total_cents": 3914
}
```

As regras de cada linha:
- Entre 1 e 50 linhas.
- `produto`: um produto do `loja.json` com `preco` numérico.
- `qtd`: um inteiro entre o `minimo` do produto (pelo menos 1) e 500.
- `cor`: se o produto tem `cores`, tem de ser uma delas; se não tem, vem vazia ou ausente.
- `aroma`: a mesma regra, com `aromas`.
- `texto`:
  - limpa-se: espaços nas pontas e juntos, caracteres de controlo e invisíveis (os juntores dos emojis ficam);
  - sem `texto` no produto, tem de vir vazio;
  - com `obrigatorio`, não pode vir vazio;
  - no máximo `texto.max` caracteres (40 quando não há `max`).
  - com `texto.palavras` (um inteiro positivo), no máximo essas palavras: o que está entre espaços, depois de limpo
    (as travessas coração levam 3, a pedido da Joyce a 9 dez 2026).
- `obs`: até 300 caracteres. Com `obs: false`, tem de vir vazio.

As regras do resto:
- `entrega`: um dos ids de `entregas`. Se a entrega tem `morada: true`, são obrigatórios a `morada` (até 200
  caracteres), o `codigoPostal` e a `localidade` (até 80).
  - O código postal aceita `2735000`, `2735 000` e `2735-000`, e grava-se `2735-000`.
  - Na entrega `ctt` («Portugal continental»), tem de começar por 1 a 8; na `ctt-ilhas` (a Madeira e os Açores), por 9.
  - Sem morada (a `recolha`), a morada ignora-se e não se grava.
- `pagamento`: um dos ids de `pagamentos`.
- `cliente`:
  - `nome`: obrigatório, até 120 caracteres;
  - `email`: válido;
  - `telefone`: 9 a 15 algarismos (aceita `+` e espaços);
  - `nif`: opcional, com o algarismo de controlo certo.
- `codigo`: opcional e sem distinguir maiúsculas. Tem de ser o `desconto.codigo`; outro dá 400 com `campo: "codigo"` e
  «Este código não existe.».
  - É só para a primeira encomenda: um email que já tem uma encomenda paga, ou uma pendente com o código, dá 400 com
    «Este código é só para a primeira encomenda.».
  - A reserva do código pelo email faz-se ao abrir a sessão. Liberta-se se a encomenda expirar, falhar ou a pessoa
    desistir, e fica de vez quando ela paga.

**As contas** estão em `src/lib/contas.mjs`, a mesma função para o site e para o Worker. Em cêntimos:
- `subtotal` = Σ `round(preco × 100) × qtd`.
- `unidades` = Σ `qtd`.
- Percentagem de quantidade: a do maior escalão com `min ≤ unidades`, ou 0 se nenhum chega.
- Percentagem do código: `desconto.percentagem` se o código passou, senão 0.
- Os descontos não se somam: vale `pct = max(quantidade, código)`. O rótulo é «Código PRIMEIRA5» só se o código for
  maior; num empate, ou quando o de quantidade é maior, é «Desconto de quantidade».
- `desconto` = `round(subtotal × pct / 100)`.
- `portes` = `round(entrega.preco × 100)`.
- `total` = `subtotal − desconto + portes`.

O `total_cents` que o site mostrou serve só para comparar. Se o Worker chegar a outro, responde 409:
`{ erro: 'Os preços mudaram entretanto. Confirme o total e carregue outra vez em «Pagar».' }`.

Recusas: 400 com `{ erro, campo? }`, frases em português de Portugal, no tratamento do site («Escreva…»), para o site
mostrar tal e qual junto do campo. Sem `STRIPE_SECRET_KEY`: 503 `{ erro: 'O pagamento no site ainda não está ligado.' }`.

**Resposta (200):** `{ "encomenda": "CC-20261207-7K2Q9M", "chave": "…", "url": "https://checkout.stripe.com/…", "total_cents": 3914 }`.
- O site segue para o `url`.
- A Stripe volta para `SITE_URL/encomenda/obrigado/?e=<id>&c=<chave>&s={CHECKOUT_SESSION_ID}` quando corre bem, e
  para `SITE_URL/encomenda/?cancelado=<id>&c=<chave>` quando a pessoa cancela.

**A sessão da Stripe** (`POST /v1/checkout/sessions`):
- `mode: payment`, `locale: pt`, `payment_method_types: [o meio escolhido]`, `customer_email`;
- `client_reference_id` e `metadata.encomenda` = o id;
- `expires_at` = agora + 30 min;
- uma linha por linha do cesto: o nome do produto, a quantidade e o preço da unidade. As escolhas vão na
  `description` («Bege · Alecrim · «Ana & Rui»»);
- os portes numa linha à parte («Portes: Envio por CTT»), quando são mais de 0;
- o desconto num cupão de uso único com o valor em cêntimos (`amount_off`, `duration: once`, `max_redemptions: 1`).

O webhook só aceita sessões que foram abertas por este Worker: vê o índice `session:` e o `metadata`.

**`POST /encomenda/desistir` `{ "e": "<id>", "c": "<chave>" }`** funciona como na Franja Kids (§2 de lá), com os
mesmos estados e as mesmas respostas:
- fecha a página da Stripe (`/expire`) e passa a encomenda pendente a `expirou`, sem emails;
- se a sessão já estiver completa (pagou nesse instante, ou o Multibanco já tem referência), não mexe em nada e
  responde `{ estado, feita: true, s }`;
- sem a chave certa, 404.

O site espera por esta resposta antes de abrir outra encomenda (a que ficou a meio prende o código de desconto) e diz o que
aconteceu onde a pessoa está: no topo, ou por cima do botão de pagar. Sem resposta (ou `pendente`), não diz que não se
cobrou nada e tenta outra vez ao pagar. A prova, no browser: `node scripts/testar-voltar.mjs`.

**CORS e travão:**
- CORS só para as origens de `ALLOWED_ORIGINS`: `https://chamaecalma.pt` no Worker a sério, e
  `http://127.0.0.1:8985` no de ensaio.
- `OPTIONS` responde às rotas públicas.
- No `/checkout`, um travão de 5 pedidos por minuto por IP (rate limit binding, `namespace_id` 1105; o de ensaio,
  1106).

## 3. O que o site lê: `GET /encomenda?e=<id>&c=<chave>` ou `?s=<sessão Stripe>`

Só o que a pessoa já sabe. Não leva email, telefone, morada, NIF nem observações. Sem a chave certa, 404.

```json
{ "encomenda": "CC-20261207-7K2Q9M", "estado": "paga", "entrega": "ctt", "pagamento": "mbway",
  "linhas": [{ "nome": "Anos de Casado", "qtd": 1, "total_cents": 3499, "escolhas": ["«Ana & Rui»", "Bege", "Alecrim"] }],
  "subtotal_cents": 3499, "desconto": { "rotulo": "Código PRIMEIRA5 (5%)", "cents": 175 }, "portes_cents": 590,
  "total_cents": 3914, "cliente": { "nome": "Ana" } }
```

- `desconto` é `null` sem desconto.
- `cliente.nome` é só o primeiro nome.
- Uma encomenda `pendente` à espera do Multibanco leva também
  `"multibanco": { "entidade": "12345", "referencia": "123 456 789", "validade": 1800600000 }`. Vem da encomenda ou, se
  o webhook ainda não chegou, do PaymentIntent da sessão (como na Franja Kids).

## 4. Onde fica a encomenda

Como na Franja Kids (§4 de lá):
- a verdade é um objecto durável por encomenda, na jurisdição da UE, com escritas que conferem a `versao`;
- `order:<id>` no KV `ORDERS` é a cópia, com os metadados que fazem a lista do painel;
- `session:` e `pi:` são os índices, e `evt:` guarda os eventos já tratados;
- as reservas do código: um objeto durável por email (`codigo:<email>`, com o email em minúsculas, sem a etiqueta depois
  do «+» e, no Gmail, sem pontos).

Os ids são `CC-AAAAMMDD-XXXXXX` e a chave tem 20 caracteres, do mesmo alfabeto.

```json
{
  "v": 1, "encomenda": "CC-20261207-7K2Q9M", "chave": "…", "estado": "pendente",
  "entrega": "ctt", "pagamento": "mbway",
  "linhas": [{ "produto": "anos-de-casado", "nome": "Anos de Casado", "qtd": 1, "cor": "bege", "aroma": "alecrim",
               "texto": "Ana & Rui", "obs": "25 anos", "escolhas": ["«Ana & Rui»", "Bege", "Alecrim"],
               "personalizado": true, "unidade_cents": 3499, "total_cents": 3499 }],
  "subtotal_cents": 3499, "desconto": { "tipo": "codigo", "codigo": "PRIMEIRA5", "percentagem": 5, "cents": 175 },
  "portes_cents": 590, "total_cents": 3914, "unidades": 1,
  "cliente": { "nome": "…", "email": "…", "telefone": "…", "nif": "…", "morada": "…", "codigoPostal": "…", "localidade": "…" },
  "termos": { "pagina": "https://chamaecalma.pt/termos/", "aceites_em": "…" },
  "stripe": { "session_id": "cs_…", "payment_intent": "pi_…", "metodo": "mb_way", "pago_em": "…" },
  "historico": [{ "em": "…", "estado": "pendente", "por": "site" }],
  "notas_painel": [], "avisos": {}, "criada_em": "…", "actualizada_em": "…", "versao": 1
}
```

Os estados:

| estado | quem o põe | quando |
|---|---|---|
| `pendente` | Worker | a sessão da Stripe abriu (com o Multibanco, até a referência ser paga) |
| `paga` | webhook (ou o painel) | o pagamento entrou |
| `pronta` | painel | está pronta para entregar em mão ou para a recolha (`mao`, `recolha`) |
| `enviada` | painel | seguiu pelos CTT (`ctt` e `ctt-ilhas`); a nota pode levar o registo |
| `entregue` | painel | foi entregue em mão ou recolhida (`mao`, `recolha`) |
| `anulada` | painel | a loja anulou |
| `reembolsada` | webhook | a Stripe devolveu o dinheiro |
| `falhou` / `expirou` | webhook (ou o desistir) | o pagamento falhou, ou a página fechou sem pagar |

Cada mudança junta uma linha ao `historico`: `por` diz `site`, `stripe`, `cliente` ou o email de quem marcou no
painel, e pode levar uma `nota`.

`avisos` guarda o resultado de cada email (`{ em, cliente, loja }`). Enquanto o webhook manda um, a encomenda leva por
uns segundos `avisando: { <aviso>: "<quando>" }`, a reserva que impede duas entregas da Stripe ao mesmo tempo de mandar o
mesmo email duas vezes (a outra responde 503 e a Stripe reentrega); o painel ignora-a.

O painel só pode pedir estas transições (o Worker recusa as outras com 409):
- `pendente` → `paga` ou `anulada`;
- `paga` → `pronta`, `enviada`, `entregue` ou `anulada`;
- `pronta` → `entregue` ou `anulada`;
- `enviada` → `anulada`;
- `falhou` ou `expirou` → `paga` ou `anulada`.

`pronta` e `entregue` são só para `mao` e `recolha`, e `enviada` só para `ctt` e `ctt-ilhas`. `entregue`, `anulada` e `reembolsada`
são finais. As outras regras são as da Franja Kids:
- um pagamento atrasado nunca rebaixa um estado;
- um pagamento numa encomenda anulada não a põe paga: avisa só a loja;
- anular uma pendente fecha a página da Stripe, ou cancela a referência Multibanco.

## 5. O que o painel usa (`Authorization: Bearer <PAINEL_SEGREDO>`; sem ele, 401; sem CORS)

São as rotas da Franja Kids (§5 de lá), sem as dos cupões nem as dos avisos:
- `GET /painel/saude` → `{ ok, stripe, webhook, email, loja, catalogo }`;
- `GET /painel/encomendas?estado=&desde=&ate=&q=&pagina=` → `{ encomendas: [resumo…], pagina, paginas, total }`.
  - Vêm as mais recentes primeiro.
  - O resumo leva: `encomenda`, `estado`, `entrega`, `pagamento`, `total_cents`, `cliente.nome`, `cliente.telefone`,
    `criada_em`, `actualizada_em`, `linhas: [{ nome, qtd, produto? }]` e `linhas_a_mais`. O `produto` é o slug, e falta
    nas encomendas de antes de 25 dez 2026.
  - O `q` procura no id, no nome, no email e no telefone, sem acentos nem maiúsculas.
- `GET /painel/encomendas/<id>` → a encomenda inteira;
- `GET /painel/exportar?cursor=` → `{ encomendas: [inteiras…], cursor }`: todas, para o ficheiro que a loja descarrega no painel;
  - Vêm 40 de cada vez, pela ordem do número, cada uma como está nesse momento. Pede-se outra vez com o `cursor` que veio,
    até ele vir `null`.
  - Se uma não se conseguir ler, falha o pedido inteiro: não sai um ficheiro com encomendas a menos.
  - A lista do KV atrasa-se até um minuto, e uma encomenda acabada de fazer pode ainda não vir.
- `POST /painel/encomendas/<id>/estado` `{ estado, nota?, por, avisar? }` → a encomenda depois de mudar.
  - Manda ao cliente o email que a transição pede (§6). Com `avisar: false`, não manda.
  - Se a encomenda mudou entretanto, responde 409 «A encomenda mudou entretanto: está «…».».
- `POST /painel/encomendas/<id>/nota` `{ texto, por }`;
- `POST /painel/encomendas/<id>/reembolso` `{ por }`: pede o reembolso à Stripe. O estado muda no webhook.
  - Se a Stripe recusar, responde 409 com a razão, e pode pedir-se outra vez.
  - Um reembolso que falha depois de pedido (`refund.failed`: o banco recusou-o, ou o saldo não chegou) não muda o
    estado. Fica em `stripe.reembolsos_falhados` (`[{ id, valor_cents, em, razao }]`) e no histórico, avisa a loja, e o
    `stripe.reembolso` passa a `estado: "failed"`: o painel deixa de o dar como pedido.

## 6. Emails (pela Cloudflare, o binding `EMAIL`)

- **O que levam:** texto e HTML com os mesmos factos, em português de Portugal, curtos.
  - No topo, o logótipo da loja (`LOGO_URL`, um PNG em `assets/marca/logo-email.png`; o Outlook não mostra WebP nem
    SVG). As cores são as do site (`assets/css/a.css`): vinho `#6b1f2c` e creme `#f7f1e9`.
  - O tratamento é o do site: a Joyce fala na primeira pessoa e trata o cliente por você («Combino consigo…»,
    «Qualquer dúvida, responda a este email.»). Nunca «nós».
- **Ao cliente:**
  - «Encomenda paga»: os artigos com as escolhas, o total, a entrega e o prazo do `loja.json`. Leva também a livre
    resolução numa frase, sem empurrar a desistência: 14 dias para o que não é personalizado, e as velas
    personalizadas não têm devolução por desistência. Termina com uma ligação para os Termos e com
    «Vendido por <empresa.nome>, NIF <empresa.nif>».
  - «Falta pagar»: a referência Multibanco. Manda-se uma vez, com um travão de emails por endereço.
  - «Enviada», com a nota do registo.
  - «Pronta», só para a entrega em mão e a recolha: «Combino consigo o dia e a hora por WhatsApp».
  - «Reembolso feito» e «Encomenda anulada».
- **À loja** (`STORE_EMAIL`, ou `empresa.email` do `loja.json`):
  - «Encomenda paga»: tudo o que é preciso para a fazer. São os artigos com o texto, a cor, o aroma e as observações,
    e o cliente com o nome, o telefone e o email (que se tocam), a morada e o NIF.
  - Os avisos raros: o pagamento depois de anulada, o reembolso feito, e o que falhou (a loja tem de o devolver de outra
    forma).
- **Endereços:**
  - o remetente é «Chama & Calma» <encomendas@chamaecalma.pt>;
  - nos emails ao cliente, o «Responder para» é o email da loja;
  - nos emails à loja, o «Responder para» é o cliente. A caixa da loja é um Gmail, de outro domínio, por isso a regra
    SPOOF_REPLYTO não se aplica.

## 7. Vars e segredos

**Vars:**
- `SITE_URL`: `https://chamaecalma.pt`; no de ensaio, `http://127.0.0.1:8985`.
- `CATALOGO_URL`: no de ensaio, `https://chamaecalma.pt/loja.json`.
- `ALLOWED_ORIGINS`.
- `LOGO_URL`.
- `STORE_EMAIL`: `chamaecalma@gmail.com`.
- `FROM_EMAIL`: `encomendas@chamaecalma.pt`.
- `STRIPE_API_VERSION`: a da Franja Kids.

**Segredos:** `STRIPE_SECRET_KEY` (uma chave restrita), `STRIPE_WEBHOOK_SECRET` e `PAINEL_SEGREDO`. Nunca ficam no
repositório: passam pelo stdin a partir de um ficheiro em `_cliente/segredos/`.

**Eventos do webhook:** os 7 da Franja Kids, que são `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`,
`payment_intent.requires_action`, `charge.refunded` e `refund.failed`.
