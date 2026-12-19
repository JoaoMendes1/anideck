// client/src/components/rpg/PrepararBatalha.tsx
// Escolhas opcionais antes da luta (esquadrão, modo, selos), recolhidas atrás de um resumo de
// uma linha: quem chega vê primeiro o alvo e o botão de lutar, e ajusta só se quiser.
import type { ReactNode } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'

export default function PrepararBatalha({ resumo, children }: { resumo: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line bg-panel">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 hover:bg-panel-2/40 focus-visible:outline-2 focus-visible:outline-holo-3 [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal size={16} className="shrink-0 text-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-text">Preparar batalha</span>
          <span className="block truncate text-xs text-muted">{resumo}</span>
        </span>
        <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-3 border-t border-line p-3">{children}</div>
    </details>
  )
}

