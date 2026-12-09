-- 0010 - Lembrete do prazo de submissão de projetos.
--
-- editais.lembrete_prazo_enviado: quem tem interesse nas áreas do edital já foi
-- avisado de que o prazo de submissão (o menor entre o interno de 15 dias e o
-- oficial) termina em até 3 dias. Cada edital gera o lembrete uma única vez.

ALTER TABLE editais ADD COLUMN IF NOT EXISTS lembrete_prazo_enviado BOOLEAN NOT NULL DEFAULT FALSE;
