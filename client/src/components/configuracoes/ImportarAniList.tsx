import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../contexts/ToastContext'
import { invalidarCachesDoDeck, removerDaMemoria, chaveDoUsuario } from '../../lib/cacheDeTela'
import {
  importarAniList,
  normalizarUsuarioAniList,
  previaAniList,
  type PreviaAniList,
  type ResultadoAniList,
} from '../../lib/importarAniList'

const NUMEROS: { chave: keyof PreviaAniList; rotulo: string }[] = [
  { chave: 'completo', rotulo: 'Completo' },
  { chave: 'assistindo', rotulo: 'Assistindo' },
  { chave: 'quero_assistir', rotulo: 'Quero Assistir' },
  { chave: 'dropado', rotulo: 'Dropado' },
  { chave: 'episodios', rotulo: 'Episódios' },
]

// Seção "Importar da AniList" de Configurações: traz a lista pública pelo nome de usuário.
export default function ImportarAniList() {
  const { showToast } = useToast()
  const [texto, setTexto] = useState('')
  const [usuario, setUsuario] = useState<string | null>(null)
  const [previa, setPrevia] = useState<PreviaAniList | null>(null)
  const [resultado, setResultado] = useState<ResultadoAniList | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [importarNotas, setImportarNotas] = useState(true)
  const [ignorarDuplicados, setIgnorarDuplicados] = useState(true)

  async function sessao() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Sessão expirada. Entre de novo para importar.')
    return session
  }

  async function buscarPrevia(e: FormEvent) {
    e.preventDefault()
    const nome = normalizarUsuarioAniList(texto)
    setErro(null)
    setPrevia(null)
    setResultado(null)
    if (!nome) {
      setErro('Digite o nome de usuário da AniList (letras, números e _), ou cole o link do perfil.')
      return
    }
    setCarregando(true)
    try {
      const s = await sessao()
      setPrevia(await previaAniList(s.access_token, nome))
      setUsuario(nome)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível ler a lista.')
    } finally {
      setCarregando(false)
    }
  }

  async function confirmar() {
    if (!usuario) return
    setCarregando(true)
    setErro(null)
    try {
      const s = await sessao()
      const r = await importarAniList(s.access_token, usuario, {
        importar_notas: importarNotas,
        ignorar_duplicados: ignorarDuplicados,
      })
      setResultado(r)
      setPrevia(null)
      invalidarCachesDoDeck(s.user.id)
      removerDaMemoria(chaveDoUsuario(s.user.id, 'estatisticas'))
      showToast(`${r.importados} animes importados da AniList!`, 'success')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível importar agora.')
    } finally {
      setCarregando(false)
    }
  }

  return (
    <section id="importar-anilist" className="scroll-mt-28 border-b border-line py-8 last:border-b-0">
      <h2 className="font-manrope font-extrabold text-base sm:text-lg tracking-tight text-text mb-4 select-none">
        Importar da AniList
      </h2>
      <div className="surface-glass rounded-2xl p-5">
        <p className="text-[13px] text-muted mb-4">
          Digite o seu nome de usuário da <strong className="text-text">AniList</strong> e traga a sua lista em segundos, sem
          baixar arquivo. A lista precisa estar pública. Os episódios entram no seu Tempo Assistido sem mexer na sua sequência.
        </p>

        <form onSubmit={buscarPrevia} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="usuario-anilist" className="sr-only">Nome de usuário da AniList</label>
          <input
            id="usuario-anilist"
            type="text"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Seu nome na AniList"
            autoComplete="off"
            spellCheck={false}
            className="flex-1 h-10 rounded-xl border border-line bg-panel px-3 text-sm text-text placeholder:text-muted focus:border-holo-3 focus:outline-none"
          />
          <button
            type="submit"
            disabled={carregando || texto.trim() === ''}
            className="h-10 px-5 rounded-xl border border-line bg-panel-2 text-sm font-bold text-text hover:border-holo-3 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {carregando && !previa ? 'Lendo a lista...' : 'Ver minha lista'}
          </button>
        </form>

        {erro && <p className="mt-3 text-xs font-bold text-coral" role="alert">{erro}</p>}

        {previa && (
          <div className="mt-5 p-4 rounded-xl bg-panel-2 border border-line space-y-4">
            <p className="text-sm font-bold text-text">
              {previa.total} animes na lista de {usuario}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {NUMEROS.map((n) => (
                <div key={n.chave} className="bg-panel border border-line rounded-lg p-2.5">
                  <div className="text-lg font-bold text-text tabular-nums">{previa[n.chave]}</div>
                  <div className="text-xs text-muted">{n.rotulo}</div>
                </div>
              ))}
            </div>
            {previa.sem_mal > 0 && (
              <p className="text-xs text-muted">
                {previa.sem_mal} {previa.sem_mal === 1 ? 'obra fica' : 'obras ficam'} de fora por não existir no MyAnimeList, que é a base do catálogo do AniDeck.
              </p>
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-text cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={importarNotas}
                  onChange={(e) => setImportarNotas(e.target.checked)}
                  className="accent-holo-2 w-4 h-4 rounded"
                />
                Importar minhas notas
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-text cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={ignorarDuplicados}
                  onChange={(e) => setIgnorarDuplicados(e.target.checked)}
                  className="accent-holo-2 w-4 h-4 rounded"
                />
                Ignorar animes que já estão no meu Deck
              </label>
            </div>
            <button
              type="button"
              onClick={confirmar}
              disabled={carregando}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-holo-1 to-holo-2 text-void text-sm font-extrabold cursor-pointer hover:opacity-95 disabled:opacity-40"
            >
              {carregando ? 'Importando sua lista...' : `Importar ${previa.total} animes`}
            </button>
          </div>
        )}

        {resultado && (
          <div className="mt-4 p-4 rounded-xl bg-green/10 border border-green/30 text-xs space-y-1">
            <p className="font-bold text-green text-sm">Importação concluída!</p>
            <p className="text-text">
              <strong>{resultado.importados}</strong> novos animes • <strong>{resultado.atualizados}</strong> atualizados •{' '}
              <strong>{resultado.ignorados}</strong> já estavam no deck • <strong>{resultado.episodios_registrados}</strong> episódios.
            </p>
            <Link to="/deck" className="inline-block mt-2 font-bold text-holo-3 hover:underline">
              Ir para o Meu Deck →
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}
