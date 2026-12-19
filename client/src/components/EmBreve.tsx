// client/src/components/EmBreve.tsx
// Embrulho para funcionalidades que já têm desenho, mas ainda não têm código.
import type { ReactNode } from 'react'
import { Clock } from 'lucide-react'

interface Props {
    children: ReactNode
    /** Motivo curto do bloqueio, ex: "depende do Agente Olheiro". */
    nota?: string
}

export default function EmBreve({ children, nota }: Props) {
    return (
        <div>
            {/*
              O selo fica no fluxo, acima do bloco, e fora da parte inerte: sobreposto ao
              conteúdo, ele cobria os interruptores no celular; dentro do inert, sumiria
              justamente para quem usa leitor de tela.
            */}
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-xs font-bold text-gold whitespace-nowrap">
                    <Clock size={11} aria-hidden />
                    Em breve
                </span>
                {nota && <span className="text-xs leading-snug text-muted-2">{nota}</span>}
            </div>

            {/* inert tira o conteúdo do teclado, do clique e do leitor de tela de uma vez. */}
            <div inert className="opacity-40 pointer-events-none select-none">
                {children}
            </div>
        </div>
    )
}
