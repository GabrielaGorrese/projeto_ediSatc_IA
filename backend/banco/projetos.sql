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
