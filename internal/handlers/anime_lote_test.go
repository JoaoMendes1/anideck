package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/JoaoMendes1/anideck/internal/anilist"
)

func TestHandleGetAnimesByIDsRecusaLoteAcimaDoTeto(t *testing.T) {
	corpo, err := json.Marshal(map[string][]int{"ids": make([]int, maxIDsPorLote+1)})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/anime/bulk", bytes.NewReader(corpo))
	rec := httptest.NewRecorder()

	// O teto é conferido antes de qualquer consulta: o handler não chega a usar o cliente.
	(&AnimeHandler{}).HandleGetAnimesByIDs(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status %d, queria 400", rec.Code)
	}
}

func TestHandleGetAnimesByIDsRecusaCorpoInvalido(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/api/anime/bulk", bytes.NewReader([]byte("{")))
	rec := httptest.NewRecorder()

	(&AnimeHandler{}).HandleGetAnimesByIDs(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status %d, queria 400", rec.Code)
	}
}

// clienteComEpisodios devolve um anime com lista de episódios, como a curadoria entrega.
type clienteComEpisodios struct{ *anilist.MockClient }

func (clienteComEpisodios) GetAnimesByMalIDs(_ context.Context, ids []int) (*anilist.AnimeSearchResponse, error) {
	return &anilist.AnimeSearchResponse{Data: []anilist.Anime{{
		MalID: 1, Title: "Com episódios",
		StreamingEpisodes: []anilist.StreamingEpisode{{Title: "Episódio 1"}},
	}}}, nil
}

func TestHandleGetAnimesByIDsEpisodiosSoQuandoPedidos(t *testing.T) {
	casos := []struct {
		nome     string
		corpo    string
		esperado int
	}{
		{"sem pedir", `{"ids":[1]}`, 0},
		{"pedindo", `{"ids":[1],"episodios":true}`, 1},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/anime/bulk", bytes.NewReader([]byte(c.corpo)))
			rec := httptest.NewRecorder()
			(&AnimeHandler{AniListClient: clienteComEpisodios{anilist.NewMockClient()}}).HandleGetAnimesByIDs(rec, req)

			if rec.Code != http.StatusOK {
				t.Fatalf("status %d, queria 200", rec.Code)
			}
			var res anilist.AnimeSearchResponse
			if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
				t.Fatal(err)
			}
			if len(res.Data) != 1 || len(res.Data[0].StreamingEpisodes) != c.esperado {
				t.Errorf("episódios = %d, queria %d", len(res.Data[0].StreamingEpisodes), c.esperado)
			}
		})
	}
}
