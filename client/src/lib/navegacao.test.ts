import { describe, expect, it } from 'vitest'
import { ehRotaDoJogo, itemAtivo, itensDaConta, montarMenu, subitemAtivo, type ItemDoMenu } from './navegacao'

const todos = (ctx = {}) => montarMenu(ctx).flatMap((g) => g.itens)
const item = (rotulo: string, ctx = {}) => todos(ctx).find((i) => i.rotulo === rotulo) as ItemDoMenu

describe('montarMenu', () => {
  it('o menu tem no máximo 8 itens de primeiro nível e o jogo cabe num item só', () => {
    expect(todos().length).toBeLessThanOrEqual(8)
    expect(montarMenu({}).map((g) => g.titulo)).toEqual(['Animes', 'Jogo', 'Comunidade'])
    expect(item('Personagem')).toBeUndefined()
    expect(item('Guilda').subitens?.map((s) => s.para)).toContain('/expedicoes')
  })
  it('Painel Admin só para admin, e nenhum rótulo ou rota se repete', () => {
    expect(item('Painel Admin')).toBeUndefined()
    expect(item('Painel Admin', { isAdmin: true })).toBeDefined()
    const itens = todos({ isAdmin: true })
    expect(new Set(itens.map((i) => i.rotulo)).size).toBe(itens.length)
    expect(new Set(itens.map((i) => i.para)).size).toBe(itens.length)
  })
})

describe('itensDaConta', () => {
  it('leva ao perfil público, ou a Configurações quando ele não existe', () => {
    expect(itensDaConta({ handle: 'ana' })[0].para).toBe('/u/ana')
    expect(itensDaConta({})[0].para).toBe('/configuracoes#comunidade')
  })
  it('tem Novidades e o Wrapped do ano pedido', () => {
    const conta = itensDaConta({ ano: 2027 })
    expect(conta.map((i) => i.para)).toContain('/novidades')
    expect(conta.map((i) => i.para)).toContain('/wrapped/2027')
  })
})

describe('ehRotaDoJogo', () => {
  it('reconhece as rotas do jogo e as subrotas delas', () => {
    expect(ehRotaDoJogo('/expedicoes')).toBe(true)
    expect(ehRotaDoJogo('/clas/abc')).toBe(true)
    expect(ehRotaDoJogo('/grupo/123')).toBe(true)
  })
  it('não confunde as telas de anime nem rotas que só começam igual', () => {
    expect(ehRotaDoJogo('/')).toBe(false)
    expect(ehRotaDoJogo('/deck')).toBe(false)
    expect(ehRotaDoJogo('/anime/1')).toBe(false)
    expect(ehRotaDoJogo('/lojas')).toBe(false)
  })
})

describe('itemAtivo', () => {
  it('acende o Início só na raiz e não confunde rotas que só começam igual', () => {
    expect(itemAtivo(item('Início'), '/')).toBe(true)
    expect(itemAtivo(item('Início'), '/deck')).toBe(false)
    expect(itemAtivo(item('Meu Deck'), '/deckbuilder')).toBe(false)
  })
  it('acende nas subrotas, nas rotas associadas e nas dos subitens', () => {
    expect(itemAtivo(item('Guilda'), '/clas/abc')).toBe(true)
    expect(itemAtivo(item('Rankings'), '/membros')).toBe(true)
    expect(itemAtivo(item('Descobrir'), '/anime/123')).toBe(true)
    expect(itemAtivo(item('Guilda'), '/expedicoes')).toBe(true)
    expect(itemAtivo(item('Guilda'), '/masmorras')).toBe(true)
    expect(itemAtivo(item('Guilda'), '/chefao')).toBe(true)
    expect(itemAtivo(item('Guilda'), '/invocacao')).toBe(true)
    expect(itemAtivo(item('Guilda'), '/deck')).toBe(false)
  })
})

describe('subitemAtivo', () => {
  it('confere âncora e parâmetros', () => {
    expect(subitemAtivo({ para: '/guilda#extrato', rotulo: '' }, { pathname: '/guilda', hash: '#extrato' })).toBe(true)
    expect(subitemAtivo({ para: '/guilda#extrato', rotulo: '' }, { pathname: '/guilda' })).toBe(false)
    expect(subitemAtivo({ para: '/personagem?aba=atributos', rotulo: '' }, { pathname: '/personagem', search: '?aba=atributos' })).toBe(true)
    expect(subitemAtivo({ para: '/personagem?aba=atributos', rotulo: '' }, { pathname: '/personagem', search: '?aba=habilidades' })).toBe(false)
    expect(subitemAtivo({ para: '/expedicoes', rotulo: '' }, { pathname: '/expedicoes' })).toBe(true)
  })
})
