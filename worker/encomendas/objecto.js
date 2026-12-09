/* O objeto durável de um nome, na jurisdição da UE (os dados pessoais ficam na UE). O workerd local (o wrangler dev)
   não tem jurisdições: só aí (ENCOMENDAS_LOCAL=1, nunca no wrangler.toml) vai sem ela. Em produção, uma recusa
   rebenta: nunca cai para fora da UE. */
export function objecto(env, binding, nome) {
  const ns = env[binding];
  if (!ns) throw new Error(`sem a ligação ${binding}`);
  let eu;
  try {
    eu = ns.jurisdiction('eu');
  } catch (e) {
    if (env.ENCOMENDAS_LOCAL !== '1') throw e;
    return ns.get(ns.idFromName(nome));
  }
  return eu.get(eu.idFromName(nome));
}

/* O livro das reservas: um só para a loja inteira. Vive aqui (e não no livro.js) para o alarme do livro poder importar
   o módulo dos webhooks sem um ciclo de imports. */
export const livroDe = (env) => objecto(env, 'STOCK', 'loja');
