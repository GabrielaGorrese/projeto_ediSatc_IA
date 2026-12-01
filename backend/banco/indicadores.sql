-- Dados para os indicadores do Dashboard interno.
--   * motivo de descarte de editais na triagem e de arquivamento de projetos;
--   * último acesso dos usuários (login, notificações, abertura de editais);
--   * visualizações de editais (uma por usuário/edital a cada 30 min).
--
-- Idempotente: pode ser executado quantas vezes for preciso.

ALTER TABLE editais  ADD COLUMN IF NOT EXISTS motivo_descarte     TEXT;
ALTER TABLE projetos ADD COLUMN IF NOT EXISTS motivo_arquivamento TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultimo_acesso       TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS edital_visualizacoes (
    id          SERIAL PRIMARY KEY,
    edital_id   INTEGER NOT NULL REFERENCES editais (id) ON DELETE CASCADE,
    usuario_id  INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visualizacoes_edital  ON edital_visualizacoes (edital_id);
CREATE INDEX IF NOT EXISTS idx_visualizacoes_usuario ON edital_visualizacoes (usuario_id, edital_id, criado_em DESC);
