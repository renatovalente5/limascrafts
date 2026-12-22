/* O RESUMO PARA O PAINEL DA R-DIGITAL (r-digital-painel): quanto entrou em cada dia, e nada de quem comprou.
 * Só outro Worker da mesma conta lhe chega, por uma ligação de serviço com `entrypoint = "Resumo"`: da internet não se vê.
 * O que é igual em todas as lojas está no resumo-comum.js; aqui só o que é desta. */
import { chavesDe, daStripe, deTeste, totaisDasEncomendas, visitasPorDia } from './resumo-comum.js';
import { lerEncomenda } from './encomenda.js';

/* Nesta loja os metadados dizem `criada`, e não `criada_em`. */
async function* chaves(kv) {
  for await (const k of chavesDe(kv)) yield { name: k.name, metadata: k.metadata && { ...k.metadata, criada_em: k.metadata.criada } };
}

export const Resumo = {
  // Os três argumentos têm de cá estar, mesmo sem uso: é pelo número deles que o Worker sabe que há de dar o env.
  async totais(janela, env, ctx) {
    return totaisDasEncomendas(janela, {
      listar: () => chaves(env.ORDERS),
      ler: (id) => lerEncomenda(env, id),
      reduzir: (enc) => (deTeste(enc.id, enc, env) ? null : daStripe(enc, { criada: enc.criada, total: enc.total })),
      visitas: (j) => visitasPorDia(env.VISITAS, j),
    });
  },
};
