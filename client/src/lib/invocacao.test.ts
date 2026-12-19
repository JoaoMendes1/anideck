import { describe, expect, it } from 'vitest'
import { atributosDaCarta, resumoDoLote } from './invocacao'
import type { ItemInvocado } from './rpg'

const item = (extra: Partial<Extract<ItemInvocado, { tipo: 'item' }>> = {}): Extract<ItemInvocado, { tipo: 'item' }> => ({
  tipo: 'item', id: 'x', slot: 'arma', nome: 'X', descricao: '', raridade: 'raro', vida: 0, ataque: 0, defesa: 0, nivel_minimo: 1, garantida: false, ...extra,
})
const ouro = (n: number): ItemInvocado => ({ tipo: 'ouro', ouro: n, garantida: false })

describe('resumoDoLote', () => {
  it('soma itens e Ouro', () => {
    expect(resumoDoLote([item(), item(), ouro(25), ouro(25)])).toBe('2 itens e 50 de Ouro')
  })
  it('usa singular e omite a parte vazia', () => {
    expect(resumoDoLote([item()])).toBe('1 item')
    expect(resumoDoLote([ouro(25)])).toBe('25 de Ouro')
    expect(resumoDoLote([])).toBe('')
  })
})

describe('atributosDaCarta', () => {
  it('lista só os atributos que o item dá, na ordem da ficha', () => {
    expect(atributosDaCarta(item({ defesa: 6, vida: 30, critico_por_mil: 15 }))).toEqual([
      { rotulo: 'Vida', valor: '+30' },
      { rotulo: 'Defesa', valor: '+6' },
      { rotulo: 'Crítico', valor: '+1,5%' },
    ])
  })
  it('item sem atributos dá lista vazia', () => {
    expect(atributosDaCarta(item())).toEqual([])
  })
})
