// client/src/lib/deckHelpers.ts
export interface AiringInfo {
    airingAt: number
    timeUntilAiring: number
    episode: number
}

export interface StatusTheme {
    bg: string
    text: string
    border: string
}

// Gradiente de fundo do card, usado como fallback quando o anime não tem capa.
//
// Os cinco nomes estão escritos por extenso de propósito: o Tailwind v4 só emite um
// utilitário quando o nome aparece LITERAL no código-fonte. Montar `card-g${n}` fazia a
// classe chegar ao DOM e a regra CSS nunca ser gerada — sem erro, sem aviso, sem nada no
// build. É a mesma armadilha que o StatCard já documentava para `border-t-${cor}`.
const GRADIENTES_CARD = ['card-g1', 'card-g2', 'card-g3', 'card-g4', 'card-g5'] as const

/** Escolhe um dos cinco gradientes ciclando pela posição do card na lista. */
export function gradienteDoCard(indice: number): string {
    return GRADIENTES_CARD[indice % GRADIENTES_CARD.length]
}

// Extraído do MeuDeck.tsx pra ser reusado pelo DeckCard sem duplicar o switch.
export function getStatusTheme(status: string): StatusTheme {
    switch (status) {
        case 'Assistindo':
            return { bg: 'bg-void/70', text: 'text-holo-3 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]', border: 'border-holo-3/50' }
        case 'Em Dia':
            return { bg: 'bg-void/70', text: 'text-green drop-shadow-[0_1px_3px_rgba(0,0,0,1)]', border: 'border-green/50' }
        case 'Completo':
            return { bg: 'bg-void/70', text: 'text-gold drop-shadow-[0_1px_3px_rgba(0,0,0,1)]', border: 'border-gold/50' }
        case 'Quero Assistir':
            return { bg: 'bg-void/70', text: 'text-holo-1 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]', border: 'border-holo-1/50' }
        case 'Dropado':
            return { bg: 'bg-void/70', text: 'text-coral drop-shadow-[0_1px_3px_rgba(0,0,0,1)]', border: 'border-coral/50' }
        default:
            return { bg: 'bg-void/70', text: 'text-muted-2 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]', border: 'border-muted-2/50' }
    }
}

// Selos "Novo EP / Hoje / Amanhã". Antes era recalculado inline dentro do
// .map() do JSX — virou função pura, mais fácil de ler (e de dar debug se
// um dia a gente decidir revisar a condição do "acabouDeLancar" citada no chat).
export function getAiringBadge(nextAiringEpisode?: AiringInfo) {
    if (!nextAiringEpisode) {
        return { acabouDeLancar: false, lancaHoje: false, lancaAmanha: false }
    }

    const acabouDeLancar = nextAiringEpisode.timeUntilAiring > 518400

    const dataEpisodio = new Date(nextAiringEpisode.airingAt * 1000)
    dataEpisodio.setHours(0, 0, 0, 0)

    const dataHoje = new Date()
    dataHoje.setHours(0, 0, 0, 0)

    const diffDays = Math.round((dataEpisodio.getTime() - dataHoje.getTime()) / (1000 * 60 * 60 * 24))

    return {
        acabouDeLancar,
        lancaHoje: diffDays === 0,
        lancaAmanha: diffDays === 1,
    }
}

const DIAS_SEMANA_RECORRENTES = [
    'Todo domingo',
    'Toda segunda-feira',
    'Toda terça-feira',
    'Toda quarta-feira',
    'Toda quinta-feira',
    'Toda sexta-feira',
    'Todo sábado',
] as const

/**
 * Retorna a recorrência semanal no fuso local do navegador ("Toda quarta-feira", "Todo sábado"...)
 * apenas enquanto o anime estiver em lançamento. Quando finalizado, retorna null.
 */
export function obterTextoDiaLancamento(opcoes: {
    status?: string
    nextAiringEpisode?: { airingAt: number }
    firstAiredAt?: string
    startDate?: { year: number; month: number; day: number }
}): string | null {
    const statusNorm = (opcoes.status || '').toUpperCase()
    const finalizado =
        statusNorm === 'FINISHED' ||
        statusNorm === 'FINISHED AIRING' ||
        statusNorm === 'FINALIZADO' ||
        statusNorm === 'NOT_YET_RELEASED' ||
        statusNorm === 'NOT YET AIRED' ||
        statusNorm === 'EM BREVE'

    if (finalizado) return null

    const emLancamento =
        statusNorm === 'RELEASING' ||
        statusNorm === 'CURRENTLY AIRING' ||
        statusNorm === 'EM LANÇAMENTO' ||
        Boolean(opcoes.nextAiringEpisode?.airingAt)

    if (!emLancamento) return null

    if (opcoes.nextAiringEpisode?.airingAt) {
        const d = new Date(opcoes.nextAiringEpisode.airingAt * 1000)
        if (!isNaN(d.getTime())) return DIAS_SEMANA_RECORRENTES[d.getDay()]
    }

    if (opcoes.firstAiredAt) {
        const d = new Date(opcoes.firstAiredAt)
        if (!isNaN(d.getTime())) return DIAS_SEMANA_RECORRENTES[d.getDay()]
    }

    if (opcoes.startDate?.year && opcoes.startDate?.month && opcoes.startDate?.day) {
        const d = new Date(opcoes.startDate.year, opcoes.startDate.month - 1, opcoes.startDate.day)
        if (!isNaN(d.getTime())) return DIAS_SEMANA_RECORRENTES[d.getDay()]
    }

    return null
}

/**
 * Formata o subtítulo de próximo episódio nos cards usando a mesma diferença de dia civil
 * no fuso local que getAiringBadge, evitando exibir "hoje" quando faltam menos de 24h mas
 * o lançamento já cai no dia civil de amanhã.
 */
export function obterTextoProximoEp(
    info?: { airingAt: number; episode: number },
    agoraSegundos: number = Date.now() / 1000,
): string | null {
    if (!info?.airingAt || !info?.episode) return null

    const diaSemanal = obterTextoDiaLancamento({ nextAiringEpisode: info })
    const segundosRestantes = info.airingAt - agoraSegundos
    if (segundosRestantes <= 0) return diaSemanal

    const dataEpisodio = new Date(info.airingAt * 1000)
    dataEpisodio.setHours(0, 0, 0, 0)

    const dataHoje = new Date(agoraSegundos * 1000)
    dataHoje.setHours(0, 0, 0, 0)

    const diffDays = Math.round((dataEpisodio.getTime() - dataHoje.getTime()) / (1000 * 60 * 60 * 24))
    const horas = Math.floor(segundosRestantes / 3600)

    if (diffDays === 0) {
        return `EP ${info.episode} hoje${horas > 0 ? ` (~${horas}h)` : ''}`
    }
    if (diffDays === 1) {
        return `EP ${info.episode} amanhã${horas > 0 && horas < 24 ? ` (~${horas}h)` : ''}`
    }
    // No cartão o espaço é curto: "Toda segunda" em vez de "Toda segunda-feira".
    if (diaSemanal) return `EP ${info.episode} • ${diaSemanal.replace('-feira', '')}`
    if (diffDays > 1 && diffDays < 7) return `EP ${info.episode} em ${diffDays}d`

    const data = new Date(info.airingAt * 1000)
    const diaMes = data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    return `EP ${info.episode} • ${diaMes}`
}


/**
 * Determina o status correto para um anime acompanhado no Deck:
 * - Se está 'Em Dia', mas saiu um novo episódio (acabouDeLancar ou ultimoEpisodioAssistido < ultimoLancado),
 *   a obra não está mais em dia -> retorna 'Assistindo'.
 * - Se está 'Assistindo', o anime está em lançamento (RELEASING) e o usuário já assistiu até
 *   o último episódio disponível até agora -> retorna 'Em Dia'.
 * - Preserva qualquer outro status ('Completo', 'Quero Assistir', 'Dropado').
 */
export function reconciliarStatusDeck(
    statusAtual: string,
    opcoes: {
        ultimoEpisodioAssistido?: number
        totalDisponivel?: number
        nextAiringEpisode?: AiringInfo
        statusObra?: string
    }
): string {
    const { ultimoEpisodioAssistido = 0, totalDisponivel, nextAiringEpisode, statusObra } = opcoes
    const statusNorm = (statusObra || '').toUpperCase()
    const emLancamento =
        statusNorm === 'RELEASING' ||
        statusNorm === 'CURRENTLY AIRING' ||
        statusNorm === 'EM LANÇAMENTO' ||
        Boolean(nextAiringEpisode?.airingAt)

    const ultimoLancado = nextAiringEpisode?.episode
        ? nextAiringEpisode.episode - 1
        : (totalDisponivel ?? 0)

    const { acabouDeLancar } = getAiringBadge(nextAiringEpisode)

    if (statusAtual === 'Em Dia') {
        // Se há episódio novo disponível (ou acabou de lançar) que o usuário ainda não assistiu
        if (acabouDeLancar || (ultimoLancado > 0 && ultimoEpisodioAssistido < ultimoLancado)) {
            return 'Assistindo'
        }
    } else if (statusAtual === 'Assistindo') {
        // Se o anime está em lançamento e o usuário assistiu todos os episódios disponíveis
        if (emLancamento && ultimoLancado > 0 && ultimoEpisodioAssistido >= ultimoLancado) {
            return 'Em Dia'
        }
    }

    return statusAtual
}

/** Traduz os status de exibição vindos da AniList ou do cache para português. */
export function traduzirStatusObra(statusOriginal?: string | null): string {
    if (!statusOriginal) return ''
    switch (statusOriginal.trim().toUpperCase()) {
        case 'FINISHED':
        case 'FINISHED AIRING':
            return 'Finalizado'
        case 'RELEASING':
        case 'CURRENTLY AIRING':
            return 'Em lançamento'
        case 'NOT_YET_RELEASED':
        case 'NOT YET AIRED':
            return 'Em breve'
        case 'CANCELLED':
            return 'Cancelado'
        case 'HIATUS':
            return 'Em hiato'
        default:
            return statusOriginal
    }
}

/**
 * Devolve a rota interna apenas quando a obra relacionada é um anime com ID válido.
 * Mangás e novels trazem o mal_id do catálogo de mangás do MyAnimeList, que colide com IDs de animes.
 */
export function destinoDeRelacao(entry?: { mal_id?: number | null; type?: string | null } | null): string | null {
    if (!entry || typeof entry.mal_id !== 'number' || entry.mal_id <= 0) return null
    if ((entry.type || '').trim().toUpperCase() !== 'ANIME') return null
    return `/anime/${entry.mal_id}`
}

/** Rótulo de mídia impressa quando a obra relacionada não faz parte do catálogo de animes. */
export function rotuloFormatoRelacao(type?: string | null): string | null {
    switch ((type || '').trim().toUpperCase()) {
        case 'MANGA':
            return 'Mangá'
        case 'NOVEL':
            return 'Light Novel'
        case 'ONE_SHOT':
            return 'One-shot'
        default:
            return null
    }
}


