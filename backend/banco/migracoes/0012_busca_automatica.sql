-- 0012 - Busca automática de editais.
--
-- pipeline_execucoes.automatica: a busca foi disparada pelo agendador da API
-- (uma vez por dia, no horário de BUSCA_AUTOMATICA_HORARIO), e não por um
-- gerente. O agendador usa a coluna para saber se a busca do dia já rodou.

ALTER TABLE pipeline_execucoes ADD COLUMN IF NOT EXISTS automatica BOOLEAN NOT NULL DEFAULT FALSE;
