-- Notificações de editais (novos na triagem e aceitos na área de interesse).
-- Idempotente: pode ser executado quantas vezes for preciso.
--   tipo          -> 'editais_triagem' (agrupável), 'edital_area' ou NULL (notificações de projetos)
--   link          -> página aberta ao clicar na notificação
--   quantidade    -> quantos editais estão agrupados numa notificação 'editais_triagem'
--   atualizado_em -> última vez que a notificação mudou (agrupamento); usada na ordenação

ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS tipo VARCHAR(30);
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS link TEXT;
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS quantidade INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS edital_id INTEGER REFERENCES editais (id) ON DELETE CASCADE;
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMPTZ;
UPDATE notificacoes SET atualizado_em = criado_em WHERE atualizado_em IS NULL;
ALTER TABLE notificacoes ALTER COLUMN atualizado_em SET DEFAULT now();
ALTER TABLE notificacoes ALTER COLUMN atualizado_em SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notificacoes_agrupamento
    ON notificacoes (usuario_id, tipo, criado_em DESC) WHERE NOT lida;
