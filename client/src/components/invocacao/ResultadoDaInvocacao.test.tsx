// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemInvocado } from '../../lib/rpg'
import ResultadoDaInvocacao from './ResultadoDaInvocacao'

const itens: ItemInvocado[] = [
  { tipo: 'ouro', ouro: 25, garantida: false },
  { tipo: 'item', id: 'katana', slot: 'arma', nome: 'Katana do Éter', descricao: '', raridade: 'lendario', vida: 0, ataque: 14, defesa: 0, nivel_minimo: 1, garantida: false },
]

// Na ordem do servidor: [Ouro, Lendário].
const cartas = () => [document.querySelector<HTMLElement>('[data-raridade="ouro"]')!, document.querySelector<HTMLElement>('[data-raridade="lendario"]')!]
const abrir = () => render(<MemoryRouter><ResultadoDaInvocacao itens={itens} /></MemoryRouter>)

function comMovimento(reduzir: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduzir && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
}

describe('ResultadoDaInvocacao', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('revela carta a carta e aquece a lendária antes de virar', () => {
    comMovimento(false)
    abrir()
    expect(cartas().map((c) => c.dataset.revelada)).toEqual(['false', 'false'])
    expect(screen.getByRole('button', { name: 'Revelar tudo' })).toBeTruthy()

    act(() => vi.advanceTimersByTime(400))
    expect(cartas()[0].dataset.revelada).toBe('true')
    expect(cartas()[1].dataset.revelada).toBe('false')

    act(() => vi.advanceTimersByTime(200))
    expect(cartas()[1].dataset.aquecendo).toBe('true')

    act(() => vi.advanceTimersByTime(1200))
    expect(cartas()[1].dataset.revelada).toBe('true')
    expect(cartas()[1].dataset.aquecendo).toBe('false')
    expect(screen.getByText('1 item e 25 de Ouro')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Equipar no personagem/ })).toBeTruthy()
  })

  it('"Revelar tudo" pula a animação', () => {
    comMovimento(false)
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Revelar tudo' }))
    expect(cartas().map((c) => c.dataset.revelada)).toEqual(['true', 'true'])
  })

  it('tocar numa carta revela só ela', () => {
    comMovimento(false)
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Revelar a carta 2' }))
    expect(cartas().map((c) => c.dataset.revelada)).toEqual(['false', 'true'])
  })

  it('com "reduzir movimento", tudo aparece revelado', () => {
    comMovimento(true)
    abrir()
    expect(cartas().map((c) => c.dataset.revelada)).toEqual(['true', 'true'])
  })
})
