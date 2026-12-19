// Baixa o deck do usuário pelo /api/entries/exportar. O arquivo vem do servidor com o
// nome certo no Content-Disposition; aqui só se lê esse nome e dispara o download.

export type FormatoExportacao = 'csv' | 'mal'

export function nomeDoArquivo(disposicao: string | null, formato: FormatoExportacao): string {
  const achado = disposicao?.match(/filename="([^"]+)"/)
  if (achado) return achado[1]
  return formato === 'mal' ? 'anideck-mal.xml' : 'anideck-deck.csv'
}

export async function baixarExportacao(token: string, formato: FormatoExportacao): Promise<void> {
  const res = await fetch(`/api/entries/exportar?formato=${formato}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    throw new Error((await res.text()) || 'Não foi possível exportar agora.')
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nomeDoArquivo(res.headers.get('Content-Disposition'), formato)
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
