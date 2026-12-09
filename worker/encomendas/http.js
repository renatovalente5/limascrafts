/* Os utilitários HTTP comuns às rotas (os da Chama & Calma): a resposta JSON (sempre sem cache) e a
   leitura de um corpo JSON com teto de tamanho (nos bytes lidos, não só no Content-Length). */

/* 64 KiB: cada linha do cesto pode levar um texto (até 60 caracteres no loja.json) e observações
   (até 300; uma letra acentuada são 2 bytes), e um cesto de 50 linhas assim passa dos 30 KiB.
   Acima de 64 KiB já não é uma encomenda. */
export const MAX_CORPO_BYTES = 64 * 1024;

export function json(dados, status = 200, extra = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

/* O corpo como texto, ou null se passar de `max` bytes. Lê aos blocos e pára (cancela) ao passar do limite: um corpo
   sem Content-Length (ou com um que mente) não se lê até ao fim para só depois se recusar. */
export async function lerTextoComLimite(request, max = MAX_CORPO_BYTES) {
  if (parseInt(request.headers.get('Content-Length') || '0', 10) > max) return null;
  if (!request.body) return '';
  const leitor = request.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { leitor.cancel().catch(() => {}); return null; }   // sem await: numa cópia (clone) o cancel só acaba quando a outra metade também for cancelada
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let em = 0;
  for (const p of partes) { todo.set(p, em); em += p.byteLength; }
  return new TextDecoder().decode(todo);
}

/* O corpo como JSON, ou um erro já em forma de resposta ({ corpo } | { resposta }). */
export async function lerCorpoJson(request, cors = {}) {
  const bruto = await lerTextoComLimite(request);
  if (bruto === null) return { resposta: json({ erro: 'Pedido demasiado grande.' }, 413, cors) };
  try {
    const corpo = JSON.parse(bruto);
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return { resposta: json({ erro: 'Pedido inválido.' }, 400, cors) };
    return { corpo };
  } catch {
    return { resposta: json({ erro: 'Pedido inválido.' }, 400, cors) };
  }
}
