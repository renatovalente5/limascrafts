/* O `cloudflare:workers` EM NODE, para a bateria (dono: fase 0).
 *
 * As classes dos Durable Objects (src/objecto-*.js) importam `DurableObject`
 * de `cloudflare:workers`, que só existe dentro do Worker. Importar ESTE
 * ficheiro primeiro ensina o Node a resolver esse nome para um duplo com a
 * mesma forma (`this.ctx`, `this.env`), e a partir daí src/index.js e as
 * classes carregam em Node:
 *
 *   import './lib/duplo-cloudflare.mjs';                  // primeiro
 *   const { default: worker } = await import('../src/index.js');   // depois, dinâmico
 *
 * (Um `import` estático do src seria resolvido antes de o duplo estar
 * registado; por isso o do src tem de ser dinâmico.) */
import { register } from 'node:module';

const DUPLO = `
export class DurableObject {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
}
export class WorkerEntrypoint {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
}
export const env = {};
`;

const GANCHOS = `
const DUPLO = ${JSON.stringify(DUPLO)};
export async function resolve(especificador, contexto, seguinte) {
  if (especificador === 'cloudflare:workers') return { url: 'data:text/javascript,' + encodeURIComponent(DUPLO), shortCircuit: true };
  return seguinte(especificador, contexto);
}
`;

register(`data:text/javascript,${encodeURIComponent(GANCHOS)}`);
