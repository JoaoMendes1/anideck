// client/src/components/guilda/PainelHoje.tsx
// Painel "Hoje" da aba Aventura: quantas lutas restam em cada atividade do dia, com o que
// falta primeiro. Sem personagem ou com a leitura falhando, mostra os atalhos de sempre.
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronRight } from 'lucide-react'
import { buscarResumoDoDia, linhasDoDia, type ResumoDoDia } from '../../lib/rpg'
import { EVENTO_OURO } from '../../lib/hud'

export default function PainelHoje({ reserva }: { reserva: ReactNode }) {
  const [resumo, setResumo] = useState<ResumoDoDia | null | undefined>(undefined)

  useEffect(() => {
    let ativo = true
    const carregar = () => {
      buscarResumoDoDia().then((dados) => {
        if (ativo) setResumo(dados)
      })
    }
    carregar()
    window.addEventListener(EVENTO_OURO, carregar)
    return () => {
      ativo = false
      window.removeEventListener(EVENTO_OURO, carregar)
    }
  }, [])

  if (resumo === undefined) {
    return <div className="h-56 rounded-2xl border border-line bg-panel animate-pulse" aria-hidden="true" />
  }
  if (resumo === null) return <>{reserva}</>

  const linhas = linhasDoDia(resumo)
  return (
    <section aria-labelledby="titulo-painel-hoje" className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="m-0 text-xs text-muted-2">Combate e temporada</p>
          <h3 id="titulo-painel-hoje" className="m-0 mt-0.5 font-anton text-lg uppercase">Hoje na Guilda</h3>
        </div>
        <p className={`m-0 text-sm font-bold ${resumo.pendentes > 0 ? 'text-gold' : 'text-green'}`}>
          {resumo.pendentes === 0
            ? 'Tudo feito hoje'
            : resumo.pendentes === 1
              ? '1 atividade disponível'
              : `${resumo.pendentes} atividades disponíveis`}
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {linhas.map((linha) => (
          <li key={linha.chave}>
            <Link
              to={linha.para}
              className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                linha.feito
                  ? 'border-line bg-panel-2/40 text-muted hover:border-muted-2'
                  : 'border-gold/35 bg-gold/5 text-text hover:border-gold/70'
              }`}
            >
              {linha.feito ? (
                <CheckCircle2 size={18} className="shrink-0 text-green" aria-label="Feito" />
              ) : (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-gold" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold leading-tight">{linha.titulo}</span>
                <span className="block text-xs text-muted tabular-nums">{linha.progresso}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
