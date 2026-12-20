// client/src/components/equipamento/useHeroiAtivo.ts
// A ficha de equipamento do herói ativo, para a Loja e a Forja compararem cada peça com o que
// ele veste. Sem a ficha (falha de rede), as telas continuam, só sem recomendação.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { obterEquipamentos, type EstadoEquipamento } from '../../lib/rpg'
import { contextoDoEstado, type ContextoDoHeroi } from '../../lib/recomendacao'
import { membroDoElenco } from '../../lib/personagem'

export function useHeroiAtivo(): { ficha: EstadoEquipamento | null; ctx: ContextoDoHeroi; nomeDoHeroi?: string; recarregar: () => void } {
  const [ficha, setFicha] = useState<EstadoEquipamento | null>(null)
  const recarregar = useCallback(() => {
    obterEquipamentos().then((f) => {
      if (f) setFicha(f)
    })
  }, [])
  useEffect(() => {
    recarregar()
  }, [recarregar])
  const ctx = useMemo(() => contextoDoEstado(ficha), [ficha])
  const nomeDoHeroi = ficha?.personagem_base ? membroDoElenco(ficha.personagem_base).nome : undefined
  return { ficha, ctx, nomeDoHeroi, recarregar }
}
