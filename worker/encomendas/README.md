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

## Publicar

Uma publicação a sério, os segredos (`wrangler secret`) e a criação dos KV (`id = "POR-CRIAR"` no `wrangler.toml`) só
acontecem nas tarefas de publicação, com o «sim» expresso do dono do projeto. Nada disto se faz a partir daqui.
