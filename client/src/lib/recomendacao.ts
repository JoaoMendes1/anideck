// client/src/lib/recomendacao.ts
// Recomendação de equipamento para o herói ativo: quanto uma peça melhora o que ele já veste,
// pesando os atributos que a classe dele aproveita, o conjunto que a peça completa ou desfaz e
// a sintonia de elemento. É só uma ordem para a tela; a conta do combate continua no servidor.
import { SINTONIA, type EstadoEquipamento, type ItemRPG, type SlotId } from './rpg'

export type PecaAvaliavel = Pick<ItemRPG, 'slot' | 'vida' | 'ataque' | 'defesa'> &
  Partial<Pick<ItemRPG, 'id' | 'nome' | 'magia' | 'velocidade' | 'critico_por_mil' | 'dano_critico' | 'esquiva_por_mil'>> & {
    conjunto?: string | null
    elemento?: string | null
  }

export interface ConjuntoDoCatalogo {
  id: string
  nome: string
  bonus_2: string
  bonus_4?: string
  bonus_6?: string
}

export interface ContextoDoHeroi {
  classe?: string
  elemento?: string
  /** O que o herói veste em cada slot, já com o aprimoramento somado. */
  equipados: Partial<Record<SlotId, PecaAvaliavel>>
  /** Peças em uso de cada conjunto. */
  pecasPorConjunto: Record<string, number>
  catalogo: Record<string, ConjuntoDoCatalogo>
}

type Atributo = 'vida' | 'ataque' | 'defesa' | 'magia' | 'velocidade' | 'critico_por_mil' | 'dano_critico' | 'esquiva_por_mil'
type Pesos = Record<Atributo, number>

/**
 * Quanto vale um ponto de cada atributo para a classe, na escala de 1 Ataque. Crítico e
 * Esquiva vêm em milésimos (10 = 1%); Dano Crítico, em pontos percentuais.
 */
const PESO_PADRAO: Pesos = {
  vida: 0.1,
  ataque: 1,
  defesa: 0.8,
  magia: 0,
  velocidade: 1.2,
  critico_por_mil: 0.1,
  dano_critico: 0.3,
  esquiva_por_mil: 0.08,
}

const PESOS_DA_CLASSE: Record<string, Partial<Pesos>> = {
  espadachim: { critico_por_mil: 0.12 },
  lanceiro: { ataque: 1.1, velocidade: 1.4 },
  assassina: { velocidade: 1.6, critico_por_mil: 0.14, dano_critico: 0.4, esquiva_por_mil: 0.11, defesa: 0.5 },
  maga: { magia: 1.2, ataque: 0.25, defesa: 0.6 },
  guerreiro: { vida: 0.15, defesa: 1.1, velocidade: 0.8 },
  paladina: { vida: 0.15, defesa: 1, magia: 0.6, ataque: 0.7 },
  arqueiro: { critico_por_mil: 0.13, dano_critico: 0.35, velocidade: 1.3 },
}

export function pesosDaClasse(classe: string | undefined): Pesos {
  return { ...PESO_PADRAO, ...(PESOS_DA_CLASSE[classe ?? ''] ?? {}) }
}

const ATRIBUTOS: Atributo[] = ['vida', 'ataque', 'defesa', 'magia', 'velocidade', 'critico_por_mil', 'dano_critico', 'esquiva_por_mil']

function valorDaPeca(peca: PecaAvaliavel | undefined, pesos: Pesos, elemento: string | undefined): number {
  if (!peca) return 0
  let total = 0
  for (const a of ATRIBUTOS) total += (peca[a] ?? 0) * pesos[a]
  const emSintonia = Boolean(elemento && peca.elemento && peca.elemento === elemento)
  return emSintonia ? total * (1 + SINTONIA.bonusPct / 100) : total
}

export type Diferenca = Record<Atributo, number>

export function diferencaDaPeca(peca: PecaAvaliavel, atual: PecaAvaliavel | undefined): Diferenca {
  const d = {} as Diferenca
  for (const a of ATRIBUTOS) d[a] = (peca[a] ?? 0) - (atual?.[a] ?? 0)
  return d
}

const FAIXAS = [2, 4, 6] as const

function bonusDaFaixa(c: ConjuntoDoCatalogo | undefined, faixa: number): string {
  if (!c) return ''
  return faixa === 2 ? c.bonus_2 : faixa === 4 ? c.bonus_4 ?? '' : c.bonus_6 ?? ''
}

/** Pontos de um bônus de conjunto: um número fixo, porque o catálogo só traz o texto. */
const PONTOS_DA_FAIXA = 8

export interface EfeitoNoConjunto {
  id: string
  nome: string
  /** Peças em uso depois da troca. */
  pecasDepois: number
  /** Faixa (2, 4 ou 6) que a troca liga; ausente quando não liga nenhuma. */
  ativa?: number
  bonus?: string
}

export interface Avaliacao {
  pontos: number
  diferenca: Diferenca
  emSintonia: boolean
  conjunto?: EfeitoNoConjunto
  /** Conjunto da peça que sai e a faixa que deixa de valer. */
  perde?: { nome: string; faixa: number }
  /** Frases curtas do porquê, da mais forte para a mais fraca. */
  motivos: string[]
  /** Os motivos que não são atributo (conjunto, elemento): a tela já mostra a diferença. */
  motivosAlemDosAtributos: string[]
}

const ROTULO_CURTO: Record<Atributo, string> = {
  vida: 'Vida',
  ataque: 'Ataque',
  defesa: 'Defesa',
  magia: 'Magia',
  velocidade: 'Velocidade',
  critico_por_mil: 'Crítico',
  dano_critico: 'Dano Crítico',
  esquiva_por_mil: 'Esquiva',
}

/** "+12 Ataque", "-4 Defesa", "+1,5% Crítico". */
export function textoDoAtributo(atributo: Atributo, valor: number): string {
  const sinal = valor > 0 ? '+' : '-'
  const abs = Math.abs(valor)
  if (atributo === 'critico_por_mil' || atributo === 'esquiva_por_mil') {
    const pct = abs / 10
    return `${sinal}${Number.isInteger(pct) ? pct : pct.toFixed(1).replace('.', ',')}% ${ROTULO_CURTO[atributo]}`
  }
  if (atributo === 'dano_critico') return `${sinal}${abs}% ${ROTULO_CURTO[atributo]}`
  return `${sinal}${abs} ${ROTULO_CURTO[atributo]}`
}

/** As diferenças que não são zero, com o ganho que a classe mais aproveita primeiro. */
export function diferencasRelevantes(d: Diferenca, classe?: string): { atributo: Atributo; valor: number; texto: string }[] {
  const pesos = pesosDaClasse(classe)
  return ATRIBUTOS.filter((a) => d[a] !== 0)
    .map((a) => ({ atributo: a, valor: d[a], texto: textoDoAtributo(a, d[a]) }))
    .sort((x, y) => y.valor * pesos[y.atributo] - x.valor * pesos[x.atributo])
}

/** Avalia trocar a peça do slot por esta, para o herói do contexto. */
export function avaliarPeca(peca: PecaAvaliavel, ctx: ContextoDoHeroi): Avaliacao {
  const pesos = pesosDaClasse(ctx.classe)
  const atual = ctx.equipados[peca.slot]
  const mesmaPeca = Boolean(atual && peca.id && atual.id === peca.id)
  const diferenca = diferencaDaPeca(peca, atual)
  let pontos = mesmaPeca ? 0 : valorDaPeca(peca, pesos, ctx.elemento) - valorDaPeca(atual, pesos, ctx.elemento)
  const emSintonia = Boolean(ctx.elemento && peca.elemento && peca.elemento === ctx.elemento)
  const motivos: string[] = []

  let conjunto: EfeitoNoConjunto | undefined
  if (peca.conjunto) {
    const antes = ctx.pecasPorConjunto[peca.conjunto] ?? 0
    const depois = mesmaPeca || atual?.conjunto === peca.conjunto ? antes : antes + 1
    const catalogo = ctx.catalogo[peca.conjunto]
    const ativa = FAIXAS.find((f) => antes < f && depois >= f && bonusDaFaixa(catalogo, f))
    conjunto = { id: peca.conjunto, nome: catalogo?.nome ?? peca.conjunto, pecasDepois: depois }
    if (ativa) {
      conjunto.ativa = ativa
      conjunto.bonus = bonusDaFaixa(catalogo, ativa)
      pontos += PONTOS_DA_FAIXA
    }
  }

  let perde: Avaliacao['perde']
  if (!mesmaPeca && atual?.conjunto && atual.conjunto !== peca.conjunto) {
    const antes = ctx.pecasPorConjunto[atual.conjunto] ?? 0
    const faixa = FAIXAS.find((f) => antes >= f && antes - 1 < f)
    if (faixa) {
      perde = { nome: ctx.catalogo[atual.conjunto]?.nome ?? atual.conjunto, faixa }
      pontos -= PONTOS_DA_FAIXA
    }
  }

  const alem: string[] = []
  if (!mesmaPeca) {
    const ganhos = diferencasRelevantes(diferenca, ctx.classe).filter((g) => g.valor > 0 && pesos[g.atributo] > 0)
    const texto = ganhos.slice(0, 2).map((g) => g.texto).join(' e ')
    if (ganhos.length > 0) motivos.push(atual ? `${texto} sobre o que você usa` : `${texto} num espaço que está vazio`)
    if (conjunto?.ativa) alem.push(`Liga o bônus de ${conjunto.ativa} peças do conjunto ${conjunto.nome}`)
    if (emSintonia) alem.push(`Mesmo elemento do seu herói (+${SINTONIA.bonusPct}%)`)
  }
  motivos.push(...alem)

  return { pontos: Math.round(pontos * 10) / 10, diferenca, emSintonia, conjunto, perde, motivos, motivosAlemDosAtributos: alem }
}

/** Ganho mínimo, em pontos, para a tela chamar uma peça de recomendada. */
export const LIMIAR_DE_RECOMENDACAO = 2

export function recomendada(a: Avaliacao): boolean {
  return a.pontos >= LIMIAR_DE_RECOMENDACAO && a.motivos.length > 0
}

/** Monta o contexto a partir da ficha de equipamento do herói ativo. */
export function contextoDoEstado(estado: EstadoEquipamento | null | undefined): ContextoDoHeroi {
  const equipados: ContextoDoHeroi['equipados'] = {}
  for (const s of estado?.slots ?? []) if (s.item && !s.inativo) equipados[s.slot] = s.item
  const pecasPorConjunto: Record<string, number> = {}
  for (const c of estado?.conjuntos ?? []) pecasPorConjunto[c.id] = c.pecas
  const catalogo: Record<string, ConjuntoDoCatalogo> = {}
  for (const c of estado?.catalogo_de_conjuntos ?? []) catalogo[c.id] = c
  // Conjunto em uso que o catálogo não trouxe ainda entra pelo próprio texto em uso.
  for (const c of estado?.conjuntos ?? []) if (!catalogo[c.id]) catalogo[c.id] = c
  return { classe: estado?.classe, elemento: estado?.elemento, equipados, pecasPorConjunto, catalogo }
}

type ItemDaLista = PecaAvaliavel & {
  id: string
  equipado: boolean
  bloqueado: boolean
  nao_serve?: boolean
  falta_requisito?: string
  quantidade: number
  em_uso_outros?: number
}

export interface ListaDoSlot<T> {
  equipado: T[]
  /** Dá para equipar agora: do maior ganho para o herói ao menor. */
  uteis: T[]
  /** Da classe dele, mas o nível, o atributo ou outro herói ainda prende. */
  travados: T[]
  outrasClasses: T[]
  /** A peça útil que a tela marca como recomendada, quando há uma. */
  recomendadoId?: string
  avaliacoes: Record<string, Avaliacao>
}

/** Organiza os itens de um slot do inventário para o herói ativo. */
export function organizarSlot<T extends ItemDaLista>(itens: T[], ctx: ContextoDoHeroi): ListaDoSlot<T> {
  const avaliacoes: Record<string, Avaliacao> = {}
  for (const i of itens) avaliacoes[i.id] = avaliarPeca(i, ctx)
  const lista: ListaDoSlot<T> = { equipado: [], uteis: [], travados: [], outrasClasses: [], avaliacoes }
  for (const i of itens) {
    const semCopiaLivre = !i.equipado && (i.em_uso_outros ?? 0) >= i.quantidade
    if (i.equipado) lista.equipado.push(i)
    else if (i.nao_serve) lista.outrasClasses.push(i)
    else if (i.bloqueado || i.falta_requisito || semCopiaLivre) lista.travados.push(i)
    else lista.uteis.push(i)
  }
  lista.uteis.sort((a, b) => avaliacoes[b.id].pontos - avaliacoes[a.id].pontos)
  const melhor = lista.uteis[0]
  if (melhor && recomendada(avaliacoes[melhor.id])) lista.recomendadoId = melhor.id
  return lista
}
