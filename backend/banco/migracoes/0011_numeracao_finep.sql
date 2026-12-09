-- 0011 - Numeração própria dos editais da FINEP.
--
-- As chamadas da FINEP não têm número oficial no site. O WebNIT dá a cada uma um
-- código "FINEP-NN/AAAA": sequência por ano de publicação (prazo_inicial; sem
-- ele, o ano de cadastro), na ordem em que entraram no sistema. Os editais novos
-- recebem o código ao serem gravados (repositorio.inserir_edital); esta migração
-- numera os que já estavam no banco sem código.

WITH sem_codigo AS (
    SELECT id,
           COALESCE(EXTRACT(YEAR FROM prazo_inicial), EXTRACT(YEAR FROM data_resumo),
                    EXTRACT(YEAR FROM now()))::int AS ano
    FROM editais
    WHERE organizacao = 'FINEP' AND (codigo IS NULL OR btrim(codigo) = '')
),
ultimos AS (
    SELECT split_part(codigo, '/', 2)::int AS ano,
           max(substring(codigo FROM '^FINEP-(\d+)/')::int) AS ultimo
    FROM editais
    WHERE codigo ~ '^FINEP-\d+/\d{4}$'
    GROUP BY 1
),
numerados AS (
    SELECT s.id, s.ano,
           COALESCE(u.ultimo, 0) + row_number() OVER (PARTITION BY s.ano ORDER BY s.id) AS numero
    FROM sem_codigo s LEFT JOIN ultimos u ON u.ano = s.ano
)
UPDATE editais e
SET codigo = 'FINEP-' || lpad(n.numero::text, 2, '0') || '/' || n.ano
FROM numerados n
WHERE e.id = n.id;
