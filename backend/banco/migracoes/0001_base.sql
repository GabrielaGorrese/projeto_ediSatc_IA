-- 0001 - Estrutura base do banco.
--
-- Reúne o antigo schema.sql e as migrações soltas que existiam antes do
-- versionamento (triagem, projetos, notificacoes, prazos, indicadores, sessoes).
-- Tudo aqui é idempotente: num banco que já existia, nada muda; num banco vazio,
-- cria a estrutura que as migrações seguintes esperam encontrar.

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
-- (antigo triagem.sql)
-- =====================================================================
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


-- =====================================================================
-- (antigo projetos.sql)
-- =====================================================================
-- Campos extras do cadastro de projetos.
-- Idempotente: pode ser executado quantas vezes for preciso. Projetos que já
-- existiam ficam com repasse_recurso NULL e listas vazias.
--   repasse_recurso  -> 'CNPJ_SATC' (para o CNPJ da SATC) ou 'CPF_COORDENADOR'
--   ods              -> números (1 a 17) dos Objetivos de Desenvolvimento Sustentável da ONU, até 3
--   areas_interesse  -> mesmas áreas usadas nos usuários e editais, até 3

ALTER TABLE projetos ADD COLUMN IF NOT EXISTS repasse_recurso VARCHAR(20)
    CHECK (repasse_recurso IN ('CNPJ_SATC', 'CPF_COORDENADOR'));
ALTER TABLE projetos ADD COLUMN IF NOT EXISTS ods INTEGER[] NOT NULL DEFAULT '{}';
ALTER TABLE projetos ADD COLUMN IF NOT EXISTS areas_interesse TEXT[] NOT NULL DEFAULT '{}';


-- =====================================================================
-- (antigo notificacoes.sql)
-- =====================================================================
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


-- =====================================================================
-- (antigo prazos.sql)
-- =====================================================================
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


-- =====================================================================
-- (antigo indicadores.sql)
-- =====================================================================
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


-- =====================================================================
-- (antigo sessoes.sql)
-- =====================================================================
-- Sessões de login. O token só existe no navegador do usuário; aqui fica
-- apenas o hash SHA-256 dele, para que um vazamento do banco não dê acesso.
--
-- Idempotente: pode ser executado quantas vezes for preciso.

CREATE TABLE IF NOT EXISTS sessoes (
    id          SERIAL PRIMARY KEY,
    usuario_id  INTEGER     NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    token_hash  CHAR(64)    NOT NULL UNIQUE,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expira_em   TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessoes_usuario ON sessoes (usuario_id);
CREATE INDEX IF NOT EXISTS idx_sessoes_expira  ON sessoes (expira_em);
