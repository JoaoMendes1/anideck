import { describe, expect, it } from 'vitest'
import { agruparReceitas, faltaParaForjar, nomeDoMaterial, receitaServe, textoDosMateriais, valorDeVenda, type ReceitaDaForja } from './forja'

describe('forja', () => {
  it('diz o que falta para forjar', () => {
    const receita = { ouro: 450, materiais: { cristal_de_gelo: 4, garra_de_fera: 4, cranio_de_fera: 1 } }
    expect(faltaParaForjar(receita, { ouro: 500, materiais: { cristal_de_gelo: 4, garra_de_fera: 4, cranio_de_fera: 1 } })).toEqual({ ouro: 0, materiais: {} })
    expect(faltaParaForjar(receita, { ouro: 100, materiais: { cristal_de_gelo: 1 } })).toEqual({
      ouro: 350,
      materiais: { cristal_de_gelo: 3, garra_de_fera: 4, cranio_de_fera: 1 },
    })
  })

  it('escreve materiais na ordem da tela e ignora zero', () => {
    expect(textoDosMateriais({ cranio_de_fera: 1, garra_de_fera: 2, pena_celeste: 0 })).toBe('2 Garra de Fera, 1 Crânio de Fera')
    expect(textoDosMateriais(undefined)).toBe('')
    expect(nomeDoMaterial('nao_existe')).toBe('nao_existe')
  })

  it('valor de venda segue o banco', () => {
    expect([valorDeVenda('comum'), valorDeVenda('raro'), valorDeVenda('epico'), valorDeVenda('lendario')]).toEqual([10, 40, 120, 400])
  })

  it('decide se a receita serve pelo banco e, sem o campo, pela classe', () => {
    expect(receitaServe({ serve: false, classes: null }, 'maga')).toBe(false)
    expect(receitaServe({ classes: null }, 'maga')).toBe(true)
    expect(receitaServe({ classes: ['maga'] }, 'maga')).toBe(true)
    expect(receitaServe({ classes: ['assassina'] }, 'maga')).toBe(false)
  })

  it('agrupa as receitas com as da classe do herói antes e as outras recolhidas', () => {
    const base = { slot: 'arma', descricao: '', raridade: 'epico', vida: 0, ataque: 10, defesa: 0, nivel_minimo: 26, possui: false, bloqueado: false } as const
    const receita = (id: string, extra: Partial<ReceitaDaForja> = {}): ReceitaDaForja => ({ ...base, id, nome: id, ouro: 100, materiais: { garra_de_fera: 1 }, ...extra })
    const lista = [
      receita('pronta'),
      receita('falta', { materiais: { garra_de_fera: 9 } }),
      receita('travada', { bloqueado: true, nivel_minimo: 40 }),
      receita('tenho', { possui: true }),
      receita('assassina', { classes: ['assassina'] }),
      receita('melhor'),
    ]
    const g = agruparReceitas(
      lista,
      { ouro: 500, materiais: { garra_de_fera: 2 } },
      (r) => receitaServe(r, 'maga'),
      (r) => ({ pontos: r.id === 'melhor' ? 20 : 1, recomendado: r.id === 'melhor' || r.id === 'assassina' }),
    )
    expect(g.recomendadas.map((r) => r.id)).toEqual(['melhor'])
    expect(g.prontas.map((r) => r.id)).toEqual(['pronta'])
    expect(g.faltaMaterial.map((r) => r.id)).toEqual(['falta'])
    expect(g.liberaDepois.map((r) => r.id)).toEqual(['travada'])
    expect(g.jaTem.map((r) => r.id)).toEqual(['tenho'])
    expect(g.outrasClasses.map((r) => r.id)).toEqual(['assassina'])
  })
})
