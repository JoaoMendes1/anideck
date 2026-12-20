// client/src/components/guilda/BauDeNivel.tsx
// Quando o resumo da Guilda aponta nível ainda sem prêmio, abre o baú e celebra. Não desenha
// nada: a celebração usa o overlay comum de missões, no tipo "nivel".
import { useEffect, useRef } from 'react'
import { useCelebracao } from '../../contexts/CelebracaoContext'
import { useResumoGuilda } from '../../hooks/useResumoGuilda'
import { resgatarBauDeNivel, resumoDoQueLiberou } from '../../lib/rpg'

export default function BauDeNivel() {
  const status = useResumoGuilda()
  const { celebrar } = useCelebracao()
  const abrindo = useRef(false)
  const pendentes = status?.baus_de_nivel ?? 0

  useEffect(() => {
    if (pendentes <= 0 || abrindo.current) return
    abrindo.current = true
    resgatarBauDeNivel()
      .then(({ dados }) => {
        if (!dados || dados.niveis.length === 0) return
        const primeiro = dados.niveis[0].nivel
        celebrar({
          tipo: 'nivel',
          titulo: primeiro === dados.nivel
            ? `Você chegou ao nível ${dados.nivel}`
            : `Você subiu do nível ${primeiro - 1} ao ${dados.nivel}`,
          subtitulo: 'Baú de nível',
          notaExtra: resumoDoQueLiberou(dados.niveis) || undefined,
          recompensas: { ouro: dados.ouro_ganho, bilhetes: dados.bilhetes_ganhos },
        })
      })
      .finally(() => {
        abrindo.current = false
      })
  }, [pendentes, celebrar])

  return null
}
