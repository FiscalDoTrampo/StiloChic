-- OPCIONAL: revisar e adaptar antes de executar. Não é uma migração automática.
-- O script original já criou as três tabelas e habilitou RLS.
-- Substitua os UUIDs abaixo pelos IDs reais de usuários de Authentication → Users.
-- Permite que APENAS os usuários listados por esta política gerenciem o cadastro
-- compartilhado. Políticas permissivas anteriores podem ampliar o acesso:
-- audite-as em pg_policies antes de produção.
BEGIN;
DO $$
DECLARE
    usuarios uuid[] := ARRAY['00000000-0000-0000-0000-000000000000'::uuid];
    tabela text;
    coluna text;
    sequencia text;
BEGIN
    IF '00000000-0000-0000-0000-000000000000'::uuid = ANY(usuarios)
       OR cardinality(usuarios) = 0 THEN
        RAISE EXCEPTION 'Substitua o UUID de exemplo pelo ID real de Authentication.';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(usuarios) AS u(id)
               WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id = u.id)) THEN
        RAISE EXCEPTION 'Um dos UUIDs não corresponde a um usuário de Authentication.';
    END IF;

    FOREACH tabela IN ARRAY ARRAY['Clientes', 'Produtos', 'Condicional'] LOOP
        coluna := CASE tabela WHEN 'Clientes' THEN 'Cli_codigo'
                  WHEN 'Produtos' THEN 'Pro_codigo' ELSE 'Cond_codigo' END;
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tabela);
        -- Nomes exclusivos de políticas criadas por este exemplo.
        EXECUTE format('DROP POLICY IF EXISTS stilo_chic_autorizados ON public.%I', tabela);
        EXECUTE format('CREATE POLICY stilo_chic_autorizados ON public.%I FOR ALL TO authenticated USING ((SELECT auth.uid()) = ANY (%L::uuid[])) WITH CHECK ((SELECT auth.uid()) = ANY (%L::uuid[]))', tabela, usuarios::text, usuarios::text);
        -- Política restritiva: evita que outras políticas permissivas deem acesso
        -- a usuários autenticados fora da lista. Não interfere em service_role.
        EXECUTE format('DROP POLICY IF EXISTS stilo_chic_limite ON public.%I', tabela);
        EXECUTE format('CREATE POLICY stilo_chic_limite ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT auth.uid()) = ANY (%L::uuid[])) WITH CHECK ((SELECT auth.uid()) = ANY (%L::uuid[]))', tabela, usuarios::text, usuarios::text);
        -- Impede acesso via chave anônima mesmo se houver outras políticas.
        EXECUTE format('DROP POLICY IF EXISTS stilo_chic_anon_bloqueado ON public.%I', tabela);
        EXECUTE format('CREATE POLICY stilo_chic_anon_bloqueado ON public.%I AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false)', tabela);
        sequencia := pg_get_serial_sequence(format('public.%I', tabela), coluna);
        IF sequencia IS NOT NULL THEN
            EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO authenticated', sequencia);
        END IF;
    END LOOP;
END $$;
COMMIT;
