import { useState } from 'react'
import { Download } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../contexts/ToastContext'
import { baixarExportacao, type FormatoExportacao } from '../../lib/exportarDados'

const OPCOES: { formato: FormatoExportacao; titulo: string; desc: string }[] = [
  {
    formato: 'csv',
    titulo: 'Planilha (.csv)',
    desc: 'Abre no Excel e no Google Planilhas: título, status, nota, episódios, favorito, anotação e datas.',
  },
  {
    formato: 'mal',
    titulo: 'Lista do MyAnimeList (.xml)',
    desc: 'O formato que o MyAnimeList e a AniList aceitam para importar.',
  },
]

// Seção "Exportar meus dados" de Configurações: a pessoa leva a própria lista para onde quiser.
export default function ExportarDados() {
  const { showToast } = useToast()
  const [baixando, setBaixando] = useState<FormatoExportacao | null>(null)

  async function exportar(formato: FormatoExportacao) {
    setBaixando(formato)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        showToast('Sessão expirada. Entre de novo para exportar.', 'error')
        return
      }
      await baixarExportacao(session.access_token, formato)
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não foi possível exportar agora.', 'error')
    } finally {
      setBaixando(null)
    }
  }

  return (
    <section id="exportar" className="scroll-mt-28 border-b border-line py-8 last:border-b-0">
      <h2 className="font-manrope font-extrabold text-base sm:text-lg tracking-tight text-text mb-4 select-none">
        Exportar meus dados
      </h2>
      <div className="surface-glass rounded-2xl p-5">
        <p className="text-[13px] text-muted mb-4">
          Sua lista é sua. Baixe uma cópia quando quiser, para guardar ou levar para outro site.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {OPCOES.map((o) => (
            <button
              key={o.formato}
              type="button"
              onClick={() => exportar(o.formato)}
              disabled={baixando !== null}
              className="flex items-start gap-3 text-left rounded-xl border border-line bg-panel p-4 hover:border-holo-3 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait"
            >
              <Download size={18} className="text-holo-3 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <span className="block text-sm font-bold text-text">
                  {baixando === o.formato ? 'Preparando o arquivo...' : o.titulo}
                </span>
                <span className="block text-xs text-muted mt-1">{o.desc}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
