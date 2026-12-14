// client/src/components/CuradoriaEpisodios.tsx
import { useState } from 'react'
import { Plus, Trash2, UploadCloud, Check, X, Lock, DownloadCloud, ListPlus, Calendar, CalendarClock } from 'lucide-react'
import { adiarEpisodios, preservarAdiamentoNaEdicao, primeiroEpisodioFuturo } from '../lib/adiamento'
import type { CuratedEpisode } from '../types/curation'

interface CuradoriaEpisodiosProps {
  episodes: CuratedEpisode[]
  dataEstreiaBase?: string
  onAdd: (ep: CuratedEpisode) => void
  onUpdate: (index: number, ep: CuratedEpisode) => void
  onRemove: (index: number) => void
  onUploadImage: (file: File) => Promise<string | null>
  uploading: boolean
  onValidationError: (msg: string) => void
  onImportar: () => Promise<CuratedEpisode[] | null>
  importando: boolean
  onDefinirLista: (eps: CuratedEpisode[]) => void
}

const MAX_EPISODIOS_GERADOS = 500

export default function CuradoriaEpisodios({
  episodes,
  dataEstreiaBase,
  onAdd,
  onUpdate,
  onRemove,
  onUploadImage,
  uploading,
  onValidationError,
  onImportar,
  importando,
  onDefinirLista,
}: CuradoriaEpisodiosProps) {
  const [numero, setNumero] = useState('')
  const [titulo, setTitulo] = useState('')
  const [imagem, setImagem] = useState('')
  const [dataExibicao, setDataExibicao] = useState('')
  const [editIndex, setEditIndex] = useState<number | null>(null)
  const [totalParaGerar, setTotalParaGerar] = useState('')
  const [epAdiar, setEpAdiar] = useState('')
  const [diasAdiar, setDiasAdiar] = useState('7')

  const emEdicao = editIndex !== null

  const paraInputDateTime = (val?: string) => {
    if (!val) return ''
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(val)) return val
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return `${val}T12:00`
    const d = new Date(val)
    if (isNaN(d.getTime())) return ''
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  const paraBanco = (val: string) => {
    if (!val) return ''
    const d = new Date(val)
    return isNaN(d.getTime()) ? val : d.toISOString()
  }

  // Formata com data completa (DD/MM/AAAA às HH:mm) para não gerar confusão de anos
  const formatarDataCard = (val?: string) => {
    if (!val) return null
    const d = new Date(val.includes('T') ? val : `${val}T12:00:00`)
    if (isNaN(d.getTime())) return val
    const dataStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    const horaStr = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    return `${dataStr} às ${horaStr}`
  }

  const mesclar = (novos: CuratedEpisode[]) => {
    const porNumero = new Map<number, CuratedEpisode>()
    for (const ep of episodes) porNumero.set(ep.number, ep)
    for (const ep of novos) {
      if (!porNumero.has(ep.number)) porNumero.set(ep.number, ep)
    }
    onDefinirLista([...porNumero.values()].sort((a, b) => a.number - b.number))
  }

  const importar = async () => {
    const lista = await onImportar()
    if (!lista) return
    if (lista.length === 0) {
      onValidationError('A AniList não tem episódios cadastrados para este anime. Use "Gerar vazios".')
      return
    }
    mesclar(lista)
  }

  const gerarVazios = () => {
    const total = Number(totalParaGerar)
    if (!totalParaGerar.trim() || !Number.isInteger(total) || total < 1) {
      onValidationError('Informe quantos episódios o anime tem.')
      return
    }
    if (total > MAX_EPISODIOS_GERADOS) {
      onValidationError(`Máximo de ${MAX_EPISODIOS_GERADOS} episódios de uma vez.`)
      return
    }

    mesclar(Array.from({ length: total }, (_, i) => ({ number: i + 1, title: '', image: '', aired_at: '' })))
    setTotalParaGerar('')
  }

  const distribuirDatasSemanais = () => {
    if (episodes.length === 0) {
      onValidationError('Cadastre ou gere os episódios antes de distribuir as datas.')
      return
    }

    let baseDate: Date | null = null

    if (dataEstreiaBase) {
      const d = new Date(dataEstreiaBase)
      if (!isNaN(d.getTime())) baseDate = d
    }

    if (!baseDate) {
      const ep1 = episodes.find(e => e.number === 1)
      if (ep1?.aired_at) {
        const d = new Date(ep1.aired_at)
        if (!isNaN(d.getTime())) baseDate = d
      }
    }

    if (!baseDate) {
      onValidationError('Defina a data e hora de estreia do Episódio 1 antes de distribuir as datas.')
      return
    }

    const novos = episodes.map(ep => {
      const semanasOffset = ep.number - 1
      const dataEp = new Date(baseDate!.getTime() + semanasOffset * 7 * 24 * 60 * 60 * 1000)
      return {
        ...ep,
        aired_at: dataEp.toISOString(),
      }
    })

    onDefinirLista(novos)
  }

  const adiar = () => {
    const n = Number(epAdiar || primeiroEpisodioFuturo(episodes) || 0)
    const dias = Number(diasAdiar)
    if (!episodes.some(ep => ep.number === n && ep.aired_at)) {
      onValidationError('Informe um episódio com data cadastrada para adiar.')
      return
    }
    if (!Number.isInteger(dias) || dias === 0 || Math.abs(dias) > 365) {
      onValidationError('Informe quantos dias adiar (entre 1 e 365; negativo antecipa).')
      return
    }
    onDefinirLista(adiarEpisodios(episodes, n, dias))
    setEpAdiar('')
  }

  const cancelarEdicao = () => {
    setEditIndex(null)
    setNumero('')
    setTitulo('')
    setImagem('')
    setDataExibicao('')
  }

  const salvar = () => {
    const num = Number(numero)

    if (!numero.trim() || !Number.isInteger(num) || num < 1) {
      onValidationError('O número do episódio é obrigatório e precisa ser inteiro a partir de 1.')
      return
    }

    const jaExiste = episodes.some((ep, i) => ep.number === num && i !== editIndex)
    if (jaExiste) {
      onValidationError(`Já existe um episódio ${num} cadastrado.`)
      return
    }

    const payload: CuratedEpisode = preservarAdiamentoNaEdicao(
      emEdicao ? episodes[editIndex] : undefined,
      {
        number: num,
        title: titulo.trim(),
        image: imagem.trim(),
        aired_at: paraBanco(dataExibicao),
      },
    )

    if (emEdicao) {
      onUpdate(editIndex, payload)
    } else {
      onAdd(payload)
    }

    cancelarEdicao()
  }

  const editar = (index: number, ep: CuratedEpisode) => {
    setEditIndex(index)
    setNumero(String(ep.number))
    setTitulo(ep.title || '')
    setImagem(ep.image || '')
    setDataExibicao(paraInputDateTime(ep.aired_at))
  }

  const remover = (index: number) => {
    if (editIndex === index) cancelarEdicao()
    onRemove(index)
  }

  const enviarArquivo = async (file: File) => {
    const url = await onUploadImage(file)
    if (url) setImagem(url)
  }

  const ordenados = episodes
    .map((ep, index) => ({ ep, index }))
    .sort((a, b) => a.ep.number - b.ep.number)

  return (
    <div className="p-4 border border-line bg-panel-2 rounded-xl w-full max-w-full overflow-hidden">
      <div className="flex items-center justify-between mb-1">
        <h4 className="text-xs font-bold text-muted uppercase">Episódios Curados</h4>
        <span className="text-xs text-muted-2">Toque no episódio para editar</span>
      </div>
      <p className="text-xs text-muted-2 mb-3">
        Só o que você cadastrar aqui substitui a AniList — os demais episódios continuam vindo dela.
      </p>

      {/* Barra de Ações Rápidas */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-4 p-2.5 rounded-lg bg-panel border border-line">
        <button
          type="button"
          onClick={importar}
          disabled={importando}
          className="flex items-center justify-center gap-1.5 text-xs font-bold bg-holo-3/10 text-holo-3 border border-holo-3/30 px-3 py-1.5 rounded-md hover:bg-holo-3/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <DownloadCloud size={13} />
          {importando ? 'Importando...' : 'Importar da AniList'}
        </button>

        <span className="hidden sm:block w-px h-5 bg-line shrink-0" aria-hidden="true"></span>

        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={totalParaGerar}
            onChange={(e) => setTotalParaGerar(e.target.value.replace(/\D/g, ''))}
            placeholder="12"
            aria-label="Quantidade de episódios a gerar"
            className="w-16 bg-panel-2 border border-line rounded px-2 py-1.5 text-xs outline-none focus:border-holo-2 text-text tabular-nums"
          />
          <button
            type="button"
            onClick={gerarVazios}
            className="flex items-center gap-1.5 text-xs font-bold bg-panel-2 text-muted border border-line px-3 py-1.5 rounded-md hover:border-holo-2 hover:text-text transition-colors cursor-pointer shrink-0"
          >
            <ListPlus size={13} />
            Gerar vazios
          </button>
        </div>

        <span className="hidden sm:block w-px h-5 bg-line shrink-0" aria-hidden="true"></span>

        <button
          type="button"
          onClick={distribuirDatasSemanais}
          className="flex items-center justify-center gap-1.5 text-xs font-bold bg-holo-2/15 text-holo-2 border border-holo-2/40 px-3 py-1.5 rounded-md hover:bg-holo-2/25 transition-colors cursor-pointer shrink-0"
          title="Calcula as datas de todos os episódios a cada 7 dias a partir do Episódio 1"
        >
          <Calendar size={13} />
          Distribuir datas (+7d)
        </button>
      </div>

      {/* Adiamento: o episódio e todos os seguintes andam os mesmos dias, e o que atrasou
          ganha o selo "Adiado" no site. Depois de adiar, salve a curadoria. */}
      <div className="flex flex-wrap items-end gap-2 mb-4 p-3 rounded-lg border border-coral/30 bg-coral/5">
        <div>
          <label htmlFor="curadoria-adiar-ep" className="block text-xs mb-1 font-bold text-muted">Adiar a partir do ep.</label>
          <input
            id="curadoria-adiar-ep"
            type="number"
            min={1}
            inputMode="numeric"
            value={epAdiar}
            onChange={e => setEpAdiar(e.target.value)}
            placeholder={String(primeiroEpisodioFuturo(episodes) ?? '')}
            className="w-20 bg-panel-2 border border-line rounded-md px-2 py-1.5 text-sm text-text"
          />
        </div>
        <div>
          <label htmlFor="curadoria-adiar-dias" className="block text-xs mb-1 font-bold text-muted">Dias</label>
          <input
            id="curadoria-adiar-dias"
            type="number"
            inputMode="numeric"
            value={diasAdiar}
            onChange={e => setDiasAdiar(e.target.value)}
            className="w-20 bg-panel-2 border border-line rounded-md px-2 py-1.5 text-sm text-text"
          />
        </div>
        <button
          type="button"
          onClick={adiar}
          className="flex items-center gap-1.5 text-xs font-bold bg-coral/15 text-coral border border-coral/40 px-3 py-2 rounded-md hover:bg-coral/25 transition-colors cursor-pointer"
          title="Adia o episódio e todos os seguintes; o primeiro ganha o selo Adiado"
        >
          <CalendarClock size={13} />
          Adiar episódios
        </button>
        <p className="w-full m-0 text-xs text-muted-2">
          Em branco, adia o próximo episódio que ainda não saiu. Dias negativos desfazem um adiamento. Depois, salve a curadoria.
        </p>
      </div>

      <div className={`flex flex-col sm:flex-row sm:items-end gap-3 mb-4 p-3 rounded-lg border transition-colors ${emEdicao ? 'bg-holo-3/5 border-holo-3' : 'bg-panel border-line'}`}>
        <div className="sm:w-20 shrink-0">
          <label htmlFor="curadoria-episodios-no" className="block text-xs mb-1 font-bold text-muted">
            {emEdicao ? <span className="inline-flex items-center gap-1">Nº <Lock size={9} /></span> : 'Nº'}
          </label>
          <input
            id="curadoria-episodios-no"
            type="text"
            inputMode="numeric"
            value={numero}
            disabled={emEdicao}
            onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))}
            className="w-full bg-panel-2 border border-line rounded px-2 py-1.5 text-xs outline-none focus:border-holo-2 text-text disabled:opacity-50 disabled:cursor-not-allowed tabular-nums"
          />
        </div>

        <div className="flex-1 min-w-0">
          <label htmlFor="curadoria-episodios-titulo" className="block text-xs mb-1 font-bold text-muted">Título</label>
          <input
            id="curadoria-episodios-titulo"
            type="text"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            className="w-full bg-panel-2 border border-line rounded px-2 py-1.5 text-xs outline-none focus:border-holo-2 text-text"
          />
        </div>

        <div className="flex-1 min-w-0">
          <label className="block text-xs mb-1 font-bold text-muted">Imagem ou Enviar</label>
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={imagem}
              onChange={(e) => setImagem(e.target.value)}
              className="flex-1 min-w-0 bg-panel-2 border border-line rounded px-2 py-1.5 text-xs outline-none focus:border-holo-2 text-text"
              placeholder="https://"
            />
            <label className="bg-panel-2 border border-line p-1.5 rounded cursor-pointer hover:border-holo-3 text-muted shrink-0 transition-colors">
              <UploadCloud size={14} />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) enviarArquivo(file)
                  e.target.value = ''
                }}
              />
            </label>
          </div>
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1 sm:flex-none">
            <label htmlFor="curadoria-episodios-exibicao" className="block text-xs mb-1 font-bold text-muted">Exibição (data e hora)</label>
            <input
              id="curadoria-episodios-exibicao"
              type="datetime-local"
              value={dataExibicao}
              onChange={(e) => setDataExibicao(e.target.value)}
              className="w-full sm:w-auto bg-panel-2 border border-line rounded px-2 py-1.5 text-xs outline-none focus:border-holo-2 text-text"
            />
          </div>

          {emEdicao && (
            <button
              onClick={cancelarEdicao}
              aria-label="Cancelar edição"
              className="bg-panel-2 border border-line text-muted p-1.5 rounded cursor-pointer hover:text-white transition-colors shrink-0"
            >
              <X size={16} />
            </button>
          )}

          <button
            onClick={salvar}
            aria-label={emEdicao ? 'Salvar edição' : 'Adicionar episódio'}
            className={`${emEdicao ? 'bg-holo-3 text-void' : 'bg-holo-2 text-white'} p-1.5 rounded cursor-pointer hover:opacity-80 shrink-0 transition-colors shadow-lg`}
          >
            {emEdicao ? <Check size={16} /> : <Plus size={16} />}
          </button>
        </div>
      </div>

      {ordenados.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-4 pt-2 w-full custom-scrollbar touch-pan-x snap-x snap-mandatory">
          {ordenados.map(({ ep, index }) => {
            const editando = editIndex === index
            return (
              <div
                key={index}
                onClick={() => editar(index, ep)}
                className={`w-40 shrink-0 relative group cursor-pointer rounded-lg p-2 transition-all snap-start ${
                  editando ? 'bg-panel-2 ring-1 ring-holo-3 shadow-[0_0_15px_rgba(63,224,240,0.15)]' : 'hover:bg-panel'
                }`}
              >
                <div className="w-full h-20 rounded-md border border-line mb-1.5 overflow-hidden bg-void relative">
                  {ep.image ? (
                    <img src={ep.image} alt={ep.title || `Episódio ${ep.number}`} className="w-full h-full object-cover" loading="lazy" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-xs text-muted-2 uppercase font-bold leading-tight bg-panel/50">
                      <UploadCloud size={16} className="mb-1 opacity-50" />
                      NO<br />IMAGE
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      remover(index)
                    }}
                    aria-label={`Remover episódio ${ep.number}`}
                    className="absolute top-1 right-1 bg-coral text-white p-1.5 rounded-md opacity-100 lg:opacity-0 lg:group-hover:opacity-100 cursor-pointer transition-opacity active:bg-coral/80 shadow-md"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`text-xs font-bold font-mono tabular-nums ${editando ? 'text-holo-3' : 'text-holo-2'}`}>EP {ep.number}</span>
                  {ep.adiado_de && (
                    <span className="px-1.5 py-0.5 rounded bg-coral/15 border border-coral/35 text-coral font-mono text-xs font-bold leading-none">
                      Adiado
                    </span>
                  )}
                </div>
                <div className="text-xs text-text truncate">{ep.title || <span className="text-muted-2">sem título</span>}</div>
                {ep.aired_at && (
                  <div className="text-xs text-holo-3/90 font-mono tabular-nums truncate mt-0.5" title={formatarDataCard(ep.aired_at) || ep.aired_at}>
                    {formatarDataCard(ep.aired_at)}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}