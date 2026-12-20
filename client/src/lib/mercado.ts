// client/src/lib/mercado.ts
// Mercado da Loja (sql/119): equipamentos vendidos por Ouro. Nível, posse e saldo são
// conferidos no banco; aqui só a leitura, a compra e a conta de quanto a troca melhora.
import { supabase } from './supabase'
import { avisarOuroMudou } from './hud'
import type { Raridade, SlotId } from './rpg'

export interface ItemDoMercado {
  id: string
  slot: SlotId
  nome: string
  descricao: string
  raridade: Raridade
  vida: number
  ataque: number
  defesa: number
  nivel_minimo: number
  preco_ouro: number
  magia?: number
  velocidade?: number
  critico_por_mil?: number
  dano_critico?: number
  esquiva_por_mil?: number
  classes?: string[] | null
  conjunto?: string | null
  elemento?: string | null
  serve?: boolean
  possui: boolean
  bloqueado: boolean
}

type Atributos = { vida: number; ataque: number; defesa: number }

export interface EstadoMercado {
  nivel: number
  ouro: number
  itens: ItemDoMercado[]
  equipados: Partial<Record<SlotId, Atributos & { nome: string }>>
}

export async function lerMercado(): Promise<EstadoMercado | null> {
  const { data, error } = await supabase.rpc('rpg_mercado')
  if (error || !data || typeof data !== 'object' || 'erro' in data) return null
  const bruto = data as Partial<EstadoMercado>
  return {
    nivel: Number(bruto.nivel) || 1,
    ouro: Number(bruto.ouro) || 0,
    itens: Array.isArray(bruto.itens) ? bruto.itens : [],
    equipados: bruto.equipados ?? {},
  }
}

export async function comprarNoMercado(itemId: string): Promise<{ ok: true; ouro: number } | { ok: false; erro: string }> {
  const { data, error } = await supabase.rpc('rpg_comprar_item', { p_item_id: itemId })
  if (error) return { ok: false, erro: 'Não foi possível comprar agora. Tente de novo.' }
  const r = (data ?? {}) as { ok?: boolean; erro?: string; ouro?: number }
  if (r.erro || !r.ok) return { ok: false, erro: r.erro ?? 'Não foi possível comprar agora.' }
  avisarOuroMudou()
  return { ok: true, ouro: Number(r.ouro) || 0 }
}

/** O que mostrar no botão do item: a ordem das checagens é a mesma do banco. */
export function situacaoDaCompra(item: ItemDoMercado, ouro: number): 'possui' | 'bloqueado' | 'sem_ouro' | 'pode' {
  if (item.possui) return 'possui'
  if (item.bloqueado) return 'bloqueado'
  if (ouro < item.preco_ouro) return 'sem_ouro'
  return 'pode'
}

export interface GruposDoMercado {
  /** As melhores para o herói ativo entre as que dá para comprar ou juntar Ouro. */
  recomendados: ItemDoMercado[]
  /** Dá para comprar agora: do maior ganho para o herói ao menor. */
  podeComprar: ItemDoMercado[]
  /** O nível alcança, mas falta Ouro: do mais perto de comprar ao mais longe. */
  junteOuro: ItemDoMercado[]
  /** O nível ainda não alcança: do que libera primeiro ao último. */
  liberaDepois: ItemDoMercado[]
  /** Já está no inventário. */
  noInventario: ItemDoMercado[]
  /** A classe do herói ativo não usa: vão para o fim, recolhidas. */
  outrasClasses: ItemDoMercado[]
}

/** Nota de um item para o herói ativo: quanto melhora e se merece o selo de recomendado. */
export type NotaDoItem = (item: ItemDoMercado) => { pontos: number; recomendado: boolean }

/**
 * Separa a vitrine pelo que o jogador pode fazer com cada item, na ordem da tela. O que é de
 * outra classe sai dos grupos de compra; com nota, o melhor para o herói sobe ao topo.
 */
export function agruparMercado(itens: ItemDoMercado[], ouro: number, nota?: NotaDoItem, maximoDeRecomendados = 3): GruposDoMercado {
  const grupos: GruposDoMercado = { recomendados: [], podeComprar: [], junteOuro: [], liberaDepois: [], noInventario: [], outrasClasses: [] }
  const notas = new Map(itens.map((i) => [i.id, nota ? nota(i) : { pontos: 0, recomendado: false }]))
  const pontos = (i: ItemDoMercado) => notas.get(i.id)?.pontos ?? 0
  const candidatos = itens
    .filter((i) => i.serve !== false && !i.possui && !i.bloqueado && notas.get(i.id)?.recomendado)
    .sort((a, b) => pontos(b) - pontos(a))
    .slice(0, maximoDeRecomendados)
  const escolhidos = new Set(candidatos.map((i) => i.id))
  grupos.recomendados = candidatos
  for (const item of itens) {
    if (escolhidos.has(item.id)) continue
    const s = situacaoDaCompra(item, ouro)
    if (s === 'possui') grupos.noInventario.push(item)
    else if (item.serve === false) grupos.outrasClasses.push(item)
    else if (s === 'bloqueado') grupos.liberaDepois.push(item)
    else if (s === 'sem_ouro') grupos.junteOuro.push(item)
    else grupos.podeComprar.push(item)
  }
  grupos.podeComprar.sort((a, b) => pontos(b) - pontos(a))
  grupos.junteOuro.sort((a, b) => a.preco_ouro - b.preco_ouro)
  grupos.liberaDepois.sort((a, b) => a.nivel_minimo - b.nivel_minimo || a.preco_ouro - b.preco_ouro)
  grupos.outrasClasses.sort((a, b) => a.nivel_minimo - b.nivel_minimo || a.preco_ouro - b.preco_ouro)
  return grupos
}
