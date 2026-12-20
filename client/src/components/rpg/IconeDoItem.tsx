// client/src/components/rpg/IconeDoItem.tsx
// O desenho de um item: a arte quando existe, senão o ícone do slot.
import { Axe, BowArrow, Sparkles, WandSparkles, type LucideIcon } from 'lucide-react'
import { SLOTS_RPG, type SlotId } from '../../lib/rpg'
import { arteDoItem } from '../../lib/artesRpg'

// Arma sem arte usa o ícone do tipo dela, achado pelo começo do id: um arco não vira espada.
const ICONE_POR_TIPO_DE_ARMA: [string, LucideIcon][] = [
  ['arco', BowArrow],
  ['cajado', WandSparkles],
  ['varinha', WandSparkles],
  ['machado', Axe],
]

export default function IconeDoItem({
  id,
  slot,
  tamanho,
  className = '',
}: {
  id?: string
  slot: SlotId
  /** Tamanho do ícone provisório, em px. A arte ocupa a caixa de quem chama. */
  tamanho: number
  className?: string
}) {
  const arte = arteDoItem(id)
  if (arte) {
    return <img src={arte} alt="" aria-hidden="true" loading="lazy" decoding="async" draggable={false} className={`h-full w-full object-contain p-0.5 ${className}`} />
  }
  const Icone =
    (slot === 'arma' ? ICONE_POR_TIPO_DE_ARMA.find(([prefixo]) => id?.startsWith(prefixo))?.[1] : undefined) ??
    SLOTS_RPG.find((s) => s.id === slot)?.Icone ??
    Sparkles
  return <Icone size={tamanho} aria-hidden="true" className={className} />
}
