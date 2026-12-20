// client/src/components/personagem/EscolhaDeItem.tsx
// A lista de itens de um slot, aberta no lugar do toque, sem rolar a página.
//
// Desktop: um painel flutuante sobre a arte, ao lado da coluna do slot tocado.
// Celular: uma folha que sobe da base da tela, por cima de tudo (portal no body, para nenhum
// ancestral com transform ou overflow mudar a referência do `fixed`).
// Fecha no X, no Esc e no toque fora. A troca é conferida e gravada no servidor.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ban, Check, Coins, Hammer, Lock, Recycle, Sparkles, X } from 'lucide-react'
import {
  SLOTS_RPG,
  aprimorarItem,
  equiparItemRPG,
  obterEquipamentos,
  textoDosRequisitos,
  SINTONIA,
  type EstadoEquipamento,
  type ItemDoInventario,
  type SlotId,
} from '../../lib/rpg'
import { contextoDoEstado, organizarSlot } from '../../lib/recomendacao'
import { membroDoElenco } from '../../lib/personagem'
import CartaoDePeca from '../equipamento/CartaoDePeca'
import Recolhido from '../equipamento/Recolhido'
import SeloDaClasse from '../equipamento/SeloDaClasse'
import IconeOuro from '../IconeOuro'
import { desmontarRepetido, textoDosMateriais, valorDeVenda, venderRepetido } from '../../lib/forja'

// Arma, elmo, armadura e luvas ficam na coluna da esquerda; o painel abre à direita delas.
// Repete as colunas de SlotsDoPersonagem.
const SLOTS_DA_ESQUERDA: SlotId[] = ['arma', 'elmo', 'armadura', 'luvas']
const CONSULTA_DESKTOP = '(min-width: 1024px)'

function useDesktop(): boolean {
  const consultar = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_DESKTOP).matches
  const [desktop, setDesktop] = useState(consultar)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(CONSULTA_DESKTOP)
    const mudar = () => setDesktop(mq.matches)
    mq.addEventListener('change', mudar)
    return () => mq.removeEventListener('change', mudar)
  }, [])
  return desktop
}

export default function EscolhaDeItem({
  estado,
  slot,
  aoFechar,
  aoAtualizar,
}: {
  estado: EstadoEquipamento
  slot: SlotId
  aoFechar: () => void
  aoAtualizar: (estado: EstadoEquipamento) => void
}) {
  const desktop = useDesktop()
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const painelRef = useRef<HTMLDivElement>(null)

  // Desktop: tocar fora do painel fecha. O toque num slot fica de fora: ele troca o slot aberto.
  useEffect(() => {
    if (!desktop) return
    const aoTocar = (e: PointerEvent) => {
      const alvo = e.target as Element | null
      if (!alvo || painelRef.current?.contains(alvo) || alvo.closest('[data-slot-rpg]')) return
      aoFechar()
    }
    document.addEventListener('pointerdown', aoTocar)
    return () => document.removeEventListener('pointerdown', aoTocar)
  }, [desktop, aoFechar])

  useEffect(() => {
    setErro('')
    setAviso('')
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [slot, aoFechar])

  const trocar = async (itemId: string, copia?: number) => {
    if (salvando) return
    setErro('')
    setSalvando(true)
    const resultado = copia ? await equiparItemRPG(slot, itemId, copia) : await equiparItemRPG(slot, itemId)
    setSalvando(false)
    if (resultado.dados) {
      aoAtualizar(resultado.dados)
      aoFechar()
      return
    }
    setErro(resultado.erro ?? 'Não foi possível trocar o equipamento agora.')
  }

  // Aprimorar não fecha a lista: o jogador costuma subir mais de um nível seguido.
  const aprimorar = async (itemId: string, copia?: number) => {
    if (salvando) return
    setErro('')
    setSalvando(true)
    const resultado = copia ? await aprimorarItem(itemId, copia) : await aprimorarItem(itemId)
    setSalvando(false)
    if (resultado.dados) {
      aoAtualizar(resultado.dados)
      return
    }
    setErro(resultado.erro ?? 'Não foi possível aprimorar agora.')
  }
  // Vender ou desmontar tira uma cópia repetida; a última nunca sai (o banco confere).
  const tirarCopia = async (itemId: string, nome: string, acao: 'vender' | 'desmontar') => {
    if (salvando) return
    setErro('')
    setAviso('')
    setSalvando(true)
    const resposta = acao === 'vender' ? await venderRepetido(itemId) : await desmontarRepetido(itemId)
    if (!resposta.ok) {
      setSalvando(false)
      setErro(resposta.erro)
      return
    }
    const novo = await obterEquipamentos()
    setSalvando(false)
    if (novo) aoAtualizar(novo)
    setAviso(
      'ouro_ganho' in resposta.dados
        ? `Vendeu uma cópia de ${nome} por ${resposta.dados.ouro_ganho} de Ouro.`
        : `Desmontou uma cópia de ${nome}: ${textoDosMateriais(resposta.dados.materiais)}. Use na Forja da Loja.`,
    )
  }
  const ouro = estado.ouro ?? 0

  const rotulo = SLOTS_RPG.find((s) => s.id === slot)?.rotulo ?? ''
  const noSlot = estado.slots.find((s) => s.slot === slot)?.item
  const opcoes = estado.inventario.filter((i) => i.slot === slot)
  const lado = SLOTS_DA_ESQUERDA.includes(slot) ? 'left-20 lg:left-24' : 'right-20 lg:right-24'

  const ctx = contextoDoEstado(estado)
  const organizado = organizarSlot(opcoes, ctx)
  const nomeDoHeroi = estado.personagem_base ? membroDoElenco(estado.personagem_base).nome : undefined

  const cartao = (item: ItemDoInventario, recomendado = false) => {
    const nivel = item.aprimoramento ?? 0
    const custo = item.custo_aprimorar ?? 0
    const emUsoOutros = item.em_uso_outros ?? 0
    const semCopiaLivre = !item.equipado && emUsoOutros >= item.quantidade
    const copiasLivres = Math.max(0, item.quantidade - (item.equipado ? 1 : 0) - emUsoOutros)
    const emUsoPorTexto =
      item.em_uso_detalhes && item.em_uso_detalhes.length > 0
        ? item.em_uso_detalhes.map((d) => (d.aprimoramento > 0 ? `${d.heroi} (+${d.aprimoramento})` : d.heroi)).join(', ')
        : (item.em_uso_por ?? []).join(', ') || 'outro personagem'
    const copiaAlvo = item.copia_alvo && item.copia_alvo > 0 ? item.copia_alvo : undefined
    const podeComparar = !item.equipado && !semCopiaLivre && !item.bloqueado && !item.nao_serve && !item.falta_requisito
    return (
      <CartaoDePeca
        key={item.id}
        peca={item}
        serve={!item.nao_serve}
        bloqueado={item.bloqueado}
        avaliacao={organizado.avaliacoes[item.id]}
        recomendado={recomendado}
        nomeDoHeroi={nomeDoHeroi}
        nomeDoEquipado={noSlot?.nome}
        classeDoHeroi={ctx.classe}
        catalogoDoConjunto={item.conjunto ? ctx.catalogo[item.conjunto] : undefined}
        pecasDoConjuntoAntes={item.conjunto ? ctx.pecasPorConjunto[item.conjunto] : undefined}
        comparar={podeComparar}
        descricao={item.descricao}
        sufixoDoNome={
          <>
            {nivel > 0 && <span className="ml-1.5 tabular-nums text-sm text-gold">+{nivel}</span>}
            {item.quantidade > 1 && <span className="ml-1.5 tabular-nums text-xs text-muted">×{item.quantidade}</span>}
          </>
        }
        avisos={
          (item.falta_requisito || (item.requisitos && textoDosRequisitos(item.requisitos)) || emUsoOutros > 0 || item.em_sintonia) && (
            <div className="flex flex-col gap-0.5">
              {item.requisitos && textoDosRequisitos(item.requisitos) && (
                <p className={`m-0 text-xs ${item.falta_requisito ? 'font-bold text-coral' : 'text-muted'}`}>
                  {item.falta_requisito ?? `Requisito: ${textoDosRequisitos(item.requisitos)}`}
                </p>
              )}
              {emUsoOutros > 0 && (
                <p className="m-0 text-xs font-bold text-gold">
                  {item.equipado ? `Outra cópia em uso por ${emUsoPorTexto}` : `Em uso por ${emUsoPorTexto}`}
                  {!item.equipado && item.quantidade > 1 && copiasLivres > 0 ? `. ${copiasLivres} ${copiasLivres === 1 ? 'cópia livre' : 'cópias livres'}.` : ''}
                </p>
              )}
              {item.em_sintonia && (
                <p className="m-0 inline-flex items-center gap-1 text-xs font-bold text-gold">
                  <Sparkles size={11} aria-hidden="true" /> Sintonia: +{SINTONIA.bonusPct}% no seu herói
                </p>
              )}
            </div>
          )
        }
        extra={
          <>
            {item.quantidade > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-void/40 px-2 py-1.5 tabular-nums text-xs">
                <span className="text-muted">
                  {copiasLivres === 0 ? 'Todas as cópias estão equipadas' : item.quantidade - 1 === 1 ? '1 cópia repetida' : `${item.quantidade - 1} cópias repetidas`}
                </span>
                <span className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => tirarCopia(item.id, item.nome, 'vender')}
                    disabled={salvando || copiasLivres === 0}
                    aria-label={`Vender uma cópia de ${item.nome} por ${valorDeVenda(item.raridade)} de Ouro`}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-gold/50 px-3 font-bold text-gold hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Coins size={12} aria-hidden="true" /> +{valorDeVenda(item.raridade)}
                  </button>
                  <button
                    type="button"
                    onClick={() => tirarCopia(item.id, item.nome, 'desmontar')}
                    disabled={salvando || copiasLivres === 0}
                    aria-label={`Desmontar uma cópia de ${item.nome} em materiais da Forja`}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-holo-2/50 px-3 font-bold text-holo-2 hover:bg-holo-2/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Recycle size={12} aria-hidden="true" /> Desmontar
                  </button>
                </span>
              </div>
            )}
            {item.aprimoramento_maximo !== undefined && !item.nao_serve && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-void/40 px-2 py-1.5 tabular-nums text-xs">
                <span className="text-muted">
                  Aprimoramento +{nivel} de +{item.aprimoramento_maximo}
                </span>
                {custo > 0 ? (
                  <button
                    type="button"
                    onClick={() => aprimorar(item.id, copiaAlvo)}
                    disabled={salvando || ouro < custo || semCopiaLivre}
                    title={semCopiaLivre ? `Troque para quem usa (${emUsoPorTexto}) ou desequipe para aprimorar` : undefined}
                    aria-label={`Aprimorar ${item.nome} para +${nivel + 1} por ${custo} de Ouro`}
                    className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-gold/50 px-3 font-bold text-gold hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Hammer size={12} aria-hidden="true" /> +{nivel + 1} por {custo}
                  </button>
                ) : (
                  <span className="font-bold text-gold">no máximo</span>
                )}
              </div>
            )}
          </>
        }
        rodape={
          item.equipado ? (
            <>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-green">
                <Check size={13} aria-hidden="true" /> Equipado agora
              </span>
              <button
                type="button"
                onClick={() => trocar('')}
                disabled={salvando}
                className="h-10 shrink-0 cursor-pointer rounded-full border border-line px-4 text-xs font-bold text-muted hover:text-text disabled:cursor-wait disabled:opacity-60"
              >
                Remover
              </button>
            </>
          ) : semCopiaLivre ? (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold text-gold" title={`Este equipamento está em uso por ${emUsoPorTexto}`}>
              <Lock size={12} aria-hidden="true" /> em uso
            </span>
          ) : item.nao_serve ? (
            <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-coral">
              <Ban size={12} aria-hidden="true" /> Não equipa {nomeDoHeroi ? `em ${nomeDoHeroi}` : 'neste herói'}
            </span>
          ) : item.falta_requisito ? (
            <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-coral">
              <Lock size={12} aria-hidden="true" /> Falta atributo
            </span>
          ) : item.bloqueado ? (
            <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-muted">
              <Lock size={12} aria-hidden="true" /> Libera no nível {item.nivel_minimo}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => trocar(item.id, copiaAlvo)}
              disabled={salvando}
              className="ml-auto h-10 shrink-0 cursor-pointer rounded-full bg-holo-1 px-5 text-sm font-extrabold text-void disabled:cursor-wait disabled:opacity-60"
            >
              Equipar
            </button>
          )
        }
      />
    )
  }

  const conteudo = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-text">
          {rotulo}
          {nomeDoHeroi && <span className="text-xs font-semibold text-muted">de {nomeDoHeroi}</span>}
          {ctx.classe && <SeloDaClasse classes={[ctx.classe]} serve />}
        </p>
        <span className="ml-auto inline-flex items-center gap-1 tabular-nums text-xs text-gold">
          <IconeOuro size={12} /> {ouro} de Ouro
        </span>
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar a lista de itens"
          className="-mr-2 flex h-10 w-11 cursor-pointer items-center justify-center rounded-full text-muted hover:text-text"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {erro && (
        <p role="alert" className="m-0 rounded-lg border border-coral/40 bg-coral/10 px-3 py-2 text-xs font-bold text-coral">
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className="m-0 rounded-lg border border-green/40 bg-green/10 px-3 py-2 text-xs font-bold text-green">
          {aviso}
        </p>
      )}

      {opcoes.length === 0 ? (
        <p className="m-0 text-xs text-muted">Você ainda não tem itens para este slot. Eles vêm de batalhas, da Loja, da Forja e da invocação.</p>
      ) : (
        <>
          {organizado.equipado.length + organizado.uteis.length + organizado.travados.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {organizado.equipado.map((item) => cartao(item))}
              {organizado.uteis.map((item) => cartao(item, item.id === organizado.recomendadoId))}
              {organizado.travados.map((item) => cartao(item))}
            </ul>
          )}
          {organizado.outrasClasses.length > 0 && (
            <Recolhido titulo={`De outras classes (${organizado.outrasClasses.length})`} icone={<Ban size={14} aria-hidden="true" />}>
              <p className="m-0 mb-3 text-xs text-muted">Não somam nada {nomeDoHeroi ? `em ${nomeDoHeroi}` : 'neste herói'}. Equipe em outro herói do elenco, venda ou desmonte as cópias repetidas.</p>
              <ul className="m-0 flex list-none flex-col gap-3 p-0">{organizado.outrasClasses.map((item) => cartao(item))}</ul>
            </Recolhido>
          )}
        </>
      )}
    </div>
  )

  if (desktop) {
    // Dentro da arte (que é `relative`): o painel fica ao lado da coluna do slot.
    return (
      <div
        ref={painelRef}
        role="dialog"
        aria-label={`Itens de ${rotulo}`}
        className={`absolute top-16 z-20 max-h-[calc(100%-6rem)] w-96 overflow-y-auto rounded-2xl border border-holo-3/50 bg-void/95 p-3 shadow-2xl backdrop-blur-md lg:top-20 ${lado}`}
      >
        {conteudo}
      </div>
    )
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button type="button" aria-label="Fechar a lista de itens" onClick={aoFechar} className="absolute inset-0 cursor-default bg-void/70" />
      <div
        role="dialog"
        aria-label={`Itens de ${rotulo}`}
        className="relative max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-holo-3/50 bg-panel p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        {conteudo}
      </div>
    </div>,
    document.body,
  )
}
