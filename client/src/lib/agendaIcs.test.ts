import { describe, expect, it } from 'vitest'
import { dobrarLinha, escaparTexto, gerarAgendaIcs, semanasRestantes, SEMANAS_SEM_TOTAL } from './agendaIcs'

const frieren = { mal_id: 52991, title: 'Frieren, a elfa', episodes: 28, nextAiringEpisode: { airingAt: 1766246400, episode: 20 } }

describe('gerarAgendaIcs', () => {
  it('cria um evento semanal por anime até o último episódio', () => {
    const ics = gerarAgendaIcs([frieren, { mal_id: 1, title: 'Sem próximo' }], new Date('2026-12-19T12:00:00Z'))
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(ics).toContain('DTSTART:20251220T160000Z')
    expect(ics).toContain('RRULE:FREQ=WEEKLY;COUNT=9')
    expect(ics).toContain('SUMMARY:Episódio novo: Frieren\\, a elfa')
    expect(ics).toContain('URL:https://anideck.joaomendes.dev.br/anime/52991')
  })

  it('usa quebra de linha CRLF', () => {
    expect(gerarAgendaIcs([frieren]).split('\n').every((l, i, todas) => i === todas.length - 1 || l.endsWith('\r'))).toBe(true)
  })
})

describe('semanasRestantes', () => {
  it('limita quando o total é desconhecido ou incoerente', () => {
    expect(semanasRestantes({ ...frieren, episodes: 0 })).toBe(SEMANAS_SEM_TOTAL)
    expect(semanasRestantes({ ...frieren, episodes: 10 })).toBe(SEMANAS_SEM_TOTAL)
    expect(semanasRestantes({ ...frieren, episodes: 500 })).toBe(26)
    expect(semanasRestantes({ ...frieren, episodes: 20 })).toBe(1)
  })
})

describe('escaparTexto e dobrarLinha', () => {
  it('escapa os caracteres especiais do iCalendar', () => {
    expect(escaparTexto('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne')
  })

  it('dobra linhas longas em até 75 bytes, contando acentos', () => {
    const longa = 'SUMMARY:' + 'ç'.repeat(80)
    const partes = dobrarLinha(longa).split('\r\n')
    const enc = new TextEncoder()
    expect(partes.length).toBeGreaterThan(1)
    for (const p of partes) expect(enc.encode(p).length).toBeLessThanOrEqual(75)
    expect(partes.slice(1).every(p => p.startsWith(' '))).toBe(true)
    expect(partes.map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(longa)
  })
})
