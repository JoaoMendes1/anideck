// Chamadas da importação da AniList (POST /api/entries/import/anilist). Primeiro a prévia,
// que só lê; depois a confirmação, que grava no deck.

export interface PreviaAniList {
  total: number
  completo: number
  assistindo: number
  quero_assistir: number
  dropado: number
  episodios: number
  sem_mal: number
}

export interface ResultadoAniList {
  importados: number
  atualizados: number
  ignorados: number
  episodios_registrados: number
}

// Mesmo formato que o servidor aceita: letras, números e _, de 2 a 20, com ou sem @.
export function normalizarUsuarioAniList(bruto: string): string | null {
  const nome = bruto.trim().replace(/^@/, '')
  // Aceita também o link do perfil (anilist.co/user/Nome).
  const doLink = nome.match(/anilist\.co\/user\/([A-Za-z0-9_]+)/i)
  const final = doLink ? doLink[1] : nome
  return /^[A-Za-z0-9_]{2,20}$/.test(final) ? final : null
}

async function pedir<T>(token: string, corpo: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/entries/import/anilist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
  })
  if (!res.ok) {
    throw new Error((await res.text()).trim() || 'Não foi possível falar com a AniList agora.')
  }
  return res.json() as Promise<T>
}

export function previaAniList(token: string, usuario: string): Promise<PreviaAniList> {
  return pedir(token, { usuario, previa: true })
}

export function importarAniList(
  token: string,
  usuario: string,
  opcoes: { importar_notas: boolean; ignorar_duplicados: boolean },
): Promise<ResultadoAniList> {
  return pedir(token, { usuario, ...opcoes })
}
