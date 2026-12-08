-- 0004 - Vínculos dos projetos com usuários.
--
-- * coordenador_id: o coordenador passa a ser um usuário (antes só o nome, em
--   texto, e o vínculo se perdia se a pessoa mudasse de nome). A coluna
--   "coordenador" continua guardando o nome usado no cadastro, exibido apenas
--   se o usuário for removido ou em projetos antigos sem correspondência.
--   Projetos existentes são ligados pelo nome quando há exatamente um usuário
--   com aquele nome.
-- * usuario_id: removida. Guardava o mesmo que solicitante_id, e cada parte do
--   código usava uma das duas.

ALTER TABLE projetos
    ADD COLUMN IF NOT EXISTS coordenador_id INTEGER REFERENCES usuarios (id) ON DELETE SET NULL;

UPDATE projetos p
SET coordenador_id = u.id
FROM usuarios u
WHERE p.coordenador_id IS NULL
  AND lower(trim(u.nome)) = lower(trim(p.coordenador))
  AND (SELECT COUNT(*) FROM usuarios u2 WHERE lower(trim(u2.nome)) = lower(trim(p.coordenador))) = 1;

CREATE INDEX IF NOT EXISTS idx_projetos_coordenador ON projetos (coordenador_id);

ALTER TABLE projetos DROP COLUMN IF EXISTS usuario_id;
