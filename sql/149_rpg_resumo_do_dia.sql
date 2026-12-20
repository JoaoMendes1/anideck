-- 149_rpg_resumo_do_dia.sql
-- Painel "Hoje" da Guilda: o que o jogador já fez e o que ainda pode fazer no dia, numa
-- leitura só. Antes, saber quantas lutas faltavam exigia abrir cada tela do jogo.
--
-- rpg_resumo_do_dia() devolve, sempre do usuário do token e no dia de Brasília:
--   expedições feitas e limite (com as compradas), masmorras feitas e limite (1 + compradas),
--   se o evento da temporada já foi lutado, duelos feitos (o limite fica no Go), se tem clã e
--   se já atacou o chefe do clã.
--
-- Só leitura, sem tabela nova. Reaproveita rpg_limite_batalhas_dia e rpg_extras_de_hoje
-- (sql/128) e rpg_inicio_do_dia (sql/081), com as mesmas regras das lutas.

CREATE OR REPLACE FUNCTION public.rpg_resumo_do_dia()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_dia     DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_cla     UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('erro', 'Não autenticado');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.rpg_personagens WHERE user_id = v_user_id) THEN
    RETURN jsonb_build_object('erro', 'Desperte o seu personagem primeiro.');
  END IF;

  SELECT cla_id INTO v_cla FROM public.cla_membros WHERE user_id = v_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'expedicoes_feitas', (SELECT count(*)::INTEGER FROM public.rpg_batalhas
                           WHERE user_id = v_user_id AND criado_em >= public.rpg_inicio_do_dia()),
    'expedicoes_limite', public.rpg_limite_batalhas_dia()
                         + public.rpg_extras_de_hoje(v_user_id, 'expedicao'),
    'masmorras_feitas', (SELECT count(*)::INTEGER FROM public.rpg_masmorras_execucoes
                          WHERE user_id = v_user_id AND dia = v_dia),
    'masmorras_limite', 1 + public.rpg_extras_de_hoje(v_user_id, 'masmorra'),
    'evento_feito', EXISTS (SELECT 1 FROM public.rpg_evento_batalhas
                             WHERE user_id = v_user_id AND dia = v_dia),
    'duelos_feitos', (SELECT count(*)::INTEGER FROM public.rpg_duelos
                       WHERE desafiante_id = v_user_id AND criado_em >= public.rpg_inicio_do_dia()),
    'tem_cla', v_cla IS NOT NULL,
    'cla_atacou', EXISTS (SELECT 1 FROM public.rpg_cla_ataques
                           WHERE user_id = v_user_id AND dia = v_dia)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpg_resumo_do_dia() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpg_resumo_do_dia() TO authenticated;
