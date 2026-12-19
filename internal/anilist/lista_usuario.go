package anilist

import (
	"context"
	"errors"
	"regexp"
	"strings"
)

// ErrUsuarioNaoEncontrado cobre usuário inexistente e lista privada: a AniList responde
// as duas com 404 "User not found" (ou lista vazia), e a tela dá a mesma orientação.
var ErrUsuarioNaoEncontrado = errors.New("usuário da AniList não encontrado ou com a lista privada")

// formatoNomeAniList segue a regra de nome da AniList: letras, números e _, até 20.
var formatoNomeAniList = regexp.MustCompile(`^[A-Za-z0-9_]{2,20}$`)

// NomeAniListValido confere o nome antes de gastar uma requisição da cota.
func NomeAniListValido(nome string) bool {
	return formatoNomeAniList.MatchString(nome)
}

// ItemListaUsuario é uma entrada da lista pública de anime de um usuário da AniList.
type ItemListaUsuario struct {
	MalID     int
	Titulo    string
	Status    string // CURRENT, PLANNING, COMPLETED, DROPPED, PAUSED ou REPEATING
	Progresso int
	Nota      float64 // de 0 a 10; 0 é sem nota
	Episodios int     // total da obra; 0 quando desconhecido
}

const queryListaUsuario = `
query ($nome: String) {
  MediaListCollection(userName: $nome, type: ANIME) {
    lists {
      isCustomList
      entries {
        status
        progress
        score(format: POINT_10_DECIMAL)
        media { idMal episodes title { romaji english } }
      }
    }
  }
}`

type respostaListaUsuario struct {
	Colecao *struct {
		Listas []struct {
			Personalizada bool `json:"isCustomList"`
			Entradas      []struct {
				Status    string  `json:"status"`
				Progresso int     `json:"progress"`
				Nota      float64 `json:"score"`
				Midia     struct {
					MalID     *int `json:"idMal"`
					Episodios *int `json:"episodes"`
					Titulo    struct {
						Romaji  string `json:"romaji"`
						English string `json:"english"`
					} `json:"title"`
				} `json:"media"`
			} `json:"entries"`
		} `json:"lists"`
	} `json:"MediaListCollection"`
}

// ListaDoUsuario lê a lista pública de anime de um usuário da AniList numa requisição só.
// Devolve também quantas entradas ficaram de fora por não ter id do MyAnimeList, que é a
// chave do deck no AniDeck.
func (c *Client) ListaDoUsuario(ctx context.Context, nome string) ([]ItemListaUsuario, int, error) {
	if !NomeAniListValido(nome) {
		return nil, 0, ErrUsuarioNaoEncontrado
	}
	var resp respostaListaUsuario
	// aceitaParcial: o 404 de usuário inexistente traz "data" com a coleção nula. Sem ele,
	// o 404 marcaria a AniList como fora do ar no Painel Admin.
	if err := c.gqlRequestCom(ctx, queryListaUsuario, map[string]interface{}{"nome": nome}, &resp, true); err != nil {
		if strings.Contains(err.Error(), "status 404") {
			return nil, 0, ErrUsuarioNaoEncontrado
		}
		return nil, 0, err
	}
	if resp.Colecao == nil {
		return nil, 0, ErrUsuarioNaoEncontrado
	}
	return achatarLista(resp), contarSemMal(resp), nil
}

// achatarLista junta as listas padrão, ignora as personalizadas (repetem as mesmas
// entradas) e as obras sem id do MAL, e não repete obra.
func achatarLista(resp respostaListaUsuario) []ItemListaUsuario {
	vistos := map[int]bool{}
	var itens []ItemListaUsuario
	for _, lista := range resp.Colecao.Listas {
		if lista.Personalizada {
			continue
		}
		for _, e := range lista.Entradas {
			if e.Midia.MalID == nil || *e.Midia.MalID <= 0 || vistos[*e.Midia.MalID] {
				continue
			}
			vistos[*e.Midia.MalID] = true
			titulo := e.Midia.Titulo.Romaji
			if titulo == "" {
				titulo = e.Midia.Titulo.English
			}
			eps := 0
			if e.Midia.Episodios != nil {
				eps = *e.Midia.Episodios
			}
			itens = append(itens, ItemListaUsuario{
				MalID:     *e.Midia.MalID,
				Titulo:    titulo,
				Status:    e.Status,
				Progresso: e.Progresso,
				Nota:      e.Nota,
				Episodios: eps,
			})
		}
	}
	return itens
}

func contarSemMal(resp respostaListaUsuario) int {
	n := 0
	for _, lista := range resp.Colecao.Listas {
		if lista.Personalizada {
			continue
		}
		for _, e := range lista.Entradas {
			if e.Midia.MalID == nil || *e.Midia.MalID <= 0 {
				n++
			}
		}
	}
	return n
}
