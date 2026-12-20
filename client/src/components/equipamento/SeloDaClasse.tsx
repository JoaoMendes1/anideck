// client/src/components/equipamento/SeloDaClasse.tsx
// Para qual classe a peça é, em destaque: o ícone da arma da classe, o nome e se o herói ativo
// usa. Verde quando serve, coral quando é de outra classe, neutro quando serve a todas.
import { Axe, Ban, BowArrow, Check, MoveUpRight, ShieldPlus, Slice, Sword, Users, WandSparkles, type LucideIcon } from 'lucide-react'
import { ROTULO_DA_CLASSE } from '../../lib/rpg'

const ICONE_DA_CLASSE: Record<string, LucideIcon> = {
  espadachim: Sword,
  lanceiro: MoveUpRight,
  assassina: Slice,
  maga: WandSparkles,
  guerreiro: Axe,
  paladina: ShieldPlus,
  arqueiro: BowArrow,
}

export default function SeloDaClasse({ classes, serve }: { classes?: string[] | null; serve?: boolean }) {
  const lista = classes ?? []
  if (lista.length === 0) {
    return (
      <span className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-line bg-panel-2/70 px-2 text-xs font-semibold text-muted">
        <Users size={13} aria-hidden="true" /> Todas as classes
      </span>
    )
  }
  const Icone = lista.length === 1 ? ICONE_DA_CLASSE[lista[0]] ?? Sword : Users
  const nomes = lista.map((c) => ROTULO_DA_CLASSE[c] ?? c).join(' e ')
  if (serve === false) {
    return (
      <span className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-coral/40 bg-coral/10 px-2 text-xs font-bold text-coral">
        <Ban size={13} aria-hidden="true" />
        <span>Só {nomes}</span>
      </span>
    )
  }
  return (
    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-green/45 bg-green/10 px-2 text-xs font-bold text-green">
      <Icone size={14} aria-hidden="true" />
      <span>{nomes}</span>
      {serve && <Check size={13} aria-label="sua classe" />}
    </span>
  )
}
