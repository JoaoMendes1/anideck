package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/JoaoMendes1/anideck/internal/anilist"
	"github.com/JoaoMendes1/anideck/internal/middleware"
)

var listaAniListDeTeste = []anilist.ItemListaUsuario{
	{MalID: 52991, Titulo: "Sousou no Frieren", Status: "COMPLETED", Progresso: 0, Nota: 9.5, Episodios: 28},
	{MalID: 21, Titulo: "One Piece", Status: "CURRENT", Progresso: 1100, Nota: 8},
	{MalID: 1, Titulo: "Cowboy Bebop", Status: "PAUSED", Progresso: 5},
	{MalID: 5, Titulo: "Drop", Status: "DROPPED", Progresso: 2, Nota: 11},
	{MalID: 6, Titulo: "Revendo", Status: "REPEATING", Progresso: 3, Episodios: 12},
	{MalID: 7, Titulo: "Planejado", Status: "PLANNING"},
	{MalID: 8, Titulo: "Estranho", Status: "OUTRO"},
	{MalID: 0, Titulo: "Sem MAL", Status: "CURRENT"},
}

func TestConverterListaAniList(t *testing.T) {
	itens := ConverterListaAniList(listaAniListDeTeste)
	if len(itens) != 6 {
		t.Fatalf("esperava 6 itens válidos, veio %d: %+v", len(itens), itens)
	}
	porID := map[int]ItemImportacaoMAL{}
	for _, it := range itens {
		porID[it.MalID] = it
	}
	if f := porID[52991]; f.Status != "Completo" || f.EpisodiosAssistidos != 28 || f.Nota != 9.5 {
		t.Errorf("completo deveria contar a obra inteira: %+v", f)
	}
	if porID[6].Status != "Completo" || porID[6].EpisodiosAssistidos != 12 {
		t.Errorf("revendo conta como completo: %+v", porID[6])
	}
	if porID[21].EpisodiosAssistidos != 1100 || porID[21].Status != "Assistindo" {
		t.Errorf("assistindo: %+v", porID[21])
	}
	if porID[1].Status != "Quero Assistir" || porID[7].Status != "Quero Assistir" {
		t.Errorf("pausado e planejado viram Quero Assistir: %+v %+v", porID[1], porID[7])
	}
	if porID[5].Nota != 0 {
		t.Errorf("nota fora de 0–10 deveria ser descartada: %+v", porID[5])
	}
}

func TestMontarPreviaAniList(t *testing.T) {
	p := montarPreviaAniList(ConverterListaAniList(listaAniListDeTeste), 3)
	if p.Total != 6 || p.Completo != 2 || p.Assistindo != 1 || p.QueroAssistir != 2 || p.Dropado != 1 || p.SemMAL != 3 {
		t.Errorf("prévia errada: %+v", p)
	}
	if p.Episodios != 28+1100+5+2+12 {
		t.Errorf("episódios: %d", p.Episodios)
	}
}

func TestHandleImportAniList(t *testing.T) {
	buscaOriginal, importacaoOriginal := buscarListaAniList, executarImportacaoMAL
	defer func() { buscarListaAniList, executarImportacaoMAL = buscaOriginal, importacaoOriginal }()

	var nomePedido string
	buscarListaAniList = func(_ context.Context, nome string) ([]anilist.ItemListaUsuario, int, error) {
		nomePedido = nome
		switch nome {
		case "naoexiste":
			return nil, 0, anilist.ErrUsuarioNaoEncontrado
		case "foradoar":
			return nil, 0, errors.New("status 500")
		case "vazio":
			return nil, 2, nil
		}
		return listaAniListDeTeste, 1, nil
	}
	gravou := 0
	executarImportacaoMAL = func(token, userID string, itens []ItemImportacaoMAL, opcoes OpcoesImportacaoMAL) (ResumoImportacaoMAL, error) {
		gravou++
		if userID != "u-jwt" || opcoes.ImportarNotas {
			t.Errorf("usuário ou opções erradas: %s %+v", userID, opcoes)
		}
		return ResumoImportacaoMAL{TotalNoArquivo: len(itens), Importados: len(itens)}, nil
	}

	h := &EntriesHandler{}
	pedir := func(corpo map[string]interface{}, autenticado bool) *httptest.ResponseRecorder {
		b, _ := json.Marshal(corpo)
		req := httptest.NewRequest(http.MethodPost, "/api/entries/import/anilist", bytes.NewReader(b))
		if autenticado {
			ctx := context.WithValue(context.Background(), middleware.TokenKey, "tok")
			ctx = context.WithValue(ctx, middleware.UserIDKey, "u-jwt")
			req = req.WithContext(ctx)
		}
		rec := httptest.NewRecorder()
		h.HandleImportAniList(rec, req)
		return rec
	}

	rec := pedir(map[string]interface{}{"usuario": "@Taro", "previa": true}, true)
	var previa PreviaImportacaoAniList
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &previa) != nil || previa.Total != 6 || previa.SemMAL != 1 {
		t.Fatalf("prévia: %d %s", rec.Code, rec.Body.String())
	}
	if nomePedido != "Taro" || gravou != 0 {
		t.Errorf("prévia não pode gravar, e o @ sai do nome: %q %d", nomePedido, gravou)
	}

	rec = pedir(map[string]interface{}{"usuario": "Taro", "importar_notas": false}, true)
	if rec.Code != http.StatusOK || gravou != 1 {
		t.Errorf("importação: %d %s", rec.Code, rec.Body.String())
	}

	casos := []struct {
		usuario string
		codigo  int
	}{
		{"nome com espaço", http.StatusBadRequest},
		{"", http.StatusBadRequest},
		{"naoexiste", http.StatusNotFound},
		{"foradoar", http.StatusServiceUnavailable},
		{"vazio", http.StatusUnprocessableEntity},
	}
	for _, c := range casos {
		if rec := pedir(map[string]interface{}{"usuario": c.usuario}, true); rec.Code != c.codigo {
			t.Errorf("%q: esperava %d, veio %d", c.usuario, c.codigo, rec.Code)
		}
	}
	if rec := pedir(map[string]interface{}{"usuario": "Taro"}, false); rec.Code != http.StatusUnauthorized {
		t.Errorf("sem login: %d", rec.Code)
	}
	if gravou != 1 {
		t.Errorf("casos de erro não podem gravar: %d", gravou)
	}
}
