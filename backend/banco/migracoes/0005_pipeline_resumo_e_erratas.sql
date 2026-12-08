-- 0005 - Pipeline: falhas de resumo, erratas e execuções.
--
-- * editais.resumo_status / resumo_erro / resumo_tentativas: um edital cujo resumo
--   por IA falhou (download, PDF ilegível, erro da IA) fica marcado como 'falhou',
--   com o motivo visível para o gerente. O pipeline tenta de novo nas próximas
--   execuções (até 3 tentativas) e o gerente pode pedir uma nova tentativa.
--     'ok'     -> resumo gerado (ou edital cadastrado à mão)
--     'falhou' -> sem resumo; resumo_erro explica o motivo
-- * edital_erratas: retificações/erratas publicadas para um edital (antes eram
--   detectadas e ignoradas, e podiam entrar como edital duplicado).
-- * pipeline_execucoes: histórico das buscas e trava que impede duas execuções
--   ao mesmo tempo (índice único parcial em status = 'executando').

ALTER TABLE editais ADD COLUMN IF NOT EXISTS resumo_status     VARCHAR(10) NOT NULL DEFAULT 'ok'
    CHECK (resumo_status IN ('ok', 'falhou'));
ALTER TABLE editais ADD COLUMN IF NOT EXISTS resumo_erro       TEXT;
ALTER TABLE editais ADD COLUMN IF NOT EXISTS resumo_tentativas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE editais ADD COLUMN IF NOT EXISTS resumo_avisos     JSONB;

-- editais já gravados com o erro da IA no lugar do resumo
UPDATE editais
SET resumo_status = 'falhou',
    resumo_erro = resumo_completo ->> 'erro',
    resumo_tentativas = 1
WHERE resumo_completo ? 'erro';

CREATE INDEX IF NOT EXISTS idx_editais_resumo_falhou ON editais (id) WHERE resumo_status = 'falhou';

CREATE TABLE IF NOT EXISTS edital_erratas (
    id            SERIAL PRIMARY KEY,
    edital_id     INTEGER     NOT NULL REFERENCES editais (id) ON DELETE CASCADE,
    titulo        TEXT        NOT NULL,
    link          TEXT        NOT NULL,
    detectada_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_edital_errata UNIQUE (edital_id, link)
);

CREATE INDEX IF NOT EXISTS idx_edital_erratas_link ON edital_erratas (link);

CREATE TABLE IF NOT EXISTS pipeline_execucoes (
    id            SERIAL PRIMARY KEY,
    tipo          VARCHAR(20) NOT NULL CHECK (tipo IN ('busca', 'reprocessamento')),
    fontes        TEXT[]      NOT NULL DEFAULT '{}',
    edital_id     INTEGER     REFERENCES editais (id) ON DELETE SET NULL,
    iniciado_por  INTEGER     REFERENCES usuarios (id) ON DELETE SET NULL,
    status        VARCHAR(20) NOT NULL DEFAULT 'executando'
                  CHECK (status IN ('executando', 'concluido', 'alerta', 'falhou', 'interrompido')),
    mensagem      TEXT,
    detalhes      JSONB,
    iniciado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    concluido_em  TIMESTAMPTZ
);

-- no máximo uma execução em andamento
CREATE UNIQUE INDEX IF NOT EXISTS uq_pipeline_uma_execucao
    ON pipeline_execucoes ((TRUE)) WHERE status = 'executando';
CREATE INDEX IF NOT EXISTS idx_pipeline_execucoes_recentes ON pipeline_execucoes (iniciado_em DESC);
