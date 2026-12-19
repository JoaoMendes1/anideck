import { describe, expect, it } from 'vitest'
import { nomeDoArquivo } from './exportarDados'

describe('nomeDoArquivo', () => {
  it('usa o nome que o servidor mandou', () => {
    expect(nomeDoArquivo('attachment; filename="anideck-deck-2026-12-19.csv"', 'csv')).toBe('anideck-deck-2026-12-19.csv')
  })

  it('cai num nome padrão por formato quando o cabeçalho falta', () => {
    expect(nomeDoArquivo(null, 'csv')).toBe('anideck-deck.csv')
    expect(nomeDoArquivo('attachment', 'mal')).toBe('anideck-mal.xml')
  })
})
