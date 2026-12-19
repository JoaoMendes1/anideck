import { describe, expect, it } from 'vitest'
import { resumoDaPreparacao } from './preparacaoBatalha'

describe('resumoDaPreparacao', () => {
  it('sem aliados, luta sozinho no automático', () => {
    expect(resumoDaPreparacao({ aliados: 0, tatico: false })).toBe('Sozinho, automático')
  })
  it('conta o próprio herói no esquadrão e os selos no singular e no plural', () => {
    expect(resumoDaPreparacao({ aliados: 2, tatico: true, selos: 0 })).toBe('Esquadrão de 3, tático, sem selos')
    expect(resumoDaPreparacao({ aliados: 1, tatico: false, selos: 1 })).toBe('Esquadrão de 2, automático, 1 selo')
    expect(resumoDaPreparacao({ aliados: 0, tatico: false, selos: 3 })).toBe('Sozinho, automático, 3 selos')
  })
})
