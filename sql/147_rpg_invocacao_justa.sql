-- 147_rpg_invocacao_justa.sql
-- Invocação justa: o sorteio passa a olhar os heróis e o nível do jogador.
--
-- 1. O item sorteado precisa servir a pelo menos um herói desbloqueado
--    (rpg_personagens.desbloqueados, regra de rpg_item_serve do sql/121). Antes, a invocação
--    escolhia qualquer item da raridade: com 7 classes, a maioria das armas não servia a
--    ninguém da conta.
-- 2. O item fica, de preferência, até 5 níveis acima do jogador (calcular_nivel_usuario).
--    Sem item da raridade sorteada nessa janela, vem o de menor nível mínimo da mesma
--    raridade, para a garantia de Lendário não virar Épico.
-- 3. O resultado Ouro deixa de ser fixo (25) e passa a valer 10 + 2 × nível, nunca menos que
--    os 25 de antes: no nível 20, 50 de Ouro, metade de uma vitória contra um monstro do
--    mesmo nível.
--
-- As chances (Ouro 78%, Raro 17%, Épico 4,5%, Lendário 0,5%), a garantia de Raro a cada 10 e
-- a de Lendário na 90ª não mudam. A tela lê `ouro_por_tentativa` das chances, que agora vem
-- calculado para o jogador.
--
-- Depende do 082 (rpg_invocar), 121 (rpg_item_serve), 123 (desbloqueados) e 132 (arqueiro).
-- Idempotente: só CREATE OR REPLACE.

-- =============================================================================
-- 1. Ouro de uma tentativa, pelo nível
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpg_ouro_da_invocacao(p_nivel INTEGER)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT GREATEST(25, 10 + 2 * GREATEST(1, COALESCE(p_nivel, 1)));
$$;

REVOKE ALL ON FUNCTION public.rpg_ouro_da_invocacao(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_ouro_da_invocacao(INTEGER) TO authenticated, service_role;

-- =============================================================================
-- 2. Estado: as chances levam o Ouro do jogador
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpg_estado_invocacao()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id  UUID := auth.uid();
  v_recursos public.rpg_recursos%ROWTYPE;
  v_nivel    INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('erro', 'Não autenticado');
  END IF;
  SELECT * INTO v_recursos FROM public.rpg_recursos WHERE user_id = v_user_id;
  v_nivel := public.calcular_nivel_usuario(v_user_id);
  RETURN jsonb_build_object(
    'ok', true,
    'bilhetes', COALESCE(v_recursos.bilhetes, 0),
    'ouro', COALESCE(v_recursos.ouro, 0),
    'sem_raro', COALESCE(v_recursos.invocacoes_sem_raro, 0),
    'sem_lendario', COALESCE(v_recursos.invocacoes_sem_lendario, 0),
    'chance_lendario_agora', public.rpg_chance_lendario(COALESCE(v_recursos.invocacoes_sem_lendario, 0)),
    'chances', public.rpg_chances_invocacao()
      || jsonb_build_object('ouro_por_tentativa', public.rpg_ouro_da_invocacao(v_nivel),
                            'nivel_maximo_item', v_nivel + 5)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpg_estado_invocacao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_estado_invocacao() TO authenticated;

-- =============================================================================
-- 3. Invocar
-- =============================================================================
-- Igual ao sql/082, com o filtro de herói e de nível na escolha do item e o Ouro pelo nível.

CREATE OR REPLACE FUNCTION public.rpg_invocar(p_vezes INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id      UUID := auth.uid();
  v_chances      JSONB := public.rpg_chances_invocacao();
  v_garantia     INTEGER := (v_chances->>'garantia')::INTEGER;
  v_c_ouro       INTEGER := (v_chances->>'ouro')::INTEGER;
  v_c_raro       INTEGER := (v_chances->>'raro')::INTEGER;
  v_c_epico      INTEGER := (v_chances->>'epico')::INTEGER;
  v_nivel        INTEGER;
  v_ouro_fixo    INTEGER;
  v_herois       TEXT[];
  v_recursos     public.rpg_recursos%ROWTYPE;
  v_sem_raro     INTEGER;
  v_sem_lendario INTEGER;
  v_rolagem      INTEGER;
  v_resultado    TEXT;
  v_garantida    BOOLEAN;
  v_ouro_ganho   INTEGER := 0;
  v_item         public.rpg_itens%ROWTYPE;
  v_itens        JSONB := '[]'::JSONB;
  i              INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('erro', 'Não autenticado');
  END IF;
  IF p_vezes IS NULL OR p_vezes NOT IN (1, 10) THEN
    RETURN jsonb_build_object('erro', 'Invoque 1 ou 10 de cada vez.');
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

  v_nivel := public.calcular_nivel_usuario(v_user_id);
  v_ouro_fixo := public.rpg_ouro_da_invocacao(v_nivel);
  v_chances := v_chances || jsonb_build_object('ouro_por_tentativa', v_ouro_fixo,
                                               'nivel_maximo_item', v_nivel + 5);

  SELECT * INTO v_recursos FROM public.rpg_recursos WHERE user_id = v_user_id FOR UPDATE;
  IF v_recursos.user_id IS NULL OR v_recursos.bilhetes < p_vezes THEN
    RETURN jsonb_build_object('erro', 'Bilhetes insuficientes. Vença expedições para ganhar mais.', 'sem_bilhetes', true);
  END IF;

  v_sem_raro := v_recursos.invocacoes_sem_raro;
  v_sem_lendario := v_recursos.invocacoes_sem_lendario;

  FOR i IN 1..p_vezes LOOP
    v_garantida := false;
    v_rolagem := floor(random() * 1000)::INTEGER;
    IF v_rolagem < public.rpg_chance_lendario(v_sem_lendario) THEN
      v_resultado := 'lendario';
      v_garantida := v_sem_lendario + 1 >= (v_chances->>'lendario_sobe_em')::INTEGER;
    ELSIF v_sem_raro + 1 >= v_garantia THEN
      v_garantida := true;
      v_rolagem := floor(random() * (v_c_raro + v_c_epico))::INTEGER;
      v_resultado := CASE WHEN v_rolagem < v_c_epico THEN 'epico' ELSE 'raro' END;
    ELSE
      v_rolagem := floor(random() * (v_c_ouro + v_c_raro + v_c_epico))::INTEGER;
      v_resultado := CASE
        WHEN v_rolagem < v_c_epico THEN 'epico'
        WHEN v_rolagem < v_c_epico + v_c_raro THEN 'raro'
        ELSE 'ouro'
      END;
    END IF;

    IF v_resultado <> 'ouro' THEN
      -- Um item ativo fora do kit, que sirva a algum herói desbloqueado. Ordem: a raridade
      -- mais alta até a sorteada; dentro dela, primeiro os da janela de nível (sorteados),
      -- depois o de menor nível mínimo. Sem nenhum, a tentativa vira Ouro.
      SELECT it.* INTO v_item FROM public.rpg_itens it
       WHERE it.ativo = true AND it.inicial = false
         AND CASE it.raridade WHEN 'lendario' THEN 4 WHEN 'epico' THEN 3 WHEN 'raro' THEN 2 ELSE 1 END
          <= CASE v_resultado WHEN 'lendario' THEN 4 WHEN 'epico' THEN 3 WHEN 'raro' THEN 2 ELSE 1 END
         AND EXISTS (
           SELECT 1 FROM unnest(v_herois) AS h(base)
            WHERE public.rpg_item_serve(it.classes, it.personagem_exclusivo, h.base)
         )
       ORDER BY CASE it.raridade WHEN 'lendario' THEN 4 WHEN 'epico' THEN 3 WHEN 'raro' THEN 2 ELSE 1 END DESC,
                (it.nivel_minimo <= v_nivel + 5) DESC,
                CASE WHEN it.nivel_minimo <= v_nivel + 5 THEN 0 ELSE it.nivel_minimo END,
                random()
       LIMIT 1;
      IF v_item.id IS NULL THEN
        v_resultado := 'ouro';
      END IF;
    END IF;

    IF v_resultado = 'ouro' THEN
      v_ouro_ganho := v_ouro_ganho + v_ouro_fixo;
      INSERT INTO public.rpg_invocacoes (user_id, item_id, raridade, garantida, ouro)
      VALUES (v_user_id, NULL, 'ouro', false, v_ouro_fixo);
      v_itens := v_itens || jsonb_build_object('tipo', 'ouro', 'ouro', v_ouro_fixo, 'garantida', false);
    ELSE
      INSERT INTO public.rpg_inventario (user_id, item_id)
      VALUES (v_user_id, v_item.id)
      ON CONFLICT (user_id, item_id) DO UPDATE
        SET quantidade = public.rpg_inventario.quantidade + 1;

      INSERT INTO public.rpg_invocacoes (user_id, item_id, raridade, garantida)
      VALUES (v_user_id, v_item.id, v_item.raridade, v_garantida);

      v_itens := v_itens || jsonb_build_object(
        'tipo', 'item',
        'id', v_item.id, 'slot', v_item.slot, 'nome', v_item.nome, 'descricao', v_item.descricao,
        'raridade', v_item.raridade, 'vida', v_item.vida, 'ataque', v_item.ataque,
        'defesa', v_item.defesa, 'nivel_minimo', v_item.nivel_minimo, 'garantida', v_garantida
      );
      v_resultado := v_item.raridade;
      v_item := NULL;
    END IF;

    v_sem_lendario := CASE WHEN v_resultado = 'lendario' THEN 0 ELSE v_sem_lendario + 1 END;
    v_sem_raro := CASE WHEN v_resultado IN ('raro', 'epico', 'lendario') THEN 0 ELSE v_sem_raro + 1 END;
  END LOOP;

  UPDATE public.rpg_recursos
     SET bilhetes = bilhetes - p_vezes,
         ouro = ouro + v_ouro_ganho,
         invocacoes_sem_raro = v_sem_raro,
         invocacoes_sem_lendario = v_sem_lendario,
         atualizado_em = now()
   WHERE user_id = v_user_id
  RETURNING * INTO v_recursos;

  RETURN jsonb_build_object(
    'ok', true,
    'itens', v_itens,
    'bilhetes', v_recursos.bilhetes,
    'ouro', v_recursos.ouro,
    'sem_raro', v_recursos.invocacoes_sem_raro,
    'sem_lendario', v_recursos.invocacoes_sem_lendario,
    'chance_lendario_agora', public.rpg_chance_lendario(v_recursos.invocacoes_sem_lendario),
    'chances', v_chances
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpg_invocar(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_invocar(INTEGER) TO authenticated;
