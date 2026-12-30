# chama-e-calma-encomendas — o Worker das encomendas da Chama & Calma

O contrato (as rotas, a forma da encomenda, os estados, os emails, as vars) está em
[`docs/ENCOMENDAS.md`](../../docs/ENCOMENDAS.md). Este Worker segue-o; o que o contrato não dizia está nas
[Decisões](#decisões). A base é o Worker da Franja Kids (`~/Websites/franjakids/worker/encomendas/`), sem as línguas,
os cupões, os avisos de stock, o modo «encomenda» e as contas de cliente.

**Ainda não publicado.**

## O que faz

- `POST /checkout`: refaz as contas com o `loja.json` publicado (`SITE_URL/loja.json`, ou `CATALOGO_URL`; só a
  `versao: 1`, senão 503) e com `src/lib/contas.mjs` (as contas do site, importadas), confere o cliente e cada linha,
  compara o total com o que o site mostrou (409 se mudou), reserva o código da primeira encomenda e abre a página da
  Stripe: em português, com o meio escolhido (MB WAY, Multibanco ou cartão), os portes numa linha à parte e o desconto
  num cupão de uma vez. Devolve `{ encomenda, chave, url, total_cents }`.
- `GET /encomenda?e=&c=` (ou `?s=<sessão>`): o que a página «obrigado» mostra, sem dados pessoais, e a referência
  Multibanco, se houver.
- `POST /encomenda/desistir`: o cliente fecha a encomenda por pagar; a página da Stripe fecha-se e o código fica livre.
- `POST /stripe/webhook`: os 7 eventos do contrato, com a assinatura conferida e a idempotência por evento. Um evento
  atrasado nunca rebaixa uma encomenda; pago depois de anulada só avisa a loja. Se um email falhar, responde 500 e a
  Stripe volta a entregar; só se repete o email que falhou.
- `/painel/…` (`Authorization: Bearer <PAINEL_SEGREDO>`): a saúde, a lista, a ficha, mudar o estado, as notas e o
  reembolso.

A verdade de cada encomenda está num objeto durável na UE, com escritas que conferem a versão; o KV `ORDERS` é a cópia
que serve a lista. Os emails vão pela Cloudflare (Email Sending, binding `EMAIL`).

Ficheiros: `index.js` (as rotas, o CORS, o travão, o checkout, o webhook), `validar.js`, `catalogo.js`, `encomenda.js`,
`objecto.js` (os objetos duráveis), `codigo.js` (o código da primeira encomenda), `stripe.js`, `email.js` +
`email-html.js`, `painel.js`, `http.js`. Sem dependências npm.

## Testar

```sh
cd ~/Websites/chama-e-calma/worker/encomendas && npm test
```

`node --test`, sem rede: a Stripe, o KV, os objetos e o email são de faz-de-conta. O catálogo dos testes é o
`_site/loja.json` do build, se existir e for a `versao: 1`; senão, a cópia congelada `test/loja.json` (os produtos de
7 dez 2026, com uma empresa inventada). `LOJA_PUBLICADA=/nao/existe npm test` corre como no CI, só com a cópia
congelada. O script lista os ficheiros (`test/*.test.mjs`) porque o Node 22 não aceita a pasta.

O `test/configuracao.test.mjs` confere o `wrangler.toml`; entre outras coisas, que os emails «à loja» do ensaio vão
para a caixa de testes e nunca para a da cliente.

## Publicar

O wrangler corre-se **sempre com `--config`**: sem ele, apanha a configuração de outro projeto numa pasta acima. Usa-se
o do painel. `--env=""` é a produção (sem ele, o wrangler avisa que há mais de um ambiente).

```sh
WR=~/Websites/chama-e-calma-painel/node_modules/.bin/wrangler
CFG=~/Websites/chama-e-calma/worker/encomendas/wrangler.toml
$WR deploy --dry-run --config $CFG --env="" --outdir /tmp/cc-encomendas   # o pacote (96 KiB), sem publicar
$WR deploy --config $CFG --env=""                                          # a produção
$WR deploy --config $CFG --env ensaio                                      # o ensaio
```

O pacote leva o `src/lib/contas.mjs` do site: publica-se de uma cópia em dia com o site publicado.

**O ensaio** é o mesmo Worker noutro nome, com outro KV e as chaves de teste da Stripe, para o site a correr no Mac
(`http://127.0.0.1:8985`), com o `loja.json` publicado. **Os emails «à loja» do ensaio vão para a caixa de testes, nunca
para a da cliente:** o ensaio tem `ENSAIO = "1"`, e com isso só escreve ao `STORE_EMAIL` dele, que é um segredo (o
repositório é público: o endereço não fica aqui). Sem esse segredo, o ensaio não manda email nenhum à loja; nunca cai no
`empresa.email` do `loja.json` publicado, que é a caixa da loja.

### Segredos

Nunca no repositório. Cada um passa pelo stdin a partir de um ficheiro em `_cliente/segredos/` (fora do git), em cada
ambiente:

```sh
S=~/Websites/chama-e-calma/_cliente/segredos
$WR secret put STRIPE_SECRET_KEY     --config $CFG --env=""     < $S/STRIPE_SECRET_KEY
$WR secret put STRIPE_WEBHOOK_SECRET --config $CFG --env=""     < $S/STRIPE_WEBHOOK_SECRET
$WR secret put PAINEL_SEGREDO        --config $CFG --env=""     < $S/PAINEL_SEGREDO
$WR secret put STRIPE_SECRET_KEY     --config $CFG --env ensaio < $S/STRIPE_SECRET_KEY_ENSAIO
$WR secret put STRIPE_WEBHOOK_SECRET --config $CFG --env ensaio < $S/STRIPE_WEBHOOK_SECRET_ENSAIO
$WR secret put STORE_EMAIL           --config $CFG --env ensaio < $S/EMAIL_ENSAIO   # a caixa de testes
```

- `STRIPE_SECRET_KEY`: uma chave restrita (`rk_live_…`; no ensaio, `rk_test_…`) com escrita em Checkout Sessions,
  Coupons, PaymentIntents (cancelar a referência de uma encomenda anulada) e Charges and Refunds (o reembolso pelo
  painel; só com leitura, o botão diz que a chave não deixa).
- `STRIPE_WEBHOOK_SECRET`: o `whsec_…` do endpoint `/stripe/webhook`.
- `PAINEL_SEGREDO`: o mesmo do Worker do painel. No ensaio é opcional (sem ele, `/painel` responde 503).

## O que falta para ligar

1. Stripe, na conta da loja e no modo de teste:
   - formas de pagamento só cartão (com Apple Pay e Google Pay), MB WAY e Multibanco;
   - os recibos e as instruções do Multibanco desligados (os emails são deste Worker) e a língua pt-PT;
   - a chave restrita e o webhook `/stripe/webhook` com os 7 eventos, numa versão `dahlia` (o Worker fixa
     `2026-07-29.dahlia`).
2. Os segredos acima, nos dois ambientes.
3. O Email Sending da Cloudflare para `chamaecalma.pt`, com o remetente `encomendas@chamaecalma.pt`.
4. O PNG do logótipo em `assets/marca/logo-email.png` no site (com uns 400 px de largura; mostra-se com 200).

## Decisões

O que o contrato não dizia, decidido pelo lado mais seguro:

- **O código da primeira encomenda:** um objeto por email canónico (minúsculas, sem «+etiqueta», o Gmail sem pontos).
  Só se reserva quando é o desconto do código que ganha. Num empate, ou se o desconto de quantidade for maior, não se
  reserva nem se recusa. Uma reserva presa é retomada se a encomenda dela fechou sem pagar, ou se nunca se gravou e já
  passaram 10 minutos. Uma página da Stripe aberta e esquecida segura o código até ~31 minutos. Pago depois de anulada
  não gasta o código.
- A página da Stripe expira em 30 minutos mais 60 s de folga (a Stripe recusa menos de 30).
- Sem emails em «falhou» e «expirou».
- O texto personalizado vai na descrição da linha da Stripe. As observações, o NIF, o telefone e a morada nunca vão
  para a Stripe.
- O telefone só aceita algarismos, «+» e espaços.
- `personalizado`: o produto é personalizado e não tem campo de texto, ou tem e o texto foi escrito.
- Nas escolhas, o texto vem primeiro; na Stripe, por último.
- Um erro do carrinho inteiro (não de uma linha) leva `campo: "linhas"`, sem `linha`.
- O travão do `/checkout` conta o IPv6 por /64.
- Um evento de uma sessão que não é a da encomenda: 200 «ignorado». Um evento sem encomenda: 409 até uma hora depois
  (a Stripe volta a tentar), depois 200.
- O resultado dos emails grava-se mesmo quando falham, para a reentrega repetir só o que falhou. Um reembolso total
  volta a mandar o email se ele tinha falhado.
- **Um reembolso que falha.** Logo ao pedir (sem saldo na Stripe, que com levantamentos diários acontece): 409 com a
  razão, e pode pedir-se outra vez. Depois de pedido (`refund.failed`, às vezes semanas mais tarde): a Stripe não o
  repete, o dinheiro fica com a loja, e é ela que o devolve de outra forma; o histórico, o painel e um email dizem-lho.
  O estado não anda para trás.
- O `GET /encomenda` não mostra a referência Multibanco quando a sessão já diz paga.
- A ligação `tel:` usa os algarismos como foram escritos (sem +351).
- A chave da Stripe confere-se antes de ler o `loja.json`.
- A encomenda leva, além do §4: `entrega_nome`, `prazo`, `empresa`, `termos.aceites_em`, `stripe.multibanco`,
  `stripe.reembolsado_cents`, `stripe.reembolso`, `stripe.reembolsos_recusados`, `stripe.reembolsos_falhados` e `avisos`.
