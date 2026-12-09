/* O Worker das encomendas da Limas'Crafts. Por agora só o esqueleto: as rotas vêm nas tarefas seguintes. */
import { DurableObject } from 'cloudflare:workers';
import { json } from './http.js';
import { LivroDasReservas } from './livro.js';

export { LivroDasReservas };

/* Uma classe vazia, só para o wrangler aceitar a ligação: a Tarefa 6 (Encomenda) substitui-a. */
export class Encomenda extends DurableObject {}

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return json({ ok: true, servico: 'limascrafts-encomendas' });
    return json({ erro: 'Não encontrado.' }, 404);
  },
};
