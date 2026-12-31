# Worker das encomendas da Limas'Crafts

Um Cloudflare Worker (sem dependências) que recebe as encomendas da loja, reserva as peças, abre o pagamento na Stripe,
confirma-o pelo webhook e manda os emails. Por agora é só o esqueleto: a configuração (`wrangler.toml`), as línguas
(`lingua.js`, `en.mjs`), a leitura do `loja.json` (`catalogo.js`) e os utilitários HTTP (`http.js`). As rotas, o livro das
reservas, a encomenda, a Stripe e os emails vêm nas tarefas seguintes do plano.

## Testes

```
cd worker/encomendas
npm test
```

Não há `npm install`: os testes correm só com o Node.

## Ensaio de compilação (não publica nada)

Da raiz do repositório, com o `wrangler` instalado no painel:

```
WR=${WEBSITES_DIR:-$HOME/Websites}/limascrafts-painel/node_modules/.bin/wrangler
$WR deploy --dry-run --config worker/encomendas/wrangler.toml --env="" --outdir worker/encomendas/.wrangler/dry-run
```

Para o ambiente de ensaio: `--env=ensaio --outdir worker/encomendas/.wrangler/dry-run-ensaio`. O aviso sobre o `STORE_EMAIL`
é esperado: no ensaio é um segredo e não está no ficheiro.

## A entrada `Loja` (o painel chama-a por RPC)

`reservasDe(ids)` e `anularPendentesDe(peca, cabem, por)` (as reservas). Para o ecrã «Encomendas» do painel:
`listarEncomendas({ estados, q, pagina })` (100 por página, só dos metadados do KV, que podem levar até um minuto a
refletir uma mudança), `verEncomenda(id)` (a encomenda de agora, sem a `chave`), `exportarEncomendas(cursor)` (todas, como na
ficha, 40 de cada vez, para o ficheiro do «Descarregar todas»; pede-se outra vez com o `cursor` que veio, até vir `null`; uma
que não se leia deita a parte abaixo, para nunca haver um ficheiro com encomendas a menos), `mudarEstado(id, { estado, de, nota, por })`
(pronta, enviada, entregue ou anulada; o `de` é o estado que o ecrã mostrou, e o email ao cliente sai daqui) e
`reembolsar(id, { por })` (pede à Stripe o que falta devolver; só o webhook põe a encomenda «reembolsada»). Está tudo
no `loja.js` e no `painel.js`. Para o ecrã «Visitas»: `visitas(dias)` (7, 30 ou 90; outro valor dá `null`), no
`visitas.js`.

**Um reembolso que falha.** Logo ao pedir (sem saldo na Stripe, por exemplo): o painel diz porquê, e pode pedir-se outra
vez. Depois de pedido (o evento `refund.failed`, às vezes dias mais tarde): a Stripe não o repete, e o dinheiro fica com a
Clarisa; o histórico, a ficha, a lista (`reembolso_falhou`, nos metadados) e um email dizem-lho, e o estado não muda. O
webhook da Stripe tem de ter os eventos todos da lista `EVENTOS` (`stripe.js`).

## As visitas do site (`POST /visita`)

As páginas do site a sério (o `<body>` com `data-contar`) mandam um `sendBeacon` por página carregada: `{ c, o }`, o
caminho e o nome do sítio de onde a pessoa veio (o do próprio site, se recarregou ou voltou atrás: não é outra visita; a
prova é o `scripts/test-visitas.mjs`). O Worker responde sempre 204 e conta depois da resposta
(`ctx.waitUntil`) na D1 `VISITAS` (base `limascrafts-visitas`): uma linha por dia de Lisboa, caminho, origem e país, com
as páginas vistas e as visitas (as que vieram de fora: quem vem do próprio site, do painel, do painel da R-Digital ou da
página de pagamento conta só a página). Sem cookies e sem IP: o IP é só a chave do travão `TRAVAO_VISITAS` (60 por
minuto) e não fica nos registos da Cloudflare. Para isso o `wrangler.toml` tem
`invocation_logs = false`: sem ele, guardava-se até 7 dias uma linha por pedido, com os cabeçalhos e o IP. Ficam as linhas
do código (`console.*`), que levam a rota e nunca os cabeçalhos. Os robôs, os pedidos inválidos e os travados não contam. A
tabela está em `migracoes/0001_visitas.sql`; os testes correm o SQL de verdade no SQLite do Node (`test/d1-falsa.mjs`).

## Publicar

Uma publicação a sério, os segredos (`wrangler secret`), a criação dos KV e das D1 (`id = "POR-CRIAR"` e
`database_id = "POR-CRIAR"` no `wrangler.toml`; a D1 das visitas do ensaio está assim) e as migrações da D1 na base a
sério (`$WR d1 migrations apply limascrafts-visitas --remote --config worker/encomendas/wrangler.toml --env=""`, antes de
publicar o Worker que conta) só acontecem nas tarefas de publicação, com o «sim» expresso do dono do projeto. Nada disto
se faz a partir daqui.

**O `loja.json` lê-se pela ligação de serviço `SITE`** (→ `limascrafts-site`, o Worker do site, na rota
`limascrafts.pt/*`): na mesma zona, um `fetch()` para o domínio do site nunca chega a um Worker de rota (iria à origem
dos registos A). Por isso o `limascrafts-site` tem de existir antes de se publicar este Worker. O ensaio não tem esta
ligação: lê o `loja.json` pelo `CATALOGO_URL`, a partir de outra zona.

**O painel usa este Worker pela ligação de serviço `ENCOMENDAS`** (um `[[services]]` → `limascrafts-encomendas`,
entrada `Loja`, que o `scripts/test-config.mjs` do painel confere): para as reservas e para as encomendas. Por isso este
Worker publica-se antes do painel: o wrangler recusa publicar um service binding para um Worker que ainda não existe, e
um painel novo chama métodos da `Loja` que só a versão nova deste Worker tem.
