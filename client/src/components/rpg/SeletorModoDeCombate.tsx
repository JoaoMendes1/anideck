// client/src/components/rpg/SeletorModoDeCombate.tsx
// Automático (a luta é simulada de uma vez) ou tático (o jogador escolhe a cada rodada).
export default function SeletorModoDeCombate({ tatico, aoMudar }: { tatico: boolean; aoMudar: (tatico: boolean) => void }) {
  const opcao = (ativo: boolean) =>
    `flex-1 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition sm:flex-initial ${
      ativo ? 'bg-text text-void' : 'text-muted hover:text-text'
    }`
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="min-w-0">
        <span className="font-bold text-text">Modo de combate</span>
        <span className="ml-2 text-muted">{tatico ? 'Você escolhe a ação a cada rodada.' : 'A luta acontece de uma vez.'}</span>
      </div>
      <div role="group" aria-label="Modo de combate" className="inline-flex w-full rounded-xl border border-line bg-panel-2 p-0.5 sm:w-auto">
        <button type="button" aria-pressed={!tatico} onClick={() => aoMudar(false)} className={opcao(!tatico)}>
          Automático
        </button>
        <button type="button" aria-pressed={tatico} onClick={() => aoMudar(true)} className={opcao(tatico)}>
          Tático (por rodada)
        </button>
      </div>
    </div>
  )
}
