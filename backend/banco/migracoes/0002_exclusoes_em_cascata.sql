-- 0002 - Exclusões em cascata garantidas.
--
-- Bancos criados com versões antigas do schema podem ter chaves estrangeiras sem
-- ON DELETE CASCADE (ex.: excluir um projeto com histórico dava erro). Aqui cada
-- chave estrangeira é recriada com a regra certa, seja qual for o nome antigo.
-- Assim, excluir um edital apaga os projetos dele, e excluir um projeto apaga
-- membros, arquivos, histórico e notificações, tudo pelo próprio banco.
-- (Os arquivos em disco são apagados pela API.)

CREATE FUNCTION pg_temp.garantir_fk(tabela text, coluna text, referencia text, acao text)
RETURNS void AS $$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.conrelid = tabela::regclass AND c.contype = 'f'
          AND array_length(c.conkey, 1) = 1 AND a.attname = coluna
    LOOP
        EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', tabela, r.conname);
    END LOOP;
    EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s ON DELETE %s',
        tabela, tabela || '_' || coluna || '_fkey', coluna, referencia, acao
    );
END
$$ LANGUAGE plpgsql;

SELECT pg_temp.garantir_fk('projetos',             'edital_id',     'editais (id)',           'CASCADE');
SELECT pg_temp.garantir_fk('projeto_membros',      'projeto_id',    'projetos (id)',          'CASCADE');
SELECT pg_temp.garantir_fk('projeto_membros',      'usuario_id',    'usuarios (id)',          'CASCADE');
SELECT pg_temp.garantir_fk('projeto_arquivos',     'projeto_id',    'projetos (id)',          'CASCADE');
SELECT pg_temp.garantir_fk('projeto_historico',    'projeto_id',    'projetos (id)',          'CASCADE');
SELECT pg_temp.garantir_fk('projeto_historico',    'resposta_a_id', 'projeto_historico (id)', 'CASCADE');
SELECT pg_temp.garantir_fk('projeto_historico',    'usuario_id',    'usuarios (id)',          'SET NULL');
SELECT pg_temp.garantir_fk('notificacoes',         'usuario_id',    'usuarios (id)',          'CASCADE');
SELECT pg_temp.garantir_fk('notificacoes',         'projeto_id',    'projetos (id)',          'CASCADE');
SELECT pg_temp.garantir_fk('notificacoes',         'edital_id',     'editais (id)',           'CASCADE');
SELECT pg_temp.garantir_fk('edital_arquivos',      'edital_id',     'editais (id)',           'CASCADE');
SELECT pg_temp.garantir_fk('edital_visualizacoes', 'edital_id',     'editais (id)',           'CASCADE');
SELECT pg_temp.garantir_fk('edital_visualizacoes', 'usuario_id',    'usuarios (id)',          'CASCADE');
SELECT pg_temp.garantir_fk('sessoes',              'usuario_id',    'usuarios (id)',          'CASCADE');

-- Um usuário aparece uma vez só na equipe de cada projeto (usado em ON CONFLICT).
DELETE FROM projeto_membros a
USING projeto_membros b
WHERE a.projeto_id = b.projeto_id AND a.usuario_id = b.usuario_id AND a.id > b.id;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'projeto_membros'::regclass AND contype = 'u'
          AND conkey::int[] = ARRAY[
              (SELECT attnum FROM pg_attribute WHERE attrelid = 'projeto_membros'::regclass AND attname = 'projeto_id'),
              (SELECT attnum FROM pg_attribute WHERE attrelid = 'projeto_membros'::regclass AND attname = 'usuario_id')
          ]::int[]
    ) THEN
        ALTER TABLE projeto_membros ADD CONSTRAINT uq_projeto_membro UNIQUE (projeto_id, usuario_id);
    END IF;
END
$$;
