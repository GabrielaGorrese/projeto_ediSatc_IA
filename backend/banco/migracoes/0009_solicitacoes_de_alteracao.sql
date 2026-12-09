-- 0009 - Solicitações de alteração no lugar dos comentários.
--
-- O gerente não comenta mais: ele solicita alterações (mensagem + anexos). O
-- projeto passa para a situação 'alteracoes_solicitadas'; a equipe edita e
-- submete de novo (com mensagem opcional), e o projeto volta para 'pendente'
-- com um novo prazo de avaliação.
--
-- * Comentários e respostas antigos são apagados (com as notificações deles).
--   Os arquivos anexados ficam em api/uploads/historico/ e podem ser removidos.
-- * projeto_historico.tipo: 'evento' | 'solicitacao' | 'reenvio'.
-- * projeto_historico_anexos: vários anexos por solicitação/reenvio.
-- * projetos.submetido_em: última submissão; o prazo de 2 dias para avaliar
--   conta a partir dela (antes contava de criado_em).

DELETE FROM notificacoes WHERE tipo IN ('comentario', 'resposta');
DELETE FROM projeto_historico WHERE tipo IN ('comentario', 'resposta');

ALTER TABLE projeto_historico DROP CONSTRAINT IF EXISTS projeto_historico_tipo_check;
ALTER TABLE projeto_historico ADD CONSTRAINT projeto_historico_tipo_check
    CHECK (tipo IN ('evento', 'solicitacao', 'reenvio'));

ALTER TABLE projeto_historico DROP COLUMN IF EXISTS resposta_a_id;
ALTER TABLE projeto_historico DROP COLUMN IF EXISTS anexo_nome;
ALTER TABLE projeto_historico DROP COLUMN IF EXISTS anexo_caminho;
ALTER TABLE projeto_historico DROP COLUMN IF EXISTS anexo_tamanho;

CREATE TABLE IF NOT EXISTS projeto_historico_anexos (
    id               SERIAL PRIMARY KEY,
    historico_id     INTEGER NOT NULL REFERENCES projeto_historico (id) ON DELETE CASCADE,
    nome_arquivo     TEXT    NOT NULL,
    caminho_arquivo  TEXT    NOT NULL,
    tamanho_bytes    BIGINT,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_historico_anexos_item ON projeto_historico_anexos (historico_id);

ALTER TABLE projetos ADD COLUMN IF NOT EXISTS submetido_em TIMESTAMPTZ;
UPDATE projetos SET submetido_em = criado_em WHERE submetido_em IS NULL;
ALTER TABLE projetos ALTER COLUMN submetido_em SET DEFAULT now();
ALTER TABLE projetos ALTER COLUMN submetido_em SET NOT NULL;

DROP INDEX IF EXISTS idx_projetos_avaliacao_pendente;
CREATE INDEX IF NOT EXISTS idx_projetos_avaliacao_pendente
    ON projetos (submetido_em) WHERE status = 'pendente' AND NOT alerta_avaliacao_enviado;
