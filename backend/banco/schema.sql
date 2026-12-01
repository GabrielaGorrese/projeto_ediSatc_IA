-- ---------------------------------------------------------------------
-- usuarios
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
    id           SERIAL PRIMARY KEY,
    nome         VARCHAR(255),
    email        VARCHAR(255) NOT NULL UNIQUE,
    senha_hash   VARCHAR(255) NOT NULL,
    tag          TEXT[]       NOT NULL DEFAULT '{}',
    cargo        VARCHAR(50)  NOT NULL DEFAULT 'COLABORADOR',
    foto_perfil  TEXT,
    criado_em    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usuarios_nome ON usuarios (nome);

-- ---------------------------------------------------------------------
-- editais
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS editais (
    id                        SERIAL PRIMARY KEY,
    titulo                    TEXT NOT NULL,
    codigo                    VARCHAR(100),
    organizacao               VARCHAR(255),
    prazo_inicial             TEXT,
    prazo_final               TEXT,
    pagina_link               TEXT,
    edital_link               TEXT NOT NULL UNIQUE,   -- usado em ON CONFLICT(edital_link)
    resumo                    TEXT,
    objetivo_principal        TEXT,
    area_atuacao              TEXT,
    pesquisadores_necessarios JSONB,
    custos                    TEXT,
    bolsas                    TEXT,
    financiamento             TEXT,
    elegibilidade             TEXT,
    requisitos                TEXT,
    desclassificacao          TEXT,
    submissao                 TEXT,
    resumo_prazos             TEXT,
    tags                      JSONB,                  -- consultado com o operador ?|
    resumo_completo           JSONB,
    data_resumo               TIMESTAMPTZ,
    criado_em                 TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_editais_tags ON editais USING GIN (tags);

-- ---------------------------------------------------------------------
-- projetos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projetos (
    id                SERIAL PRIMARY KEY,
    nome              VARCHAR(255) NOT NULL,
    descricao         TEXT,
    solicitante_id    INTEGER      NOT NULL REFERENCES usuarios (id),
    coordenador       VARCHAR(255) NOT NULL,
    valor             NUMERIC(14, 2),
    previsao_inicio   DATE,
    previsao_termino  DATE,
    status            VARCHAR(30)  NOT NULL DEFAULT 'pendente',
    edital_id         INTEGER      NOT NULL REFERENCES editais (id) ON DELETE CASCADE,
    usuario_id        INTEGER      NOT NULL REFERENCES usuarios (id),
    criado_em         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projetos_edital      ON projetos (edital_id);
CREATE INDEX IF NOT EXISTS idx_projetos_usuario     ON projetos (usuario_id);
CREATE INDEX IF NOT EXISTS idx_projetos_solicitante ON projetos (solicitante_id);

-- ---------------------------------------------------------------------
-- projeto_membros
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projeto_membros (
    id          SERIAL PRIMARY KEY,
    projeto_id  INTEGER NOT NULL REFERENCES projetos (id) ON DELETE CASCADE,
    usuario_id  INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    nome        VARCHAR(255),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_projeto_membro UNIQUE (projeto_id, usuario_id)  -- usado em ON CONFLICT
);

CREATE INDEX IF NOT EXISTS idx_membros_usuario ON projeto_membros (usuario_id);

-- ---------------------------------------------------------------------
-- projeto_arquivos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projeto_arquivos (
    id               SERIAL PRIMARY KEY,
    projeto_id       INTEGER NOT NULL REFERENCES projetos (id) ON DELETE CASCADE,
    nome_arquivo     TEXT    NOT NULL,
    caminho_arquivo  TEXT    NOT NULL,
    tamanho_bytes    BIGINT,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_arquivos_projeto ON projeto_arquivos (projeto_id);

-- ---------------------------------------------------------------------
-- projeto_historico (eventos, comentarios e respostas)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projeto_historico (
    id             SERIAL PRIMARY KEY,
    projeto_id     INTEGER NOT NULL REFERENCES projetos (id) ON DELETE CASCADE,
    tipo           VARCHAR(20) NOT NULL
                   CHECK (tipo IN ('evento', 'comentario', 'resposta')),
    usuario_id     INTEGER REFERENCES usuarios (id) ON DELETE SET NULL,
    mensagem       TEXT NOT NULL,
    resposta_a_id  INTEGER REFERENCES projeto_historico (id) ON DELETE CASCADE,
    anexo_nome     TEXT,
    anexo_caminho  TEXT,
    anexo_tamanho  BIGINT,
    criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_historico_projeto ON projeto_historico (projeto_id, criado_em);
CREATE INDEX IF NOT EXISTS idx_historico_resposta ON projeto_historico (resposta_a_id);

-- ---------------------------------------------------------------------
-- notificacoes
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notificacoes (
    id          SERIAL PRIMARY KEY,
    usuario_id  INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    projeto_id  INTEGER REFERENCES projetos (id) ON DELETE CASCADE,
    mensagem    TEXT NOT NULL,
    lida        BOOLEAN NOT NULL DEFAULT FALSE,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_usuario ON notificacoes (usuario_id, criado_em DESC);

-- =====================================================================
-- RESET
-- =====================================================================
-- DROP TABLE IF EXISTS notificacoes, projeto_historico, projeto_arquivos,
--                     projeto_membros, projetos, editais, usuarios CASCADE;