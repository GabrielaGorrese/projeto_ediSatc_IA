-- 0007 - Formulário de curadoria e elegibilidade (Procedimento de Curadoria V2).
--
-- * editais.curadoria: formulário preenchido pelo gerente na triagem (dados da
--   avaliação, respostas Sim/Não dos 6 critérios eliminatórios e o motivo da
--   reprovação). Um edital só pode ser aceito com todos os critérios em "sim".
-- * editais.curadoria_ia / curadoria_ia_em: guia gerado pela IA com base nos
--   mesmos critérios (nota de 0 a 10, resposta sugerida e justificativa de cada
--   critério). Serve só de apoio: quem decide é o gerente.

ALTER TABLE editais ADD COLUMN IF NOT EXISTS curadoria       JSONB;
ALTER TABLE editais ADD COLUMN IF NOT EXISTS curadoria_ia    JSONB;
ALTER TABLE editais ADD COLUMN IF NOT EXISTS curadoria_ia_em TIMESTAMPTZ;
