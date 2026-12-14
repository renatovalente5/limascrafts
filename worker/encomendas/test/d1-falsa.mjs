/* Uma D1 de faz-de-conta para os testes das visitas: por baixo, o SQLite do próprio Node (node:sqlite, em memória), com as
   migrações de verdade (migracoes/*.sql), para o SQL do Worker correr como lá. Tem a API que o Worker usa:
   prepare(sql).bind(...valores) e .run() / .all() / .first(coluna?), batch([declarações]) e exec(sql). As linhas saem
   como objetos simples (o node:sqlite dá-as sem protótipo). Como a D1, recusa valores `undefined`.

   `falhar = true` faz cada pedido atirar (a D1 em baixo); `pedidos` conta os pedidos (um batch é um só); `linhas()` dá
   a tabela das visitas toda, por ordem; `semear(linhas)` escreve linhas diretamente (sem passar pelo Worker). */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRACOES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'migracoes');

export function d1Falsa() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(MIGRACOES).filter((n) => n.endsWith('.sql')).sort()) db.exec(fs.readFileSync(path.join(MIGRACOES, f), 'utf8'));

  const d1 = { sqlite: db, falhar: false, pedidos: 0 };
  const simples = (linhas) => linhas.map((l) => ({ ...l }));
  /* O all() do node:sqlite também corre as escritas (e dá []); o run() dá quantas linhas mudaram. */
  const executar = (sql, valores, modo = 'all') => {
    if (valores.some((v) => v === undefined)) throw new TypeError("D1_TYPE_ERROR: Type 'undefined' not supported");
    const st = db.prepare(sql);
    if (modo === 'run') {
      const r = st.run(...valores);
      return { success: true, results: [], meta: { changes: Number(r.changes) } };
    }
    return { success: true, results: simples(st.all(...valores)), meta: {} };
  };
  const pedido = () => {
    d1.pedidos += 1;
    if (d1.falhar) throw new Error('D1_ERROR: a base de faz-de-conta está em baixo');
  };
  const declaracao = (sql, valores = []) => ({
    sql,
    valores,
    bind(...v) { return declaracao(sql, v); },
    async run() { pedido(); return executar(sql, valores, 'run'); },
    async all() { pedido(); return executar(sql, valores); },
    async first(coluna) {
      pedido();
      const [l] = executar(sql, valores).results;
      if (l === undefined) return null;
      return coluna === undefined ? l : l[coluna];
    },
  });

  d1.prepare = (sql) => declaracao(sql);
  /* Como na D1: tudo numa transação, e os resultados pela mesma ordem. */
  d1.batch = async (lista) => {
    pedido();
    db.exec('BEGIN');
    try {
      const r = lista.map((d) => executar(d.sql, d.valores));
      db.exec('COMMIT');
      return r;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
  d1.exec = async (sql) => { pedido(); db.exec(sql); return { count: 1 }; };

  d1.linhas = () => simples(db.prepare('SELECT * FROM visitas ORDER BY dia, caminho, origem, pais').all());
  d1.semear = (linhas) => {
    const st = db.prepare('INSERT INTO visitas (dia, caminho, origem, pais, paginas, visitas) VALUES (?, ?, ?, ?, ?, ?)');
    for (const l of linhas) st.run(l.dia, l.caminho, l.origem, l.pais, l.paginas, l.visitas);
  };
  return d1;
}
