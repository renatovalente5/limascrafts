-- As visitas do site (o POST /visita do visitas.js): uma linha por dia de Lisboa, caminho, origem e país, sem IP.
-- `paginas`: cada página vista; `visitas`: as que vieram de fora do site (a navegação interna tem a origem '').
CREATE TABLE IF NOT EXISTS visitas (
  dia TEXT NOT NULL, caminho TEXT NOT NULL, origem TEXT NOT NULL, pais TEXT NOT NULL,
  paginas INTEGER NOT NULL DEFAULT 0, visitas INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, caminho, origem, pais)
) WITHOUT ROWID;
