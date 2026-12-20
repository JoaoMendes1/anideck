// client/src/components/loja/Mercado.tsx
// Seção Mercado da Loja: equipamentos comprados com Ouro. A vitrine é separada pelo que o
// jogador pode fazer com cada item (comprar, juntar Ouro, esperar o nível, já tem), para o
// trancado não se misturar com o que está à venda. Comprar leva o item ao inventário;
// equipar fica no Personagem, onde está a comparação completa.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Check, FlaskConical, Lock, ShoppingCart, Star } from 'lucide-react'
import { useToast } from '../../contexts/ToastContext'
import {
  agruparMercado,
  comprarNoMercado,
  lerMercado,
  situacaoDaCompra,
  type EstadoMercado,
  type ItemDoMercado,
} from '../../lib/mercado'
import { ROTULO_DA_CLASSE, SLOTS_RPG, type SlotId } from '../../lib/rpg'
import { avaliarPeca, recomendada } from '../../lib/recomendacao'
import CartaoDePeca from '../equipamento/CartaoDePeca'
import Recolhido from '../equipamento/Recolhido'
import { useHeroiAtivo } from '../equipamento/useHeroiAtivo'
import IconeOuro from '../IconeOuro'

const TITULO_DO_GRUPO = 'm-0 text-sm font-bold text-text'
const GRADE = 'm-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3'

function CartaoDoItem({
  item,
  estado,
  heroi,
  recomendado,
  comprando,
  aoComprar,
}: {
  item: ItemDoMercado
  estado: EstadoMercado
  heroi: ReturnType<typeof useHeroiAtivo>
  recomendado?: boolean
  comprando: string | null
  aoComprar: (id: string, nome: string) => void
}) {
  const situacao = situacaoDaCompra(item, estado.ouro)
  const avaliacao = heroi.ficha ? avaliarPeca(item, heroi.ctx) : undefined
  return (
    <CartaoDePeca
      peca={item}
      serve={item.serve}
      bloqueado={item.bloqueado}
      avaliacao={avaliacao}
      recomendado={recomendado}
      nomeDoHeroi={heroi.nomeDoHeroi}
      nomeDoEquipado={heroi.ctx.equipados[item.slot]?.nome}
      classeDoHeroi={heroi.ctx.classe}
      catalogoDoConjunto={item.conjunto ? heroi.ctx.catalogo[item.conjunto] : undefined}
      pecasDoConjuntoAntes={item.conjunto ? heroi.ctx.pecasPorConjunto[item.conjunto] : undefined}
      comparar={!item.possui}
      rodape={
        <>
          <span className="inline-flex items-center gap-1.5 tabular-nums text-base font-extrabold text-gold">
            <IconeOuro size={16} /> {item.preco_ouro.toLocaleString('pt-BR')}
          </span>
          {situacao === 'possui' ? (
            <Link to="/personagem" className="inline-flex h-10 items-center gap-1.5 rounded-full border border-green/40 px-4 text-xs font-bold text-green">
              <Check size={14} aria-hidden="true" /> No inventário
            </Link>
          ) : situacao === 'bloqueado' ? (
            <span className="inline-flex h-10 items-center gap-1.5 rounded-full border border-dashed border-line px-4 text-xs font-bold text-muted">
              <Lock size={13} aria-hidden="true" /> Libera no nível {item.nivel_minimo}
            </span>
          ) : situacao === 'sem_ouro' ? (
            <span className="inline-flex h-10 items-center gap-1.5 rounded-full border border-gold/30 px-4 text-xs font-bold text-gold/80">
              Faltam {(item.preco_ouro - estado.ouro).toLocaleString('pt-BR')} de Ouro
            </span>
          ) : (
            <button
              type="button"
              onClick={() => aoComprar(item.id, item.nome)}
              disabled={comprando !== null}
              aria-label={`Comprar ${item.nome} por ${item.preco_ouro} de Ouro`}
              className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-extrabold disabled:cursor-wait disabled:opacity-60 ${
                item.serve === false ? 'border border-line text-muted' : 'bg-gold text-void'
              }`}
            >
              <ShoppingCart size={14} aria-hidden="true" />
              {comprando === item.id ? 'Comprando…' : 'Comprar'}
            </button>
          )}
        </>
      }
    />
  )
}

export default function Mercado() {
  const { showToast } = useToast()
  const [estado, setEstado] = useState<EstadoMercado | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [slot, setSlot] = useState<SlotId | 'todos'>('todos')
  const [comprando, setComprando] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    const lido = await lerMercado()
    setFalhou(!lido)
    if (lido) setEstado(lido)
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  // Só os tipos que têm item à venda: filtro que leva a uma lista vazia só confunde.
  const filtros = useMemo(() => {
    const comItem = new Set((estado?.itens ?? []).map((i) => i.slot))
    return [{ id: 'todos' as const, rotulo: 'Todos' }, ...SLOTS_RPG.filter((s) => comItem.has(s.id)).map((s) => ({ id: s.id, rotulo: s.rotulo }))]
  }, [estado])

  const heroi = useHeroiAtivo()
  const { ficha, ctx } = heroi
  const grupos = useMemo(
    () =>
      agruparMercado(
        (estado?.itens ?? []).filter((i) => slot === 'todos' || i.slot === slot),
        estado?.ouro ?? 0,
        ficha
          ? (i) => {
              const a = avaliarPeca(i, ctx)
              return { pontos: a.pontos, recomendado: recomendada(a) }
            }
          : undefined,
      ),
    [estado, slot, ficha, ctx],
  )

  const comprar = async (id: string, nome: string) => {
    if (comprando) return
    setComprando(id)
    const r = await comprarNoMercado(id)
    setComprando(null)
    if (!r.ok) {
      showToast(r.erro, 'error')
      return
    }
    showToast(`${nome} está no seu inventário. Equipe pelo Personagem.`, 'success')
    carregar()
    heroi.recarregar()
  }

  if (falhou && !estado) {
    return <p className="m-0 rounded-2xl border border-line bg-panel p-6 text-center text-sm text-muted">O Mercado não abriu agora. Tente de novo em instantes.</p>
  }
  if (!estado) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-32 rounded-2xl border border-line bg-panel shimmer" />
        ))}
      </div>
    )
  }

  const cartoes = (lista: ItemDoMercado[], recomendados = false) => (
    <ul className={GRADE}>
      {lista.map((item) => (
        <CartaoDoItem key={item.id} item={item} estado={estado} heroi={heroi} recomendado={recomendados} comprando={comprando} aoComprar={comprar} />
      ))}
    </ul>
  )
  const vazio =
    grupos.recomendados.length + grupos.podeComprar.length + grupos.junteOuro.length + grupos.liberaDepois.length + grupos.noInventario.length + grupos.outrasClasses.length === 0
  const nomeDaClasse = ctx.classe ? ROTULO_DA_CLASSE[ctx.classe] ?? ctx.classe : undefined

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-gold/5 px-4 py-3">
        <div className="flex flex-col gap-1">
          <span className="inline-flex items-baseline gap-2 font-anton text-2xl leading-none text-gold">
            <IconeOuro size={20} /> {estado.ouro.toLocaleString('pt-BR')}
            <span className="font-sans text-xs font-bold text-muted">de Ouro</span>
          </span>
          <span className="text-xs text-muted">
            {heroi.nomeDoHeroi && nomeDaClasse ? (
              <>
                Vitrine montada para <strong className="text-text">{heroi.nomeDoHeroi}</strong>, {nomeDaClasse.toLowerCase()} de nível {estado.nivel}.
              </>
            ) : (
              <>Você está no nível {estado.nivel}.</>
            )}{' '}
            Ganhe Ouro em expedições, masmorras e duelos.
          </span>
        </div>
        <Link to="/expedicoes" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-panel px-3 text-xs font-bold text-text">
          <FlaskConical size={13} className="text-mana" aria-hidden="true" /> Poções, Pousada e Fonte
        </Link>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Filtrar por tipo de equipamento">
        {filtros.map((f) => {
          const ativo = slot === f.id
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => setSlot(f.id)}
              className={`h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-4 text-sm font-bold ${
                ativo ? 'bg-gold text-void' : 'border border-line bg-panel text-muted hover:text-text'
              }`}
            >
              {f.rotulo}
            </button>
          )
        })}
      </div>

      {vazio && <p className="m-0 rounded-2xl border border-line bg-panel p-6 text-center text-sm text-muted">Nada à venda neste tipo por enquanto.</p>}

      {grupos.recomendados.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="titulo-recomendados">
          <h2 id="titulo-recomendados" className="m-0 flex items-center gap-1.5 text-sm font-bold text-holo-1">
            <Star size={15} className="fill-holo-1" aria-hidden="true" /> Melhores para {heroi.nomeDoHeroi ?? 'o seu herói'} agora
          </h2>
          <p className="m-0 text-xs text-muted">Comparados com o que ele veste, pesando o que a classe dele aproveita e os conjuntos.</p>
          {cartoes(grupos.recomendados, true)}
        </section>
      )}

      {grupos.podeComprar.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Pode comprar">
          <h2 className={TITULO_DO_GRUPO}>Pode comprar agora</h2>
          {cartoes(grupos.podeComprar)}
        </section>
      )}

      {grupos.junteOuro.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Junte Ouro">
          <h2 className={TITULO_DO_GRUPO}>Junte Ouro para comprar</h2>
          {cartoes(grupos.junteOuro)}
        </section>
      )}

      {grupos.liberaDepois.length > 0 && (
        <Recolhido titulo={`Libera em níveis mais altos (${grupos.liberaDepois.length})`} icone={<Lock size={14} aria-hidden="true" />}>
          {cartoes(grupos.liberaDepois)}
        </Recolhido>
      )}

      {grupos.noInventario.length > 0 && (
        <Recolhido titulo={`Você já tem (${grupos.noInventario.length})`} icone={<Check size={14} aria-hidden="true" />}>
          {cartoes(grupos.noInventario)}
        </Recolhido>
      )}

      {grupos.outrasClasses.length > 0 && (
        <Recolhido titulo={`De outras classes (${grupos.outrasClasses.length})`} icone={<Ban size={14} aria-hidden="true" />}>
          <p className="m-0 mb-3 text-xs text-muted">
            {nomeDaClasse ? `Seu herói é ${nomeDaClasse}: estas peças não somam nada nele.` : 'Estas peças não somam nada no seu herói.'} Servem para outro herói do seu elenco.
          </p>
          {cartoes(grupos.outrasClasses)}
        </Recolhido>
      )}
    </div>
  )
}
