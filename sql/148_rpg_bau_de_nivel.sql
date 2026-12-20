-- 148_rpg_bau_de_nivel.sql
-- Baú de nível: cada nível novo da Guilda passa a render Ouro e bilhetes, resgatados num
-- aviso que também mostra o que o nível liberou.
--
-- 1. rpg_recursos.nivel_premiado: o maior nível já premiado. Contas existentes começam no
--    nível atual (sem prêmio retroativo, para não despejar o Ouro de 20 níveis de uma vez);
--    contas novas começam no 1.
-- 2. rpg_premio_do_nivel(n): 30 × n de Ouro e 2 bilhetes; nos múltiplos de 5, mais 5 bilhetes.
-- 3. rpg_resgatar_bau_nivel(): paga os níveis entre nivel_premiado e o nível atual (no máximo
--    os 5 mais recentes de uma vez) e devolve o que cada nível liberou: monstros e quantos
--    itens que os heróis desbloqueados podem usar.
--
-- O nível é o de calcular_nivel_usuario, o mesmo que libera equipamento. Perder XP (estorno)
-- não tira o prêmio, e voltar ao mesmo nível não paga de novo: nivel_premiado só sobe.
--
-- Depende do 072 (rpg_recursos), 121 (rpg_item_serve) e 123 (desbloqueados).

-- =============================================================================
-- 1. Coluna
-- =============================================================================

ALTER TABLE public.rpg_recursos
  ADD COLUMN IF NOT EXISTS nivel_premiado INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.rpg_recursos DROP CONSTRAINT IF EXISTS rpg_recursos_nivel_premiado;
ALTER TABLE public.rpg_recursos
  ADD CONSTRAINT rpg_recursos_nivel_premiado CHECK (nivel_premiado >= 1);

-- Contas que já jogam começam no nível de hoje.
UPDATE public.rpg_recursos
   SET nivel_premiado = GREATEST(nivel_premiado, public.calcular_nivel_usuario(user_id));

-- =============================================================================
-- 2. Prêmio de um nível
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpg_premio_do_nivel(p_nivel INTEGER)
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'nivel', p_nivel,
    'ouro', 30 * p_nivel,
    'bilhetes', 2 + CASE WHEN p_nivel % 5 = 0 THEN 5 ELSE 0 END
  );
$$;

REVOKE ALL ON FUNCTION public.rpg_premio_do_nivel(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_premio_do_nivel(INTEGER) TO authenticated, service_role;

-- =============================================================================
-- 3. Resgatar
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpg_resgatar_bau_nivel()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id  UUID := auth.uid();
  v_herois   TEXT[];
  v_nivel    INTEGER;
  v_recursos public.rpg_recursos%ROWTYPE;
  v_desde    INTEGER;
  v_premio   JSONB;
  v_ouro     INTEGER := 0;
  v_bilhetes INTEGER := 0;
  v_niveis   JSONB := '[]'::JSONB;
  n          INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('erro', 'Não autenticado');
  END IF;

  SELECT CASE
           WHEN COALESCE(cardinality(desbloqueados), 0) > 0 THEN desbloqueados
           ELSE ARRAY[COALESCE(personagem_base, 'espadachim_eter')]
         END
    INTO v_herois
    FROM public.rpg_personagens
   WHERE user_id = v_user_id;
  IF v_herois IS NULL THEN
    RETURN jsonb_build_object('erro', 'Desperte o seu personagem primeiro.');
  END IF;

  INSERT INTO public.rpg_recursos (user_id) VALUES (v_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_recursos FROM public.rpg_recursos WHERE user_id = v_user_id FOR UPDATE;

  v_nivel := public.calcular_nivel_usuario(v_user_id);
  IF v_nivel <= v_recursos.nivel_premiado THEN
    RETURN jsonb_build_object(
      'ok', true, 'nivel', v_nivel, 'niveis', '[]'::JSONB,
      'ouro_ganho', 0, 'bilhetes_ganhos', 0,
      'ouro', v_recursos.ouro, 'bilhetes', v_recursos.bilhetes
    );
  END IF;

  -- Paga no máximo os 5 níveis mais recentes de uma vez.
  v_desde := GREATEST(v_recursos.nivel_premiado, v_nivel - 5);

  FOR n IN (v_desde + 1)..v_nivel LOOP
    v_premio := public.rpg_premio_do_nivel(n);
    v_ouro := v_ouro + (v_premio->>'ouro')::INTEGER;
    v_bilhetes := v_bilhetes + (v_premio->>'bilhetes')::INTEGER;
    v_niveis := v_niveis || jsonb_build_array(v_premio || jsonb_build_object(
      'monstros', COALESCE((
        SELECT jsonb_agg(m.nome ORDER BY m.ordem)
          FROM public.rpg_monstros m
         WHERE m.ativo = true AND m.nivel = n
      ), '[]'::JSONB),
      'itens', (
        SELECT count(*)
          FROM public.rpg_itens it
         WHERE it.ativo = true AND it.nivel_minimo = n
           AND EXISTS (
             SELECT 1 FROM unnest(v_herois) AS h(base)
              WHERE public.rpg_item_serve(it.classes, it.personagem_exclusivo, h.base)
           )
      )
    ));
  END LOOP;

  UPDATE public.rpg_recursos
     SET ouro = ouro + v_ouro,
         bilhetes = bilhetes + v_bilhetes,
         nivel_premiado = v_nivel,
         atualizado_em = now()
   WHERE user_id = v_user_id
  RETURNING * INTO v_recursos;

  RETURN jsonb_build_object(
    'ok', true, 'nivel', v_nivel, 'niveis', v_niveis,
    'ouro_ganho', v_ouro, 'bilhetes_ganhos', v_bilhetes,
    'ouro', v_recursos.ouro, 'bilhetes', v_recursos.bilhetes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpg_resgatar_bau_nivel() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_resgatar_bau_nivel() TO authenticated;
