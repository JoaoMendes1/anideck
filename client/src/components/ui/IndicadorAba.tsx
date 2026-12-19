// client/src/components/ui/IndicadorAba.tsx
// Fundo da aba ativa que desliza até a nova aba, em vez de sumir de uma e surgir na outra.
// O botão da aba precisa de `relative isolate`: o indicador fica atrás do texto (-z-10)
// sem escapar para trás do contêiner.
import { motion } from 'framer-motion'

const MOLA = { type: 'spring', stiffness: 420, damping: 34 } as const

interface Props {
  /** Nome único do grupo de abas: duas barras com o mesmo nome trocariam o indicador entre si. */
  grupo: string
  /** Posição, cor e forma do indicador, como `inset-0 bg-holo-3 rounded-xl`. */
  className: string
}

export default function IndicadorAba({ grupo, className }: Props) {
  return (
    <motion.span
      layoutId={`indicador-aba-${grupo}`}
      transition={MOLA}
      aria-hidden="true"
      className={`absolute -z-10 pointer-events-none ${className}`}
    />
  )
}
