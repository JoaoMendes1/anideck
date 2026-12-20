// client/src/components/equipamento/CartaoDePeca.tsx
// O cartão de uma peça de equipamento, igual no Mercado, na Forja e na lista de itens do
// Personagem: arte, nome, para qual classe é, atributos, conjunto e o que muda em relação ao
// que o herói veste. O rodapé (preço, custo, botões) vem de quem usa o cartão.
import type { ReactNode } from 'react'
import { Star, TriangleAlert } from 'lucide-react'
import { SLOTS_RPG, estiloDaRaridade, type Raridade, type SlotId } from '../../lib/rpg'
import { diferencasRelevantes, type Avaliacao, type ConjuntoDoCatalogo, type PecaAvaliavel } from '../../lib/recomendacao'
import IconeDoItem from '../rpg/IconeDoItem'
import SeloDaClasse from './SeloDaClasse'
import SeloDoConjunto from './SeloDoConjunto'

export interface PecaDoCartao extends PecaAvaliavel {
  id: string
  nome: string
  slot: SlotId
  raridade: Raridade | string
  nivel_minimo: number
  classes?: string[] | null
}

function AtributosDaPeca({ peca, classe }: { peca: PecaDoCartao; classe?: string }) {
  const zero = { vida: 0, ataque: 0, defesa: 0, magia: 0, velocidade: 0, critico_por_mil: 0, dano_critico: 0, esquiva_por_mil: 0 }
  const valores = { ...zero, vida: peca.vida, ataque: peca.ataque, defesa: peca.defesa, magia: peca.magia ?? 0, velocidade: peca.velocidade ?? 0, critico_por_mil: peca.critico_por_mil ?? 0, dano_critico: peca.dano_critico ?? 0, esquiva_por_mil: peca.esquiva_por_mil ?? 0 }
  const lista = diferencasRelevantes(valores, classe).filter((a) => a.valor > 0)
  if (lista.length === 0) return <p className="m-0 text-xs text-muted">Sem atributos</p>
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Atributos">
      {lista.map((a) => {
        const [valor, ...rotulo] = a.texto.split(' ')
        return (
          <li key={a.atributo} className="inline-flex items-baseline gap-1 rounded-lg bg-void/50 px-2 py-1 text-xs">
            <strong className="tabular-nums text-sm font-extrabold text-text">{valor}</strong>
            <span className="text-muted">{rotulo.join(' ')}</span>
          </li>
        )
      })}
    </ul>
  )
}

export default function CartaoDePeca({
  peca,
  serve,
  bloqueado,
  avaliacao,
  recomendado,
  nomeDoHeroi,
  nomeDoEquipado,
  classeDoHeroi,
  catalogoDoConjunto,
  pecasDoConjuntoAntes,
  sufixoDoNome,
  descricao,
  avisos,
  extra,
  rodape,
  comparar = true,
}: {
  peca: PecaDoCartao
  serve?: boolean
  bloqueado?: boolean
  avaliacao?: Avaliacao
  recomendado?: boolean
  nomeDoHeroi?: string
  /** Nome do que o herói veste no slot, para a comparação. */
  nomeDoEquipado?: string
  classeDoHeroi?: string
  catalogoDoConjunto?: ConjuntoDoCatalogo
  /** Peças do conjunto em uso sem contar esta (quando não há avaliação). */
  pecasDoConjuntoAntes?: number
  sufixoDoNome?: ReactNode
  descricao?: string
  avisos?: ReactNode
  extra?: ReactNode
  rodape: ReactNode
  comparar?: boolean
}) {
  const estilo = estiloDaRaridade(peca.raridade)
  const rotuloSlot = SLOTS_RPG.find((s) => s.id === peca.slot)?.rotulo ?? ''
  const mudancas = avaliacao && comparar && serve !== false ? diferencasRelevantes(avaliacao.diferenca, classeDoHeroi) : []
  const pecasDoConjunto = avaliacao?.conjunto?.pecasDepois ?? (pecasDoConjuntoAntes ?? 0) + 1
  return (
    <li
      className={`relative flex flex-col gap-3 rounded-2xl border p-3 ${estilo.borda} ${estilo.fundo} ${
        recomendado ? 'ring-2 ring-holo-1/70 ring-offset-2 ring-offset-void' : ''
      }`}
    >
      {recomendado && (
        <p className="m-0 -mx-3 -mt-3 flex items-center gap-1.5 rounded-t-2xl bg-holo-1/15 px-3 py-1.5 text-xs font-bold text-holo-1">
          <Star size={13} className="fill-holo-1" aria-hidden="true" />
          Recomendado{nomeDoHeroi ? ` para ${nomeDoHeroi}` : ''}
        </p>
      )}

      <div className="flex items-start gap-3">
        <span
          className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-void/70 ${estilo.borda} ${estilo.texto} ${
            serve === false ? 'grayscale-[60%]' : ''
          }`}
        >
          <IconeDoItem id={peca.id} slot={peca.slot} tamanho={28} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`m-0 text-base font-bold leading-tight ${estilo.texto}`}>
            {peca.nome}
            {sufixoDoNome}
          </p>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className={`font-semibold ${estilo.texto}`}>{estilo.rotulo}</span>
            <span className="text-muted">{rotuloSlot}</span>
            <span className={bloqueado ? 'font-semibold text-coral' : 'text-muted'}>Nível {peca.nivel_minimo}</span>
          </p>
          <div className="mt-1.5">
            <SeloDaClasse classes={peca.classes} serve={serve} />
          </div>
        </div>
      </div>

      {descricao && <p className="m-0 text-xs italic leading-snug text-muted">{descricao}</p>}

      <AtributosDaPeca peca={peca} classe={classeDoHeroi} />

      {recomendado && avaliacao && avaliacao.motivosAlemDosAtributos.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-0.5 border-l-2 border-holo-1/60 p-0 pl-2.5">
          {avaliacao.motivosAlemDosAtributos.map((m) => (
            <li key={m} className="text-xs text-text">
              {m}
            </li>
          ))}
        </ul>
      )}

      {mudancas.length > 0 &&
        (nomeDoEquipado ? (
          <div className="flex flex-col gap-1">
            <p className="m-0 text-xs text-muted">Trocando {nomeDoEquipado} por esta:</p>
            <ul className="m-0 flex list-none flex-wrap gap-1 p-0" aria-label="Diferença para o que você usa">
              {mudancas.map((d) => (
                <li
                  key={d.atributo}
                  className={`rounded-md px-1.5 py-0.5 tabular-nums text-xs font-bold ${d.valor > 0 ? 'bg-green/10 text-green' : 'bg-coral/10 text-coral'}`}
                >
                  {d.texto}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="m-0 text-xs text-green">Seu herói está sem {rotuloSlot.toLowerCase()}: tudo isso soma direto.</p>
        ))}

      {avaliacao?.perde && comparar && serve !== false && !bloqueado && (
        <p className="m-0 flex items-start gap-1.5 text-xs font-semibold text-gold">
          <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
          Desliga o bônus de {avaliacao.perde.faixa} peças do conjunto {avaliacao.perde.nome}
        </p>
      )}

      {peca.conjunto && (
        <SeloDoConjunto id={peca.conjunto} catalogo={catalogoDoConjunto} pecasEmUso={pecasDoConjunto} ativa={avaliacao?.conjunto?.ativa} />
      )}

      {avisos}
      {extra}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5">{rodape}</div>
    </li>
  )
}
