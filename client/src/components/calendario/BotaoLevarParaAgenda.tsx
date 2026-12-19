import { CalendarPlus } from 'lucide-react'
import { useToast } from '../../contexts/ToastContext'
import { gerarAgendaIcs, type AnimeDaAgenda } from '../../lib/agendaIcs'

// Baixa os próximos episódios do deck num .ics, que o celular abre no app de calendário.
export default function BotaoLevarParaAgenda({ animes }: { animes: AnimeDaAgenda[] }) {
  const { showToast } = useToast()
  const comEpisodio = animes.filter(a => a.nextAiringEpisode?.airingAt)

  if (comEpisodio.length === 0) return null

  function baixar() {
    const blob = new Blob([gerarAgendaIcs(comEpisodio)], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'anideck-lancamentos.ics'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    showToast('Abra o arquivo baixado para adicionar os lançamentos ao seu calendário.', 'success')
  }

  return (
    <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
      <button
        type="button"
        onClick={baixar}
        className="inline-flex h-9 items-center gap-2 self-start rounded-full border border-line bg-panel px-4 text-xs font-bold text-text hover:border-holo-3 hover:text-holo-3 transition-colors cursor-pointer"
      >
        <CalendarPlus size={15} aria-hidden="true" />
        Levar para o meu calendário
      </button>
      <span className="text-xs text-muted">
        {comEpisodio.length} {comEpisodio.length === 1 ? 'anime' : 'animes'} com lembrete semanal no Google Agenda, iPhone ou Outlook.
      </span>
    </div>
  )
}
