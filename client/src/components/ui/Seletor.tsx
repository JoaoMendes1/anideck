// client/src/components/ui/Seletor.tsx
// Lista de escolha com a cara do site. Substitui o <select> nativo, cujo seletor no
// Android abre num painel cinza do sistema, fora da paleta e da fonte do AniDeck.
// Segue o padrão "listbox" do WAI-ARIA: o botão anuncia a opção atual, as setas
// percorrem a lista, Enter escolhe e Esc fecha.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface OpcaoSeletor<T extends string | number> {
  valor: T
  rotulo: string
}

interface SeletorProps<T extends string | number> {
  valor: T
  opcoes: OpcaoSeletor<T>[]
  aoMudar: (valor: T) => void
  /** Classes do botão. O padrão serve para formulários. */
  className?: string
  id?: string
  'aria-label'?: string
  /** Texto quando o valor atual não está entre as opções. */
  vazio?: string
  /** Abre a lista para cima, para seletores perto do fim da tela. */
  paraCima?: boolean
}

const BOTAO_PADRAO =
  'w-full bg-panel-2 border border-line rounded-xl px-3 py-2.5 text-sm text-text hover:border-muted-2 focus-visible:border-holo-2'

export default function Seletor<T extends string | number>({
  valor,
  opcoes,
  aoMudar,
  className = BOTAO_PADRAO,
  id,
  'aria-label': rotuloAcessivel,
  vazio = 'Escolher',
  paraCima = false,
}: SeletorProps<T>) {
  const [aberto, setAberto] = useState(false)
  const [destaque, setDestaque] = useState(0)
  const raiz = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLUListElement>(null)
  const idLista = useId()
  const atual = opcoes.find(o => o.valor === valor)

  // Fecha ao tocar fora: a lista não é modal, então o resto da tela segue usável.
  useEffect(() => {
    if (!aberto) return
    const aoTocar = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false)
    }
    document.addEventListener('pointerdown', aoTocar)
    return () => document.removeEventListener('pointerdown', aoTocar)
  }, [aberto])

  // Mantém a opção destacada à vista quando a lista rola pelo teclado.
  useEffect(() => {
    if (!aberto) return
    const item = lista.current?.children[destaque] as HTMLElement | undefined
    item?.scrollIntoView?.({ block: 'nearest' })
  }, [aberto, destaque])

  function abrir() {
    setDestaque(Math.max(0, opcoes.findIndex(o => o.valor === valor)))
    setAberto(true)
  }

  function escolher(indice: number) {
    const opcao = opcoes[indice]
    if (opcao) aoMudar(opcao.valor)
    setAberto(false)
  }

  function aoTeclar(e: KeyboardEvent<HTMLButtonElement>) {
    if (!aberto) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        abrir()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setAberto(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setDestaque(i => Math.min(opcoes.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setDestaque(i => Math.max(0, i - 1))
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      escolher(destaque)
    } else if (e.key === 'Tab') {
      setAberto(false)
    }
  }

  return (
    <div ref={raiz} className="relative min-w-0">
      <button
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={idLista}
        aria-label={rotuloAcessivel}
        aria-activedescendant={aberto ? `${idLista}-${destaque}` : undefined}
        onClick={() => (aberto ? setAberto(false) : abrir())}
        onKeyDown={aoTeclar}
        className={`flex items-center justify-between gap-2 text-left cursor-pointer outline-none transition-colors ${className}`}
      >
        <span className="truncate">{atual?.rotulo ?? vazio}</span>
        <ChevronDown
          size={15}
          aria-hidden
          className={`shrink-0 text-muted-2 transition-transform duration-150 ${aberto ? 'rotate-180' : ''}`}
        />
      </button>
      {aberto && (
        <ul
          ref={lista}
          id={idLista}
          role="listbox"
          aria-label={rotuloAcessivel}
          className={`absolute left-0 z-[60] min-w-full w-max max-w-[min(20rem,calc(100vw-2rem))] max-h-72 overflow-y-auto overscroll-contain m-0 p-1.5 list-none rounded-xl border border-line bg-panel-2 shadow-[0_12px_32px_rgba(0,0,0,0.45)] ${
            paraCima ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {opcoes.map((opcao, i) => {
            const escolhida = opcao.valor === valor
            return (
              <li
                key={String(opcao.valor)}
                id={`${idLista}-${i}`}
                role="option"
                aria-selected={escolhida}
                onPointerEnter={() => setDestaque(i)}
                onClick={() => escolher(i)}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm cursor-pointer select-none ${
                  i === destaque ? 'bg-panel-3 text-text' : 'text-muted'
                } ${escolhida ? 'font-bold text-text' : ''}`}
              >
                <span>{opcao.rotulo}</span>
                {escolhida && <Check size={15} aria-hidden className="shrink-0 text-holo-1" />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
