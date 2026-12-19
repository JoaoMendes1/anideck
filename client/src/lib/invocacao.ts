// client/src/lib/invocacao.ts
// Textos do resultado da invocação, separados dos componentes para serem testados sozinhos.
import { porMilEmPorcento, type ItemInvocado } from './rpg'

/** Atributos que o item dá, um por linha, na ordem da ficha. */
export function atributosDaCarta(item: Extract<ItemInvocado, { tipo: 'item' }>): { rotulo: string; valor: string }[] {
  const linhas: { rotulo: string; valor: string }[] = []
  if (item.vida > 0) linhas.push({ rotulo: 'Vida', valor: `+${item.vida}` })
  if (item.ataque > 0) linhas.push({ rotulo: 'Ataque', valor: `+${item.ataque}` })
  if (item.defesa > 0) linhas.push({ rotulo: 'Defesa', valor: `+${item.defesa}` })
  if ((item.magia ?? 0) > 0) linhas.push({ rotulo: 'Magia', valor: `+${item.magia}` })
  if ((item.velocidade ?? 0) > 0) linhas.push({ rotulo: 'Velocidade', valor: `+${item.velocidade}` })
  if ((item.critico_por_mil ?? 0) > 0) linhas.push({ rotulo: 'Crítico', valor: `+${porMilEmPorcento(item.critico_por_mil)}` })
  if ((item.dano_critico ?? 0) > 0) linhas.push({ rotulo: 'Dano crítico', valor: `+${item.dano_critico}%` })
  if ((item.esquiva_por_mil ?? 0) > 0) linhas.push({ rotulo: 'Esquiva', valor: `+${porMilEmPorcento(item.esquiva_por_mil)}` })
  return linhas
}

/** "4 itens e 150 de Ouro", "1 item", "75 de Ouro". */
export function resumoDoLote(itens: ItemInvocado[]): string {
  const quantos = itens.filter((i) => i.tipo === 'item').length
  const ouro = itens.reduce((soma, i) => soma + (i.tipo === 'ouro' ? i.ouro : 0), 0)
  const partes: string[] = []
  if (quantos > 0) partes.push(`${quantos} ${quantos === 1 ? 'item' : 'itens'}`)
  if (ouro > 0) partes.push(`${ouro} de Ouro`)
  return partes.join(' e ')
}
