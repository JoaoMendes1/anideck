-- =============================================================================
-- 150 — Mercado e Forja com conjunto e classe
-- =============================================================================
-- A Loja passa a destacar o conjunto de cada peça e a separar o que serve ao herói ativo:
--   * rpg_mercado devolve também o `conjunto` de cada item;
--   * rpg_forja devolve também `serve` (a classe do herói ativo usa a receita), pela mesma
--     regra do equipar (rpg_item_serve).
-- Só leitura: nenhuma tabela muda. Corpo igual ao do sql/126 fora desses dois campos.
-- Depende do 126. Idempotente.

CREATE OR REPLACE FUNCTION public.rpg_mercado()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user  UUID := auth.uid();
  v_nivel INTEGER;
  v_base  TEXT;
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('erro', 'Não autenticado');
  END IF;
  v_nivel := public.calcular_nivel_usuario(v_user);
  SELECT personagem_base INTO v_base FROM public.rpg_personagens WHERE user_id = v_user;

  RETURN jsonb_build_object(
    'nivel', v_nivel,
    'ouro', COALESCE((SELECT ouro FROM public.rpg_recursos WHERE user_id = v_user), 0),
    'personagem_base', v_base,
    'itens', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', i.id, 'slot', i.slot, 'nome', i.nome, 'descricao', i.descricao,
               'raridade', i.raridade, 'vida', i.vida, 'ataque', i.ataque, 'defesa', i.defesa,
               'magia', i.magia, 'velocidade', i.velocidade, 'critico_por_mil', i.critico_por_mil,
               'dano_critico', i.dano_critico, 'esquiva_por_mil', i.esquiva_por_mil,
               'nivel_minimo', i.nivel_minimo, 'preco_ouro', i.preco_ouro,
               'classes', i.classes, 'conjunto', i.conjunto, 'elemento', i.elemento,
               'serve', public.rpg_item_serve(i.classes, i.personagem_exclusivo, v_base),
               'possui', EXISTS (SELECT 1 FROM public.rpg_inventario v WHERE v.user_id = v_user AND v.item_id = i.id),
               'bloqueado', v_nivel < i.nivel_minimo
             ) ORDER BY i.nivel_minimo, i.preco_ouro, i.ordem)
        FROM public.rpg_itens i
       WHERE i.ativo AND i.preco_ouro IS NOT NULL
    ), '[]'::jsonb),
    'equipados', COALESCE((
      SELECT jsonb_object_agg(e.slot, jsonb_build_object('nome', i.nome, 'vida', i.vida, 'ataque', i.ataque, 'defesa', i.defesa))
        FROM public.rpg_equipados e
        JOIN public.rpg_itens i ON i.id = e.item_id
       WHERE e.user_id = v_user
    ), '{}'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.rpg_mercado() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_mercado() TO authenticated;

CREATE OR REPLACE FUNCTION public.rpg_forja()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user  UUID := auth.uid();
  v_nivel INTEGER;
  v_base  TEXT;
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('erro', 'Não autenticado');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.rpg_personagens WHERE user_id = v_user) THEN
    RETURN jsonb_build_object('erro', 'Desperte o seu personagem primeiro.');
  END IF;
  v_nivel := public.calcular_nivel_usuario(v_user);
  SELECT p.personagem_base INTO v_base FROM public.rpg_personagens p WHERE p.user_id = v_user;

  RETURN jsonb_build_object(
    'ok', true,
    'nivel', v_nivel,
    'ouro', COALESCE((SELECT r.ouro FROM public.rpg_recursos r WHERE r.user_id = v_user), 0),
    'personagem_base', v_base,
    'materiais', COALESCE((
      SELECT jsonb_object_agg(m.material_id, m.quantidade)
        FROM public.rpg_materiais m WHERE m.user_id = v_user AND m.quantidade > 0), '{}'::JSONB),
    'receitas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', i.id, 'slot', i.slot, 'nome', i.nome, 'descricao', i.descricao,
               'raridade', i.raridade, 'vida', i.vida, 'ataque', i.ataque, 'defesa', i.defesa,
               'magia', i.magia, 'velocidade', i.velocidade, 'critico_por_mil', i.critico_por_mil,
               'dano_critico', i.dano_critico, 'esquiva_por_mil', i.esquiva_por_mil,
               'nivel_minimo', i.nivel_minimo, 'classes', i.classes, 'conjunto', i.conjunto,
               'serve', public.rpg_item_serve(i.classes, i.personagem_exclusivo, v_base),
               'elemento', i.elemento, 'ouro', rc.ouro, 'materiais', rc.materiais,
               'possui', EXISTS (SELECT 1 FROM public.rpg_inventario inv WHERE inv.user_id = v_user AND inv.item_id = i.id),
               'bloqueado', v_nivel < i.nivel_minimo)
             ORDER BY i.nivel_minimo, i.ordem)
        FROM public.rpg_receitas rc
        JOIN public.rpg_itens i ON i.id = rc.item_id AND i.ativo), '[]'::JSONB)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.rpg_forja() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_forja() TO authenticated;

NOTIFY pgrst, 'reload schema';
