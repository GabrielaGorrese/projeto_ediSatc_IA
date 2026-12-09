-- 0008 - Pesquisadores externos.
--
-- Pessoas de fora da SATC cadastradas por um gerente/colaborador ao montar a
-- equipe executora de um projeto. Entram com cargo PESQUISADOR_EXTERNO, recebem
-- uma senha aleatória por e-mail e só enxergam os projetos (e os editais desses
-- projetos) de que fazem parte.
--
-- * usuarios.instituicao:     instituição de origem (só pesquisadores externos).
-- * usuarios.cadastrado_por:  quem fez o cadastro.

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS instituicao    VARCHAR(255);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cadastrado_por INTEGER REFERENCES usuarios (id) ON DELETE SET NULL;
