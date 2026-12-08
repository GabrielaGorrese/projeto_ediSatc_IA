-- 0003 - Prazos dos editais como DATE.
--
-- prazo_inicial e prazo_final eram TEXT ('dd/mm/aaaa', '--' ou vazio), o que
-- impedia ordenar, filtrar e calcular indicadores por data no SQL. Agora são
-- DATE; valores que não eram uma data válida (ex.: '--') viram NULL.
-- O texto completo dos prazos, como veio do edital, continua em resumo_prazos.
-- A API segue entregando os prazos no formato 'dd/mm/aaaa'.

CREATE FUNCTION pg_temp.texto_para_data(t text) RETURNS date AS $$
DECLARE
    m text[];
BEGIN
    m := regexp_match(t, '(\d{1,2})/(\d{1,2})/(\d{4})');
    IF m IS NOT NULL THEN
        RETURN make_date(m[3]::int, m[2]::int, m[1]::int);
    END IF;
    m := regexp_match(t, '(\d{4})-(\d{2})-(\d{2})');
    IF m IS NOT NULL THEN
        RETURN make_date(m[1]::int, m[2]::int, m[3]::int);
    END IF;
    RETURN NULL;
EXCEPTION WHEN others THEN
    RETURN NULL;  -- data impossível, ex.: 31/02/2027
END
$$ LANGUAGE plpgsql IMMUTABLE;

DO $$
DECLARE
    perdidos int;
BEGIN
    SELECT COUNT(*) INTO perdidos FROM editais
    WHERE (NULLIF(TRIM(prazo_inicial), '') IS NOT NULL AND TRIM(prazo_inicial) <> '--'
           AND pg_temp.texto_para_data(prazo_inicial) IS NULL)
       OR (NULLIF(TRIM(prazo_final), '') IS NOT NULL AND TRIM(prazo_final) <> '--'
           AND pg_temp.texto_para_data(prazo_final) IS NULL);
    IF perdidos > 0 THEN
        RAISE NOTICE '% edital(is) tinham prazo em formato não reconhecido; ficaram sem data (o texto segue em resumo_prazos).', perdidos;
    END IF;
END
$$;

ALTER TABLE editais
    ALTER COLUMN prazo_inicial TYPE DATE USING pg_temp.texto_para_data(prazo_inicial),
    ALTER COLUMN prazo_final   TYPE DATE USING pg_temp.texto_para_data(prazo_final);

CREATE INDEX IF NOT EXISTS idx_editais_prazo_final ON editais (prazo_final);
