// client/src/lib/navegacao.ts
// Fonte única do menu: grupos, itens, ícones e subitens. O menu lateral do desktop,
// o menu do avatar e o Sheet do celular leem daqui; antes cada um tinha a sua lista, e
// elas já tinham divergido em nomes, ícones e itens (o perfil público não estava em nenhuma).
import type { LucideIcon } from 'lucide-react'
import {
  BarChart2, CalendarDays, CircleUserRound, Compass, Home, LayoutGrid, Settings, Shield,
  Sparkles, Swords, Trophy, Rss, Megaphone } from 'lucide-react'

export interface SubitemDoMenu {
  para: string
  rotulo: string
}

export interface ItemDoMenu {
  para: string
  rotulo: string
  Icone: LucideIcon
  /** Outras rotas que também acendem o item (ex.: Membros acende Rankings). */
  tambem?: string[]
  subitens?: SubitemDoMenu[]
}

export interface GrupoDoMenu {
  titulo: string
  itens: ItemDoMenu[]
}

export const ROTULO_MEU_PERFIL = 'Ver meu perfil'

export interface ContextoDoMenu {
  /** @ do perfil público; vazio quando o perfil não existe ou está fechado. */
  handle?: string
  isAdmin?: boolean
  ano?: number
}

/** Rotas do jogo: só nelas a pílula do HUD mostra HP, Mana e moedas. */
export const ROTAS_DO_JOGO = [
  '/guilda', '/expedicoes', '/masmorras', '/duelos', '/chefao', '/personagem', '/invocacao',
  '/clas', '/expedicao-do-cla', '/loja', '/grupo',
]

/** Diz se o caminho pertence ao jogo (a própria rota ou uma subrota dela). */
export function ehRotaDoJogo(caminho: string): boolean {
  return ROTAS_DO_JOGO.some((base) => casaCaminho(base, caminho))
}

/**
 * Monta o menu do usuário. O jogo inteiro cabe num item só, a Guilda, para que quem chega
 * veja primeiro o organizador de animes; as áreas do jogo ficam nos atalhos dela.
 */
export function montarMenu({ isAdmin = false }: ContextoDoMenu): GrupoDoMenu[] {
  const grupos: GrupoDoMenu[] = [
    {
      titulo: 'Animes',
      itens: [
        { para: '/', rotulo: 'Início', Icone: Home },
        { para: '/descobrir', rotulo: 'Descobrir', Icone: Compass, tambem: ['/anime'] },
        { para: '/deck', rotulo: 'Meu Deck', Icone: LayoutGrid },
        { para: '/calendario', rotulo: 'Agenda', Icone: CalendarDays },
        { para: '/meu-gosto', rotulo: 'Meu Gosto', Icone: BarChart2 },
      ],
    },
    {
      titulo: 'Jogo',
      itens: [
        {
          para: '/guilda', rotulo: 'Guilda', Icone: Swords,
          tambem: ROTAS_DO_JOGO,
          subitens: [
            { para: '/expedicoes', rotulo: 'Expedições' },
            { para: '/masmorras', rotulo: 'Masmorras' },
            { para: '/duelos', rotulo: 'Duelos' },
            { para: '/chefao', rotulo: 'Chefão da temporada' },
            { para: '/personagem', rotulo: 'Personagem' },
            { para: '/clas', rotulo: 'Clãs' },
            { para: '/loja', rotulo: 'Loja' },
          ],
        },
      ],
    },
    {
      titulo: 'Comunidade',
      itens: [
        { para: '/feed', rotulo: 'Feed', Icone: Rss },
        { para: '/rankings', rotulo: 'Rankings', Icone: Trophy, tambem: ['/membros'] },
      ],
    },
  ]
  if (isAdmin) {
    grupos.push({ titulo: 'Gestão', itens: [{ para: '/admin', rotulo: 'Painel Admin', Icone: Shield }] })
  }
  return grupos
}

/** Itens da conta, no menu do avatar: perfil, novidades, retrospectiva e configurações. */
export function itensDaConta({ handle = '', ano = new Date().getFullYear() }: ContextoDoMenu): ItemDoMenu[] {
  return [
    handle
      ? { para: `/u/${handle}`, rotulo: ROTULO_MEU_PERFIL, Icone: CircleUserRound }
      : { para: '/configuracoes#comunidade', rotulo: 'Criar perfil público', Icone: CircleUserRound },
    { para: '/novidades', rotulo: 'Novidades', Icone: Megaphone },
    { para: `/wrapped/${ano}`, rotulo: `AniDeck Wrapped ${ano}`, Icone: Sparkles },
    { para: '/configuracoes', rotulo: 'Configurações', Icone: Settings },
  ]
}

function separar(para: string): { caminho: string; busca: URLSearchParams; ancora: string } {
  const url = new URL(para, 'https://anideck.local')
  return { caminho: url.pathname, busca: url.searchParams, ancora: url.hash }
}

function casaCaminho(base: string, caminho: string): boolean {
  return base === '/' ? caminho === '/' : caminho === base || caminho.startsWith(`${base}/`)
}

/** O item acende na própria rota, nas subrotas, nas rotas associadas e nas dos subitens. */
export function itemAtivo(item: ItemDoMenu, caminho: string): boolean {
  const bases = [item.para, ...(item.tambem ?? []), ...(item.subitens ?? []).map((s) => s.para)]
  return bases.some((b) => casaCaminho(separar(b).caminho, caminho))
}

/** O subitem acende quando a rota, os parâmetros e a âncora dele batem com a localização. */
export function subitemAtivo(sub: SubitemDoMenu, local: { pathname: string; search?: string; hash?: string }): boolean {
  const { caminho, busca, ancora } = separar(sub.para)
  if (!casaCaminho(caminho, local.pathname)) return false
  if (ancora && ancora !== (local.hash ?? '')) return false
  const atual = new URLSearchParams(local.search ?? '')
  for (const [chave, valor] of busca) {
    if (atual.get(chave) !== valor) return false
  }
  return true
}
