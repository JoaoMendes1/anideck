// client/src/components/comunidade/BarrasVitais.tsx
// HP e Mana (MP). Compacta para cards laterais, completa para a Guilda,
// onde explica como cada barra sobe e desce.
import { Heart, Droplet, Zap } from 'lucide-react'
import {
  faixaDoHP,
  obterHPEscaladoDoEstado,
  obterMPMaxDoEstado,
  type EstadoComunidade,
} from '../../lib/comunidade'
import { minutosParaManaCheia, textoDoTempo, taxaRegenEfetiva } from '../../lib/hud'
import BarraVital from '../hud/BarraVital'

const FRASE_HP = {
  cheio: 'HP cheio: pronto para lutar.',
  bom: 'O HP volta sozinho, com episódios assistidos e na Pousada.',
  baixo: 'HP baixo: assista a um episódio, descanse ou use a Pousada.',
}

export default function BarrasVitais({
  estado,
  compacta = false,
  nivel = 1,
}: {
  estado: EstadoComunidade
  compacta?: boolean
  nivel?: number
}) {
  const { hp, regras, em_descanso: emDescanso } = estado
  const { atual: hpAtual, maximo: hpMax } = obterHPEscaladoDoEstado(estado, nivel)
  // A barra segue os números mostrados, que vêm do personagem (sql/114).
  const hpPct = hpMax > 0 ? (hpAtual / hpMax) * 100 : 0
  const mpMax = obterMPMaxDoEstado(estado, nivel)
  // A Mana chega fracionada (recarga contínua); a tela mostra a parte inteira.
  const mana = Math.floor(estado.mana)
  const baseMp = Math.max(1, regras.mp_max || 50)
  const regenBaseJogador = regras.mp_regen_dia * (mpMax / baseMp)
  const taxaEfetiva = taxaRegenEfetiva(regenBaseJogador, hp)
  const faltam = minutosParaManaCheia(estado.mana, mpMax, taxaEfetiva)
  const faixa = faixaDoHP(hp)
  const temBonusVitalidade = hp >= 80

  return (
    <div className={compacta ? 'space-y-2' : 'space-y-4'}>
      <div>
        <div className="flex items-center justify-between tabular-nums text-xs mb-1.5">
          <span className="inline-flex items-center gap-1.5 text-muted uppercase tracking-wider">
            <Heart size={12} className="text-coral" aria-hidden /> HP
            {temBonusVitalidade && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-px rounded-full text-xs font-bold bg-green/15 text-green border border-green/30">
                <Zap size={11} aria-hidden /> +10% XP
              </span>
            )}
          </span>
          <span className="text-text font-bold" aria-label={`HP ${hpAtual} de ${hpMax}`}>
            {hpAtual}
            <span className="text-muted-2">/{hpMax}</span>
          </span>
        </div>
        <BarraVital tipo="hp" pct={hpPct} className="h-2 w-full" />
        {!compacta && (
          <p className="text-xs text-muted-2 mt-1.5 mb-0">
            {emDescanso
              ? 'Modo Descanso ativo: seu HP não cai por inatividade.'
              : temBonusVitalidade
              ? 'HP alto: até +10% de XP por episódio e Mana recarregando mais rápido.'
              : FRASE_HP[faixa]}
          </p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between tabular-nums text-xs mb-1.5">
          <span className="inline-flex items-center gap-1.5 text-muted uppercase tracking-wider">
            <Droplet size={12} className="text-mana" aria-hidden /> Mana
            {temBonusVitalidade && (
              <span className="text-xs tabular-nums text-mana font-bold normal-case tracking-normal">
                (acelerada +25%)
              </span>
            )}
          </span>
          <span className="text-text font-bold" aria-label={`Mana ${mana} de ${mpMax}`}>
            {mana}
            <span className="text-muted-2">/{mpMax}</span>
          </span>
        </div>
        <BarraVital tipo="mp" pct={mpMax > 0 ? (mana / mpMax) * 100 : 0} className="h-2 w-full" />
        {!compacta && (
          <p className="text-xs text-muted-2 mt-1.5 mb-0">
            Cada comentário custa {regras.mp_custo_comentario} de Mana. Ela recarrega sozinha, {Math.round(taxaEfetiva)} por dia{faltam > 0 ? `: cheia ${textoDoTempo(faltam)}.` : ', e está cheia.'}
          </p>
        )}
      </div>
    </div>
  )
}
