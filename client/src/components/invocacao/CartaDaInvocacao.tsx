// client/src/components/invocacao/CartaDaInvocacao.tsx
// Uma carta do resultado da invocação. A frente fica sempre no DOM (leitor de tela e testes a
// leem); o verso, com o selo, cobre a frente até a carta girar. Raro ou melhor "aquece" antes
// de girar, na cor da raridade, para o jogador perceber que algo bom vem aí.
import type { CSSProperties } from 'react'
import { ShieldCheck } from 'lucide-react'
import { SLOTS_RPG, estiloDaRaridade, type ItemInvocado, type Raridade } from '../../lib/rpg'
import { atributosDaCarta } from '../../lib/invocacao'
import IconeDoItem from '../rpg/IconeDoItem'
import IconeOuro from '../IconeOuro'
import Sigilo from './Sigilo'

// Cor de cada raridade como variável CSS: brilho, borda e explosão leem a mesma `--cor-carta`.
const COR_DA_RARIDADE: Record<Raridade, string> = {
  comum: 'var(--color-muted)',
  raro: 'var(--color-holo-3)',
  epico: 'var(--color-holo-2)',
  lendario: 'var(--color-gold)',
}

// Ouro é a tentativa sem item: ficha pequena, para os itens serem o centro do resultado.
function FrenteDoOuro({ ouro }: { ouro: number }) {
  return (
    <div className="carta-invocacao-face flex h-full flex-col items-center justify-center gap-1.5 rounded-xl border border-gold/30 bg-panel px-1.5 py-2.5">
      <IconeOuro size={26} />
      <span className="tabular-nums text-[11px] font-bold leading-tight text-gold">{ouro} de Ouro</span>
    </div>
  )
}

function FrenteDoItem({ item }: { item: Extract<ItemInvocado, { tipo: 'item' }> }) {
  const estilo = estiloDaRaridade(item.raridade)
  const slot = SLOTS_RPG.find((s) => s.id === item.slot)?.rotulo
  const atributos = atributosDaCarta(item)
  return (
    <div className="carta-invocacao-face carta-invocacao-frente flex h-full flex-col rounded-2xl border-2 bg-panel">
      <div className="carta-invocacao-arte relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-t-[14px]">
        <span className={`relative flex h-[72%] w-[72%] items-center justify-center ${estilo.texto}`}>
          <IconeDoItem id={item.id} slot={item.slot} tamanho={40} className="drop-shadow-[0_4px_10px_rgb(0_0_0/0.45)]" />
        </span>
        {item.garantida && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-void/85 px-2 py-0.5 text-[11px] font-bold text-gold">
            <ShieldCheck size={12} aria-hidden="true" /> Garantido
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
          <span className={estilo.texto}>{estilo.rotulo}</span>
          {slot && <span className="truncate text-muted-2">{slot}</span>}
        </div>
        <h3 className="m-0 line-clamp-2 text-sm font-extrabold leading-snug text-text" title={item.nome}>
          {item.nome}
        </h3>
        {atributos.length > 0 && (
          <dl className="m-0 flex flex-col gap-0.5 text-xs">
            {atributos.map((a) => (
              <div key={a.rotulo} className="flex items-baseline justify-between gap-2">
                <dt className="text-muted">{a.rotulo}</dt>
                <dd className="m-0 tabular-nums font-bold text-text">{a.valor}</dd>
              </div>
            ))}
          </dl>
        )}
        {item.nivel_minimo > 1 && <p className="m-0 mt-auto pt-1 text-[11px] text-muted-2">A partir do nível {item.nivel_minimo}</p>}
      </div>
    </div>
  )
}

export default function CartaDaInvocacao({
  item,
  indice,
  revelada,
  aquecendo,
  aoRevelar,
}: {
  item: ItemInvocado
  indice: number
  revelada: boolean
  aquecendo: boolean
  aoRevelar: () => void
}) {
  const raridade: Raridade | 'ouro' = item.tipo === 'ouro' ? 'ouro' : (item.raridade ?? 'comum')
  const cor = raridade === 'ouro' ? 'var(--color-gold)' : COR_DA_RARIDADE[raridade]
  const estilo = { '--cor-carta': cor, '--atraso-carta': `${indice * 45}ms` } as CSSProperties
  return (
    <li className={`carta-invocacao min-w-0 ${item.tipo === 'ouro' ? 'w-[5.25rem]' : ''}`} data-raridade={raridade} data-revelada={revelada} data-aquecendo={aquecendo} style={estilo}>
      <div className="carta-invocacao-giro relative h-full">
        {item.tipo === 'ouro' ? <FrenteDoOuro ouro={item.ouro} /> : <FrenteDoItem item={item} />}
        {/* O verso é um botão: tocar revela só esta carta. Some da árvore de acessibilidade depois. */}
        <button
          type="button"
          onClick={aoRevelar}
          disabled={revelada}
          aria-hidden={revelada}
          tabIndex={revelada ? -1 : 0}
          aria-label={`Revelar a carta ${indice + 1}`}
          className={`carta-invocacao-face carta-invocacao-verso absolute inset-0 flex cursor-pointer items-center justify-center border border-holo-2/40 bg-panel-2 p-0 ${item.tipo === 'ouro' ? 'rounded-xl' : 'rounded-2xl'}`}
        >
          <Sigilo className={`carta-invocacao-selo text-holo-2/70 ${item.tipo === 'ouro' ? 'h-9 w-9' : 'h-[62%] w-[62%]'}`} />
        </button>
      </div>
    </li>
  )
}
