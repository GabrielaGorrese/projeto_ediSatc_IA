-- Prazos internos.
-- Idempotente: pode ser executado quantas vezes for preciso.
--   editais.aceito_em -> quando o edital foi aceito na triagem. Colaboradores e
--       gerentes têm 15 dias a partir daí para submeter projetos.
--       Editais já aceitos antes desta migração começam a contar a partir dela.
--   projetos.alerta_avaliacao_enviado -> os gerentes já foram avisados de que o
--       prazo de 2 dias para avaliar este projeto pendente terminou.

ALTER TABLE editais ADD COLUMN IF NOT EXISTS aceito_em TIMESTAMPTZ;
UPDATE editais SET aceito_em = now()
    WHERE aceito_em IS NULL AND NOT em_triagem AND NOT isarquivado;

ALTER TABLE projetos ADD COLUMN IF NOT EXISTS alerta_avaliacao_enviado BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_projetos_avaliacao_pendente
    ON projetos (criado_em) WHERE status = 'pendente' AND NOT alerta_avaliacao_enviado;
