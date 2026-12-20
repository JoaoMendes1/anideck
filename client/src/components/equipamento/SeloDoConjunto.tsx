// client/src/components/equipamento/SeloDoConjunto.tsx
// O conjunto da peça: o nome, quantas peças o herói teria em uso e as faixas de bônus (2, 4 e
// 6 peças), acesas até onde a conta chega. A faixa que a peça liga ganha destaque.
import { Layers } from 'lucide-react'
import type { ConjuntoDoCatalogo } from '../../lib/recomendacao'

export default function SeloDoConjunto({
  id,
  catalogo,
  pecasEmUso,
  ativa,
}: {
  id: string
  catalogo?: ConjuntoDoCatalogo
  /** Peças em uso contando com esta peça. */
  pecasEmUso: number
  /** Faixa que esta peça liga. */
  ativa?: number
}) {
  const faixas = [
    { pecas: 2, bonus: catalogo?.bonus_2 },
    { pecas: 4, bonus: catalogo?.bonus_4 },
    { pecas: 6, bonus: catalogo?.bonus_6 },
  ].filter((f): f is { pecas: number; bonus: string } => Boolean(f.bonus))
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-holo-2/35 bg-holo-2/[0.07] px-2.5 py-2">
      <p className="m-0 flex items-center gap-1.5 text-xs font-bold text-holo-2">
        <Layers size={13} aria-hidden="true" />
        Conjunto {catalogo?.nome ?? id}
        <span className="ml-auto tabular-nums font-semibold text-muted">
          com esta, {pecasEmUso} {pecasEmUso === 1 ? 'peça' : 'peças'}
        </span>
      </p>
      {faixas.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
          {faixas.map((f) => {
            const vale = pecasEmUso >= f.pecas
            const liga = ativa === f.pecas
            return (
              <li key={f.pecas} className={`flex items-baseline gap-2 text-xs ${vale ? 'text-text' : 'text-muted-2'}`}>
                <span
                  className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md tabular-nums text-[0.7rem] font-extrabold ${
                    liga ? 'bg-holo-2 text-void' : vale ? 'bg-holo-2/30 text-holo-2' : 'border border-line text-muted-2'
                  }`}
                >
                  {f.pecas}
                </span>
                <span className="min-w-0">
                  {f.bonus}
                  {liga && <strong className="ml-1 font-bold text-holo-2">liga com esta peça</strong>}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
