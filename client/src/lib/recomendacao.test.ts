import { describe, expect, it } from 'vitest'
import { avaliarPeca, contextoDoEstado, diferencasRelevantes, organizarSlot, recomendada, textoDoAtributo, type ContextoDoHeroi } from './recomendacao'
import type { EstadoEquipamento } from './rpg'

const catalogo = {
  sombrio: { id: 'sombrio', nome: 'Sombrio', bonus_2: '+4% Esquiva', bonus_4: '+6% Crítico · +4 Velocidade' },
  brasa: { id: 'brasa', nome: 'Brasa', bonus_2: '+4 Ataque' },
}

function contexto(parcial: Partial<ContextoDoHeroi> = {}): ContextoDoHeroi {
  return { classe: 'assassina', elemento: 'raio', equipados: {}, pecasPorConjunto: {}, catalogo, ...parcial }
}

describe('avaliarPeca', () => {
  it('compara com o que está no slot e explica o ganho', () => {
    const ctx = contexto({ equipados: { arma: { id: 'adaga_simples', slot: 'arma', vida: 0, ataque: 3, defesa: 0 } } })
    const a = avaliarPeca({ id: 'adaga_sombria', slot: 'arma', vida: 0, ataque: 15, defesa: 0, velocidade: 2 }, ctx)
    expect(a.diferenca.ataque).toBe(12)
    expect(a.diferenca.velocidade).toBe(2)
    expect(a.pontos).toBeGreaterThan(12)
    expect(recomendada(a)).toBe(true)
    expect(a.motivos[0]).toContain('+12 Ataque')
  })

  it('a peça já equipada não é recomendada', () => {
    const arma = { id: 'adaga_sombria', slot: 'arma' as const, vida: 0, ataque: 15, defesa: 0 }
    const a = avaliarPeca(arma, contexto({ equipados: { arma } }))
    expect(a.pontos).toBe(0)
    expect(recomendada(a)).toBe(false)
  })

  it('pesa os atributos pela classe: Magia vale para a Maga e nada para a Assassina', () => {
    const cajado = { id: 'cajado', slot: 'arma' as const, vida: 0, ataque: 0, defesa: 0, magia: 20 }
    expect(avaliarPeca(cajado, contexto({ classe: 'maga' })).pontos).toBeGreaterThan(20)
    expect(avaliarPeca(cajado, contexto({ classe: 'assassina' })).pontos).toBe(0)
  })

  it('liga a faixa de 2 peças do conjunto e conta como motivo', () => {
    const ctx = contexto({ pecasPorConjunto: { sombrio: 1 } })
    const a = avaliarPeca({ id: 'capa_sombria', slot: 'capa', vida: 0, ataque: 0, defesa: 0, conjunto: 'sombrio' }, ctx)
    expect(a.conjunto).toMatchObject({ nome: 'Sombrio', pecasDepois: 2, ativa: 2, bonus: '+4% Esquiva' })
    expect(a.motivos.some((m) => m.includes('conjunto Sombrio'))).toBe(true)
    expect(recomendada(a)).toBe(true)
  })

  it('trocar uma peça do mesmo conjunto não soma peça', () => {
    const atual = { id: 'capa_sombria', slot: 'capa' as const, vida: 0, ataque: 0, defesa: 0, conjunto: 'sombrio' }
    const ctx = contexto({ equipados: { capa: atual }, pecasPorConjunto: { sombrio: 1 } })
    const a = avaliarPeca({ id: 'outra_capa', slot: 'capa', vida: 0, ataque: 0, defesa: 0, conjunto: 'sombrio' }, ctx)
    expect(a.conjunto?.pecasDepois).toBe(1)
    expect(a.conjunto?.ativa).toBeUndefined()
  })

  it('avisa quando a troca desfaz o bônus do conjunto da peça que sai', () => {
    const atual = { id: 'lanca_de_brasa', slot: 'arma' as const, vida: 0, ataque: 10, defesa: 0, conjunto: 'brasa' }
    const ctx = contexto({ equipados: { arma: atual }, pecasPorConjunto: { brasa: 2 } })
    const a = avaliarPeca({ id: 'lanca_nova', slot: 'arma', vida: 0, ataque: 12, defesa: 0 }, ctx)
    expect(a.perde).toEqual({ nome: 'Brasa', faixa: 2 })
    expect(recomendada(a)).toBe(false)
  })

  it('a sintonia de elemento aumenta a nota e vira motivo', () => {
    const peca = { id: 'x', slot: 'luvas' as const, vida: 0, ataque: 10, defesa: 0 }
    const neutra = avaliarPeca(peca, contexto())
    const sintonia = avaliarPeca({ ...peca, elemento: 'raio' }, contexto())
    expect(sintonia.pontos).toBeGreaterThan(neutra.pontos)
    expect(sintonia.emSintonia).toBe(true)
    expect(sintonia.motivos.some((m) => m.includes('elemento'))).toBe(true)
  })
})

describe('textos', () => {
  it('formata atributos em porcentagem e com sinal', () => {
    expect(textoDoAtributo('critico_por_mil', 25)).toBe('+2,5% Crítico')
    expect(textoDoAtributo('defesa', -4)).toBe('-4 Defesa')
    expect(textoDoAtributo('dano_critico', 10)).toBe('+10% Dano Crítico')
  })

  it('ordena as diferenças pelo que a classe aproveita', () => {
    const d = { vida: 0, ataque: 2, defesa: 0, magia: 10, velocidade: 0, critico_por_mil: 0, dano_critico: 0, esquiva_por_mil: 0 }
    expect(diferencasRelevantes(d, 'maga')[0].atributo).toBe('magia')
    expect(diferencasRelevantes(d, 'guerreiro')[0].atributo).toBe('ataque')
  })
})

describe('contextoDoEstado', () => {
  it('ignora slot inativo e junta catálogo e conjuntos em uso', () => {
    const estado = {
      classe: 'maga',
      elemento: 'agua',
      slots: [
        { slot: 'arma', item: { id: 'a', slot: 'arma', vida: 0, ataque: 1, defesa: 0 } },
        { slot: 'elmo', item: { id: 'b', slot: 'elmo', vida: 5, ataque: 0, defesa: 0 }, inativo: true },
      ],
      conjuntos: [{ id: 'mare', nome: 'Maré', pecas: 1, bonus_2: '+4 Magia', ativo_2: false, ativo_4: false }],
      catalogo_de_conjuntos: [catalogo.sombrio],
    } as unknown as EstadoEquipamento
    const ctx = contextoDoEstado(estado)
    expect(ctx.equipados.arma?.id).toBe('a')
    expect(ctx.equipados.elmo).toBeUndefined()
    expect(ctx.pecasPorConjunto).toEqual({ mare: 1 })
    expect(Object.keys(ctx.catalogo).sort()).toEqual(['mare', 'sombrio'])
  })

  it('sem ficha devolve um contexto vazio', () => {
    expect(contextoDoEstado(null)).toMatchObject({ equipados: {}, pecasPorConjunto: {}, catalogo: {} })
  })
})

describe('organizarSlot', () => {
  const item = (id: string, extra: Record<string, unknown> = {}) => ({ id, slot: 'arma' as const, vida: 0, ataque: 5, defesa: 0, equipado: false, bloqueado: false, quantidade: 1, ...extra })

  it('põe o equipado no topo, os úteis pelo ganho, os travados depois e as outras classes à parte', () => {
    const lista = organizarSlot(
      [
        item('outra', { nao_serve: true, ataque: 99 }),
        item('fraca', { ataque: 6 }),
        item('equipada', { equipado: true }),
        item('forte', { ataque: 20 }),
        item('nivel', { bloqueado: true, ataque: 50 }),
        item('emuso', { em_uso_outros: 1 }),
      ],
      contexto({ equipados: { arma: { id: 'equipada', slot: 'arma', vida: 0, ataque: 5, defesa: 0 } } }),
    )
    expect(lista.equipado.map((i) => i.id)).toEqual(['equipada'])
    expect(lista.uteis.map((i) => i.id)).toEqual(['forte', 'fraca'])
    expect(lista.travados.map((i) => i.id)).toEqual(['nivel', 'emuso'])
    expect(lista.outrasClasses.map((i) => i.id)).toEqual(['outra'])
    expect(lista.recomendadoId).toBe('forte')
  })

  it('não recomenda quando nada melhora o que está equipado', () => {
    const lista = organizarSlot([item('igual', { ataque: 5 })], contexto({ equipados: { arma: { id: 'x', slot: 'arma', vida: 0, ataque: 5, defesa: 0 } } }))
    expect(lista.recomendadoId).toBeUndefined()
  })
})
