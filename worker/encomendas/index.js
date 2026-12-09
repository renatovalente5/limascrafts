/* O Worker das encomendas da Limas'Crafts. Por agora só o esqueleto: as rotas vêm nas tarefas seguintes. */
import { DurableObject } from 'cloudflare:workers';
import { json } from './http.js';

/* Duas classes vazias, só para o wrangler aceitar as ligações: as Tarefas 5 (LivroDasReservas) e 6 (Encomenda) substituem-nas. */
export class Encomenda extends DurableObject {}
export class LivroDasReservas extends DurableObject {}

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return json({ ok: true, servico: 'limascrafts-encomendas' });
    return json({ erro: 'Não encontrado.' }, 404);
  },
};
