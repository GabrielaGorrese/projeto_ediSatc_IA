-- 0013 - Registro dos editais excluídos.
--
-- Excluir um edital apaga a linha de editais. Sem um registro, a busca seguinte
-- encontrava a chamada de novo no site (se ainda aberta), tratava como nova e
-- gastava a IA para resumi-la outra vez. Aqui ficam os dados que o pipeline usa
-- para reconhecer o edital: PDF, página e título + organização.

CREATE TABLE IF NOT EXISTS editais_excluidos (
    id            SERIAL PRIMARY KEY,
    titulo        TEXT,
    organizacao   VARCHAR(255),
    pagina_link   TEXT,
    edital_link   TEXT,
    excluido_por  INTEGER REFERENCES usuarios (id) ON DELETE SET NULL,
    excluido_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_editais_excluidos_edital_link ON editais_excluidos (edital_link);
CREATE INDEX IF NOT EXISTS idx_editais_excluidos_pagina_link ON editais_excluidos (pagina_link);
