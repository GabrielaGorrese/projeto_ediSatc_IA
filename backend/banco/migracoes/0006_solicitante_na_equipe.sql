-- 0006 - O solicitante faz parte da equipe do projeto.
--
-- Antes, quem criava o projeto só entrava em projeto_membros se adicionasse a si
-- mesmo; sem isso, ele não aparecia na equipe e o front não o deixava comentar.
-- A partir de agora o solicitante é incluído na criação e não pode ser removido.
-- Aqui incluímos o solicitante dos projetos que já existem.

INSERT INTO projeto_membros (projeto_id, usuario_id, nome)
SELECT p.id, u.id, u.nome
FROM projetos p
JOIN usuarios u ON u.id = p.solicitante_id
ON CONFLICT (projeto_id, usuario_id) DO NOTHING;
