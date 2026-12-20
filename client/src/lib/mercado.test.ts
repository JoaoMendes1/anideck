import { describe, expect, it } from 'vitest'
import { agruparMercado, situacaoDaCompra, type ItemDoMercado } from './mercado'

const item: ItemDoMercado = {
  id: 'anel_de_prata', slot: 'joia', nome: 'Anel de Prata', descricao: '', raridade: 'raro',
  vida: 25, ataque: 6, defesa: 0, nivel_minimo: 13, preco_ouro: 280, possui: false, bloqueado: false,
}

describe('mercado', () => {
  it('situação segue a ordem do banco', () => {
    expect(situacaoDaCompra({ ...item, possui: true, bloqueado: true }, 0)).toBe('possui')
    expect(situacaoDaCompra({ ...item, bloqueado: true }, 9999)).toBe('bloqueado')
    expect(situacaoDaCompra(item, 279)).toBe('sem_ouro')
    expect(situacaoDaCompra(item, 280)).toBe('pode')
  })

  it('agrupa pelo que dá para fazer e ordena cada grupo', () => {
    const lista: ItemDoMercado[] = [
      { ...item, id: 'caro', preco_ouro: 500 },
      { ...item, id: 'barato', preco_ouro: 100 },
      { ...item, id: 'medio', preco_ouro: 300 },
      { ...item, id: 'nivel_30', bloqueado: true, nivel_minimo: 30 },
      { ...item, id: 'nivel_20', bloqueado: true, nivel_minimo: 20 },
      { ...item, id: 'meu', possui: true },
    ]
    const g = agruparMercado(lista, 200)
    expect(g.podeComprar.map((i) => i.id)).toEqual(['barato'])
    expect(g.junteOuro.map((i) => i.id)).toEqual(['medio', 'caro'])
    expect(g.liberaDepois.map((i) => i.id)).toEqual(['nivel_20', 'nivel_30'])
    expect(g.noInventario.map((i) => i.id)).toEqual(['meu'])
  })

  it('tira o que é de outra classe dos grupos de compra', () => {
    const lista: ItemDoMercado[] = [
      { ...item, id: 'meu_arco', serve: true },
      { ...item, id: 'cajado', serve: false },
      { ...item, id: 'cajado_caro', serve: false, bloqueado: true },
      { ...item, id: 'cajado_ja_tenho', serve: false, possui: true },
    ]
    const g = agruparMercado(lista, 9999)
    expect(g.podeComprar.map((i) => i.id)).toEqual(['meu_arco'])
    expect(g.outrasClasses.map((i) => i.id)).toEqual(['cajado', 'cajado_caro'])
    expect(g.noInventario.map((i) => i.id)).toEqual(['cajado_ja_tenho'])
  })

  it('sobe ao topo os recomendados, do maior ganho ao menor, sem repetir nos grupos', () => {
    const lista: ItemDoMercado[] = [
      { ...item, id: 'a', preco_ouro: 100 },
      { ...item, id: 'b', preco_ouro: 100 },
      { ...item, id: 'c', preco_ouro: 900 },
      { ...item, id: 'd', preco_ouro: 100 },
      { ...item, id: 'outra_classe', serve: false },
    ]
    const pontos: Record<string, number> = { a: 3, b: 10, c: 6, d: 1, outra_classe: 50 }
    const g = agruparMercado(lista, 200, (i) => ({ pontos: pontos[i.id], recomendado: pontos[i.id] >= 2 }), 2)
    expect(g.recomendados.map((i) => i.id)).toEqual(['b', 'c'])
    expect(g.podeComprar.map((i) => i.id)).toEqual(['a', 'd'])
    expect(g.junteOuro).toEqual([])
    expect(g.outrasClasses.map((i) => i.id)).toEqual(['outra_classe'])
  })
})
