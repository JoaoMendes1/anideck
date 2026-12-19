// Gera um arquivo .ics (iCalendar, RFC 5545) com os próximos episódios do deck, para a
// pessoa importar no Google Agenda, no Calendário do iPhone ou no Outlook. Um evento
// semanal por anime, repetido até o último episódio conhecido.

export interface AnimeDaAgenda {
  mal_id: number
  title: string
  episodes?: number
  nextAiringEpisode?: { airingAt: number; episode: number }
}

// Sem total de episódios conhecido, a repetição vale por 4 semanas: melhor faltar evento
// do que sobrar lembrete de episódio que não existe.
export const SEMANAS_SEM_TOTAL = 4
const MAXIMO_DE_SEMANAS = 26
const ENDERECO = 'https://anideck.joaomendes.dev.br'

// Escape de texto do iCalendar: barra invertida, ponto e vírgula, vírgula e quebra de linha.
export function escaparTexto(texto: string): string {
  return texto.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

function dataUTC(segundos: number): string {
  return new Date(segundos * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

// A RFC limita a linha a 75 bytes; as seguintes continuam com um espaço na frente.
export function dobrarLinha(linha: string): string {
  const codificador = new TextEncoder()
  const partes: string[] = []
  let atual = ''
  let limite = 75
  for (const caractere of linha) {
    if (codificador.encode(atual + caractere).length > limite) {
      partes.push(atual)
      atual = ''
      limite = 74
    }
    atual += caractere
  }
  partes.push(atual)
  return partes.join('\r\n ')
}

export function semanasRestantes(anime: AnimeDaAgenda): number {
  const proximo = anime.nextAiringEpisode?.episode ?? 0
  if (!anime.episodes || anime.episodes < proximo) return SEMANAS_SEM_TOTAL
  return Math.min(MAXIMO_DE_SEMANAS, Math.max(1, anime.episodes - proximo + 1))
}

export function gerarAgendaIcs(animes: AnimeDaAgenda[], agora: Date = new Date()): string {
  const carimbo = dataUTC(Math.floor(agora.getTime() / 1000))
  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AniDeck//Agenda//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:AniDeck · lançamentos',
  ]
  for (const anime of animes) {
    const proximo = anime.nextAiringEpisode
    if (!proximo || !proximo.airingAt) continue
    const link = `${ENDERECO}/anime/${anime.mal_id}`
    linhas.push(
      'BEGIN:VEVENT',
      `UID:anideck-${anime.mal_id}-${proximo.episode}@anideck.joaomendes.dev.br`,
      `DTSTAMP:${carimbo}`,
      `DTSTART:${dataUTC(proximo.airingAt)}`,
      'DURATION:PT30M',
      `RRULE:FREQ=WEEKLY;COUNT=${semanasRestantes(anime)}`,
      `SUMMARY:${escaparTexto(`Episódio novo: ${anime.title}`)}`,
      `DESCRIPTION:${escaparTexto(`A partir do episódio ${proximo.episode}. Marque no AniDeck: ${link}`)}`,
      `URL:${link}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escaparTexto(`Saiu episódio de ${anime.title}`)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  linhas.push('END:VCALENDAR')
  return linhas.map(dobrarLinha).join('\r\n') + '\r\n'
}
