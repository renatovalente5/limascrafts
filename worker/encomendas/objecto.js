import { DurableObject } from 'cloudflare:workers';
import { chaveKV, metadadosDe, TTL_ENCOMENDA } from './encomenda.js';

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

export async function pedirAoObjecto(env, binding, nome, corpo) {
  const r = await objecto(env, binding, nome).fetch('https://objecto.interno/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`o objeto ${binding} respondeu ${r.status}`);
  return r.json();
}

/* A cópia no KV de uma versão da encomenda (com os metadados da lista). */
export async function espelhar(env, enc) {
  await env.ORDERS.put(chaveKV(enc.id), JSON.stringify(enc), { expirationTtl: TTL_ENCOMENDA, metadata: metadadosDe(enc) });
}

/* ENCOMENDA: um objeto por encomenda (o nome é o id, na jurisdição da UE). A verdade é dele, e lê-se sempre a de agora.
   Cada escrita leva a versão que leu (`versao`); se outra passou entretanto, o objeto recusa (conflito) e quem escreve
   volta a ler e a fazer (encomenda.js, alterarEncomenda). O KV fica com uma cópia de cada versão, escrita AQUI DENTRO e
   pela ordem das versões. Apaga-se sozinho TTL_ENCOMENDA depois da última escrita (400 dias, como o KV). */
export class Encomenda extends DurableObject {
  async fetch(request) {
    let corpo;
    try { corpo = await request.json(); } catch { return json({ erro: 'pedido' }, 400); }
    const s = this.ctx.storage;
    if (corpo.op === 'ler') return json({ enc: (await s.get('enc')) ?? null });
    if (corpo.op !== 'gravar' || !corpo.enc || typeof corpo.enc !== 'object') return json({ erro: 'operação' }, 400);
    /* Conferir a versão, gravar e copiar para o KV são um passo só: nenhum outro pedido entra a meio (sem isto, a cópia
       de uma versão antiga podia chegar ao KV depois da nova). */
    let resposta;
    await this.ctx.blockConcurrencyWhile(async () => {
      const actual = (await s.get('enc')) ?? null;
      const agora = actual ? Number(actual.versao) || 0 : 0;
      if ((Number(corpo.versao) || 0) !== agora) { resposta = { conflito: true, enc: actual }; return; }
      const novo = { ...corpo.enc, versao: agora + 1 };
      await s.put('enc', novo);
      await s.setAlarm(Date.now() + TTL_ENCOMENDA * 1000);
      let kv = true;
      try { await espelhar(this.env, novo); } catch (e) { kv = false; console.error('CÓPIA NO KV POR GRAVAR', novo.id, e.message); }
      resposta = { enc: novo, kv };
    });
    return json(resposta);
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
