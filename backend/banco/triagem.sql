-- Triagem de editais.
-- Editais novos (scraping + resumo de IA) entram com em_triagem = TRUE e só
-- aparecem para GERENTES, na página de triagem, até serem aceitos ou descartados:
--   aceito     -> em_triagem = FALSE, isarquivado = FALSE (lista normal de editais)
--   descartado -> em_triagem = FALSE, isarquivado = TRUE  (aba Arquivados da triagem)
--   desarquivado -> volta para em_triagem = TRUE (aba Pendentes)
--
-- Idempotente: pode ser executado quantas vezes for preciso. Editais que já
-- existiam antes da triagem ficam com em_triagem = FALSE (continuam visíveis).

ALTER TABLE editais ADD COLUMN IF NOT EXISTS isarquivado BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE editais ADD COLUMN IF NOT EXISTS em_triagem  BOOLEAN NOT NULL DEFAULT FALSE;

-- Arquivos extras anexados pelos gerentes a um edital.
CREATE TABLE IF NOT EXISTS edital_arquivos (
    id              SERIAL PRIMARY KEY,
    edital_id       INTEGER NOT NULL REFERENCES editais(id) ON DELETE CASCADE,
    nome_arquivo    VARCHAR(255) NOT NULL,
    caminho_arquivo TEXT NOT NULL,
    tamanho_bytes   INTEGER,
    enviado_em      TIMESTAMP DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_edital_arquivos_edital ON edital_arquivos(edital_id);
