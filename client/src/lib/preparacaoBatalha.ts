// client/src/lib/preparacaoBatalha.ts
// Texto de uma linha que resume as escolhas opcionais antes da luta.

/** Resumo das escolhas, na ordem em que aparecem dentro do painel. */
export function resumoDaPreparacao({ aliados, tatico, selos }: { aliados: number; tatico: boolean; selos?: number }): string {
  const partes = [aliados > 0 ? `Esquadrão de ${aliados + 1}` : 'Sozinho', tatico ? 'tático' : 'automático']
  if (selos !== undefined) partes.push(selos === 0 ? 'sem selos' : selos === 1 ? '1 selo' : `${selos} selos`)
  return partes.join(', ')
}
