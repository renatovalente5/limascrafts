/* O Worker das encomendas da Limas'Crafts. Por agora só o esqueleto: as rotas vêm nas tarefas seguintes. */
import { json } from './http.js';
import { LivroDasReservas } from './livro.js';
import { Encomenda } from './objecto.js';

export { LivroDasReservas, Encomenda };

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return json({ ok: true, servico: 'limascrafts-encomendas' });
    return json({ erro: 'Não encontrado.' }, 404);
  },
};
