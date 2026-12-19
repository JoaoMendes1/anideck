// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import MenuLateral from './MenuLateral'

const preCarregar = vi.fn()
vi.mock('../lib/rotasPreguicosas', () => ({ preCarregarRota: (p: string) => preCarregar(p) }))
vi.mock('../contexts/SessaoContext', () => ({ useSessao: () => ({ isAdmin: false }) }))

afterEach(cleanup)

function montar(rota: string) {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <MenuLateral aberto aoAlternar={() => {}} />
    </MemoryRouter>,
  )
}

describe('MenuLateral', () => {
  it('separa animes, jogo e comunidade, sem o perfil (que fica no menu do avatar)', () => {
    montar('/')
    expect(screen.getByText('Animes')).toBeTruthy()
    expect(screen.getByText('Comunidade')).toBeTruthy()
    expect(screen.queryByTitle('Personagem')).toBeNull()
  })

  it('abre sozinho o submenu da página atual e marca o subitem', () => {
    montar('/expedicoes')
    expect(screen.getByLabelText('Fechar atalhos de Guilda').getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Expedições').getAttribute('aria-current')).toBe('page')
  })

  it('a seta abre e fecha o submenu sem navegar', () => {
    montar('/')
    fireEvent.click(screen.getByLabelText('Abrir atalhos de Guilda'))
    expect(screen.getByLabelText('Fechar atalhos de Guilda').getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Personagem').getAttribute('href')).toBe('/personagem')
  })

  it('baixa a página ao passar o mouse no item', () => {
    montar('/')
    fireEvent.mouseEnter(screen.getByTitle('Guilda'))
    expect(preCarregar).toHaveBeenCalledWith('/guilda')
  })
})
