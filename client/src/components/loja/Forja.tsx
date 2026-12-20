// client/src/components/loja/Forja.tsx
// Forja do Brokk: os materiais do jogador e as receitas. Forjar gasta Ouro e materiais e
// entrega o item no inventário, sem sorte. As receitas da classe do herói ativo vêm antes,
// com as melhores para ele no topo; as de outras classes ficam recolhidas no fim.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Check, Hammer, Lock, Star } from 'lucide-react'
import { useToast } from '../../contexts/ToastContext'
import {
  MATERIAIS,
  agruparReceitas,
  faltaParaForjar,
  forjar,
  lerForja,
  nomeDoMaterial,
  receitaServe,
  type EstadoForja,
  type ReceitaDaForja,
} from '../../lib/forja'
import { ROTULO_DA_CLASSE, SLOTS_RPG, type SlotId } from '../../lib/rpg'
import { avaliarPeca, recomendada } from '../../lib/recomendacao'
import { arteDoMaterial } from '../../lib/artesRpg'
import IconeOuro from '../IconeOuro'
import CartaoDePeca from '../equipamento/CartaoDePeca'
import Recolhido from '../equipamento/Recolhido'
import { useHeroiAtivo } from '../equipamento/useHeroiAtivo'

const GRADE = 'm-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3'
const TITULO_DO_GRUPO = 'm-0 text-sm font-bold text-text'

function IconeDoMaterial({ id }: { id: string }) {
  const arte = arteDoMaterial(id)
  return arte ? <img src={arte} alt="" aria-hidden="true" loading="lazy" className="h-full w-full object-contain" /> : null
}

/** O custo da receita, uma linha por ingrediente: quanto precisa e quanto o jogador tem. */
function CustoDaReceita({ receita, estado }: { receita: ReceitaDaForja; estado: EstadoForja }) {
  const linhas = [
    { id: 'ouro', nome: 'Ouro', precisa: receita.ouro, tem: estado.ouro },
    ...Object.entries(receita.materiais).map(([id, precisa]) => ({ id, nome: nomeDoMaterial(id), precisa, tem: estado.materiais[id] ?? 0 })),
  ]
  return (
    <div className="flex flex-col gap-1">
      <p className="m-0 text-xs font-semibold text-muted">Para forjar</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {linhas.map((l) => {
          const basta = l.tem >= l.precisa
          return (
            <li key={l.id} className="flex items-center gap-2 rounded-lg bg-void/40 py-1 pr-2 pl-1 text-xs">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                {l.id === 'ouro' ? <IconeOuro size={16} /> : <IconeDoMaterial id={l.id} />}
              </span>
              <span className="min-w-0 flex-1 truncate text-text">
                <strong className="tabular-nums font-extrabold">{l.precisa.toLocaleString('pt-BR')}</strong> {l.nome}
              </span>
              {basta ? (
                <span className="inline-flex shrink-0 items-center gap-1 tabular-nums font-semibold text-green">
                  <Check size={12} aria-hidden="true" /> tem {l.tem.toLocaleString('pt-BR')}
                </span>
              ) : (
                <span className="shrink-0 tabular-nums font-bold text-coral">faltam {(l.precisa - l.tem).toLocaleString('pt-BR')}</span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function Forja() {
  const { showToast } = useToast()
  const [estado, setEstado] = useState<EstadoForja | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [forjando, setForjando] = useState<string | null>(null)
  const [slot, setSlot] = useState<SlotId | 'todos'>('todos')
  const heroi = useHeroiAtivo()
  const { ficha, ctx } = heroi

  const carregar = useCallback(async () => {
    const lido = await lerForja()
    setFalhou(!lido)
    if (lido) setEstado(lido)
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const serve = useCallback((r: ReceitaDaForja) => receitaServe(r, ctx.classe), [ctx.classe])

  const filtros = useMemo(() => {
    const comReceita = new Set((estado?.receitas ?? []).map((r) => r.slot))
    return [{ id: 'todos' as const, rotulo: 'Todas' }, ...SLOTS_RPG.filter((s) => comReceita.has(s.id)).map((s) => ({ id: s.id, rotulo: s.rotulo }))]
  }, [estado])

  const grupos = useMemo(() => {
    if (!estado) return null
    return agruparReceitas(
      estado.receitas.filter((r) => slot === 'todos' || r.slot === slot),
      estado,
      serve,
      ficha
        ? (r) => {
            const a = avaliarPeca(r, ctx)
            return { pontos: a.pontos, recomendado: recomendada(a) }
          }
        : undefined,
    )
  }, [estado, slot, serve, ficha, ctx])

  const aoForjar = async (r: ReceitaDaForja) => {
    if (forjando) return
    setForjando(r.id)
    const resposta = await forjar(r.id)
    setForjando(null)
    if (!resposta.ok) {
      showToast(resposta.erro, 'error')
      return
    }
    showToast(`O Brokk forjou ${r.nome}. Equipe pelo Personagem.`, 'success')
    carregar()
    heroi.recarregar()
  }

  if (falhou && !estado) {
    return (
      <p className="m-0 rounded-2xl border border-line bg-panel p-6 text-center text-sm text-muted">
        A Forja não abriu agora. Tente de novo em instantes.
      </p>
    )
  }
  if (!estado || !grupos) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-40 rounded-2xl border border-line bg-panel shimmer" />
        ))}
      </div>
    )
  }

  const nomeDaClasse = ctx.classe ? ROTULO_DA_CLASSE[ctx.classe] ?? ctx.classe : undefined
  const cartoes = (lista: ReceitaDaForja[], recomendadas = false) => (
    <ul className={GRADE}>
      {lista.map((r) => {
        const falta = faltaParaForjar(r, estado)
        const pronto = falta.ouro === 0 && Object.keys(falta.materiais).length === 0
        const serveAoHeroi = serve(r)
        const avaliacao = ficha ? avaliarPeca(r, ctx) : undefined
        return (
          <CartaoDePeca
            key={r.id}
            peca={r}
            serve={ctx.classe || typeof r.serve === 'boolean' ? serveAoHeroi : undefined}
            bloqueado={r.bloqueado}
            avaliacao={avaliacao}
            recomendado={recomendadas}
            nomeDoHeroi={heroi.nomeDoHeroi}
            nomeDoEquipado={ctx.equipados[r.slot]?.nome}
            classeDoHeroi={ctx.classe}
            catalogoDoConjunto={r.conjunto ? ctx.catalogo[r.conjunto] : undefined}
            pecasDoConjuntoAntes={r.conjunto ? ctx.pecasPorConjunto[r.conjunto] : undefined}
            comparar={!r.possui}
            extra={!r.possui && <CustoDaReceita receita={r} estado={estado} />}
            rodape={
              r.possui ? (
                <Link to="/personagem" className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-full border border-green/40 px-4 text-xs font-bold text-green">
                  <Check size={14} aria-hidden="true" /> Você já tem
                </Link>
              ) : r.bloqueado ? (
                <span className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-full border border-dashed border-line px-4 text-xs font-bold text-muted">
                  <Lock size={13} aria-hidden="true" /> Libera no nível {r.nivel_minimo}
                </span>
              ) : pronto ? (
                <button
                  type="button"
                  onClick={() => aoForjar(r)}
                  disabled={forjando !== null}
                  className={`ml-auto inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-5 text-sm font-extrabold disabled:cursor-wait disabled:opacity-60 ${
                    serveAoHeroi ? 'bg-gold text-void' : 'border border-line text-muted'
                  }`}
                >
                  <Hammer size={15} aria-hidden="true" /> {forjando === r.id ? 'Forjando…' : 'Forjar'}
                </button>
              ) : (
                <span className="ml-auto inline-flex h-10 items-center rounded-full border border-line px-4 text-xs font-bold text-muted">
                  Faltam materiais ou Ouro
                </span>
              )
            }
          />
        )
      })}
    </ul>
  )
  const vazio = Object.values(grupos).every((l) => l.length === 0)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 rounded-2xl border border-gold/30 bg-gold/5 px-4 py-3">
        <span className="inline-flex items-baseline gap-2 font-anton text-2xl leading-none text-gold">
          <IconeOuro size={20} /> {estado.ouro.toLocaleString('pt-BR')}
          <span className="font-sans text-xs font-bold text-muted">de Ouro</span>
        </span>
        <p className="m-0 text-xs leading-snug text-muted">
          Materiais caem nas vitórias de expedição e de masmorra. Cópias repetidas viram materiais quando você as desmonta no Personagem.
        </p>
      </div>

      <section className="flex flex-col gap-2" aria-labelledby="titulo-materiais">
        <h2 id="titulo-materiais" className={TITULO_DO_GRUPO}>
          Seus materiais
        </h2>
        <ul className="m-0 grid list-none grid-cols-4 gap-1.5 p-0 sm:grid-cols-6 lg:grid-cols-11">
          {MATERIAIS.map((m) => {
            const qtd = estado.materiais[m.id] ?? 0
            return (
              <li
                key={m.id}
                title={m.nome}
                className={`flex flex-col items-center gap-0.5 rounded-xl border px-1 py-1.5 text-center ${qtd > 0 ? 'border-line bg-panel' : 'border-line/40 bg-panel/30 opacity-50'}`}
              >
                <span className="h-9 w-9">
                  <IconeDoMaterial id={m.id} />
                </span>
                <span className="tabular-nums text-sm font-extrabold leading-none text-gold">{qtd}</span>
                <span className="line-clamp-2 text-[0.7rem] leading-tight text-muted">{m.nome}</span>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Filtrar receitas por tipo">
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

      {vazio && <p className="m-0 rounded-2xl border border-line bg-panel p-6 text-center text-sm text-muted">O Brokk não tem receitas deste tipo.</p>}

      {grupos.recomendadas.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="titulo-forja-recomendadas">
          <h2 id="titulo-forja-recomendadas" className="m-0 flex items-center gap-1.5 text-sm font-bold text-holo-1">
            <Star size={15} className="fill-holo-1" aria-hidden="true" /> Melhores para {heroi.nomeDoHeroi ?? 'o seu herói'}
          </h2>
          {cartoes(grupos.recomendadas, true)}
        </section>
      )}
      {grupos.prontas.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Prontas para forjar">
          <h2 className={TITULO_DO_GRUPO}>Prontas para forjar</h2>
          {cartoes(grupos.prontas)}
        </section>
      )}
      {grupos.faltaMaterial.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Faltam materiais">
          <h2 className={TITULO_DO_GRUPO}>Junte materiais</h2>
          {cartoes(grupos.faltaMaterial)}
        </section>
      )}
      {grupos.liberaDepois.length > 0 && (
        <Recolhido titulo={`Libera em níveis mais altos (${grupos.liberaDepois.length})`} icone={<Lock size={14} aria-hidden="true" />}>
          {cartoes(grupos.liberaDepois)}
        </Recolhido>
      )}
      {grupos.jaTem.length > 0 && (
        <Recolhido titulo={`Você já tem (${grupos.jaTem.length})`} icone={<Check size={14} aria-hidden="true" />}>
          {cartoes(grupos.jaTem)}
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
