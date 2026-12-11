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
refletir uma mudança), `verEncomenda(id)` (a encomenda de agora, sem a `chave`), `mudarEstado(id, { estado, de, nota, por })`
(pronta, enviada, entregue ou anulada; o `de` é o estado que o ecrã mostrou, e o email ao cliente sai daqui) e
`reembolsar(id, { por })` (pede à Stripe o que falta devolver; só o webhook põe a encomenda «reembolsada»). Está tudo
no `loja.js` e no `painel.js`.

## Publicar

Uma publicação a sério, os segredos (`wrangler secret`) e a criação dos KV (`id = "POR-CRIAR"` no `wrangler.toml`) só
acontecem nas tarefas de publicação, com o «sim» expresso do dono do projeto. Nada disto se faz a partir daqui.

**O painel usa este Worker pela ligação de serviço `ENCOMENDAS`** (um `[[services]]` → `limascrafts-encomendas`,
entrada `Loja`, que o `scripts/test-config.mjs` do painel confere): para as reservas e para as encomendas. Por isso este
Worker publica-se antes do painel: o wrangler recusa publicar um service binding para um Worker que ainda não existe, e
um painel novo chama métodos da `Loja` que só a versão nova deste Worker tem.
