// client/src/components/invocacao/ResultadoDaInvocacao.tsx
// O lote invocado, revelado carta a carta na ordem do servidor. O sorteio já aconteceu no
// banco: a animação só decide quando cada carta vira, nunca o que ela traz.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Backpack } from 'lucide-react'
import type { ItemInvocado, Raridade } from '../../lib/rpg'
import { resumoDoLote } from '../../lib/invocacao'
import CartaDaInvocacao from './CartaDaInvocacao'

// Quanto a carta brilha antes de virar, em ms: mais raro, mais espera.
const ESPERA_DA_RARIDADE: Record<Raridade, number> = { comum: 0, raro: 420, epico: 700, lendario: 1100 }
const ENTRE_CARTAS = 170
const ANTES_DA_PRIMEIRA = 380

/** Sem `matchMedia` (testes) ou com "reduzir movimento", tudo aparece revelado de uma vez. */
function semMovimento(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function ResultadoDaInvocacao({ itens }: { itens: ItemInvocado[] }) {
  const [reveladas, setReveladas] = useState<boolean[]>(() => itens.map(() => semMovimento()))
  const [aquecendo, setAquecendo] = useState<number | null>(null)
  const relogios = useRef<number[]>([])

  const pararRelogios = () => {
    relogios.current.forEach((r) => window.clearTimeout(r))
    relogios.current = []
  }

  const revelar = useCallback((indice: number) => {
    setReveladas((atual) => (atual[indice] ? atual : atual.map((v, i) => v || i === indice)))
  }, [])

  useEffect(() => {
    if (semMovimento()) return
    let t = ANTES_DA_PRIMEIRA
    itens.forEach((item, i) => {
      const espera = item.tipo === 'item' ? ESPERA_DA_RARIDADE[item.raridade] ?? 0 : 0
      if (espera > 0) {
        relogios.current.push(window.setTimeout(() => setAquecendo(i), t))
        t += espera
      }
      relogios.current.push(
        window.setTimeout(() => {
          setAquecendo((a) => (a === i ? null : a))
          revelar(i)
        }, t),
      )
      t += ENTRE_CARTAS
    })
    return pararRelogios
  }, [itens, revelar])

  const todasReveladas = reveladas.every(Boolean)
  const revelarTudo = () => {
    pararRelogios()
    setAquecendo(null)
    setReveladas(itens.map(() => true))
  }

  const indicesDeItens = itens.flatMap((item, i) => (item.tipo === 'item' ? [i] : []))
  const indicesDeOuro = itens.flatMap((item, i) => (item.tipo === 'ouro' ? [i] : []))
  const carta = (i: number) => {
    const item = itens[i]
    return (
      <CartaDaInvocacao
        key={`${item.tipo === 'ouro' ? 'ouro' : item.id}-${i}`}
        item={item}
        indice={i}
        revelada={reveladas[i]}
        aquecendo={aquecendo === i}
        aoRevelar={() => revelar(i)}
      />
    )
  }

  return (
    <section aria-labelledby="titulo-do-resultado" className="flex flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="titulo-do-resultado" className="m-0 text-base font-extrabold text-text">
          Você invocou{' '}
          <span className={`font-semibold text-muted transition-opacity duration-300 ${todasReveladas ? 'opacity-100' : 'opacity-0'}`}>
            {resumoDoLote(itens)}
          </span>
        </h2>
        {todasReveladas ? (
          <Link
            to="/personagem"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-holo-3/50 px-4 text-xs font-bold text-holo-3 hover:border-holo-3"
          >
            <Backpack size={14} aria-hidden="true" /> Equipar no personagem
          </Link>
        ) : (
          <button
            type="button"
            onClick={revelarTudo}
            className="h-9 cursor-pointer rounded-full border border-line bg-panel px-4 text-xs font-bold text-text hover:border-holo-2/60"
          >
            Revelar tudo
          </button>
        )}
      </div>
      {/* A revelação segue a ordem do servidor nas duas listas: itens em cartas, Ouro em fichas. */}
      <div role="status" className="flex flex-col gap-3">
        {indicesDeItens.length > 0 && (
          <ul className="m-0 grid list-none grid-cols-2 gap-2.5 p-0 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
            {indicesDeItens.map(carta)}
          </ul>
        )}
        {indicesDeOuro.length > 0 && (
          <div className="flex flex-col gap-2">
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">{indicesDeOuro.map(carta)}</ul>
            <p className="m-0 text-xs text-muted-2">Tentativas sem item viram Ouro.</p>
          </div>
        )}
      </div>
    </section>
  )
}
