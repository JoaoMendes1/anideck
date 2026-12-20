// client/src/components/equipamento/Recolhido.tsx
// Um grupo de peças que começa fechado (o que não serve agora): abre com um toque.
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

export default function Recolhido({ titulo, icone, children }: { titulo: string; icone?: ReactNode; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line bg-panel/60 p-3">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-muted">
        <span className="inline-flex items-center gap-1.5">
          {icone} {titulo}
        </span>
        <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  )
}
