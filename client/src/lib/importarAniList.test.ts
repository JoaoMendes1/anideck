import { describe, expect, it } from 'vitest'
import { normalizarUsuarioAniList } from './importarAniList'

describe('normalizarUsuarioAniList', () => {
  it('aceita nome, @nome e link do perfil', () => {
    expect(normalizarUsuarioAniList(' Taro ')).toBe('Taro')
    expect(normalizarUsuarioAniList('@Taro_99')).toBe('Taro_99')
    expect(normalizarUsuarioAniList('https://anilist.co/user/Taro/animelist')).toBe('Taro')
  })

  it('recusa o que a AniList não aceita como nome', () => {
    expect(normalizarUsuarioAniList('')).toBeNull()
    expect(normalizarUsuarioAniList('nome com espaço')).toBeNull()
    expect(normalizarUsuarioAniList('a')).toBeNull()
  })
})
