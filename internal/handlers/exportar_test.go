package handlers

import (
	"context"
	"encoding/csv"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/JoaoMendes1/anideck/internal/middleware"
)

var deckDeTeste = []ItemExportacao{
	{MalID: 52991, Titulo: "Frieren", Status: "Completo", Nota: 9.5, Episodios: 28, Favorito: true, Anotacao: "obra-prima", AdicionadoEm: "2026-01-02", CompletadoEm: "2026-03-01"},
	{MalID: 21, Titulo: "One Piece", Status: "Em Dia", Episodios: 1100},
	{MalID: 1, Titulo: "Cowboy Bebop", Status: "Quero Assistir", Anotacao: "=HYPERLINK(\"x\")"},
	{MalID: 5, Titulo: "Drop", Status: "Dropado", Nota: 3.4},
}

func TestMontarCSVExportacao(t *testing.T) {
	corpo, err := MontarCSVExportacao(deckDeTeste)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(string(corpo), "\uFEFF") {
		t.Error("faltou o BOM para o Excel ler os acentos")
	}
	linhas, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(corpo), "\uFEFF"))).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(linhas) != 5 || linhas[0][0] != "mal_id" {
		t.Fatalf("linhas inesperadas: %v", linhas)
	}
	if linhas[1][3] != "9.5" || linhas[1][5] != "sim" || linhas[1][8] != "2026-03-01" {
		t.Errorf("Frieren errado: %v", linhas[1])
	}
	if linhas[2][3] != "" {
		t.Errorf("nota ausente deveria sair vazia: %v", linhas[2])
	}
	if !strings.HasPrefix(linhas[3][6], "'=") {
		t.Errorf("fórmula não foi neutralizada: %q", linhas[3][6])
	}
}

func TestMontarXMLExportacaoMALVoltaPeloImportador(t *testing.T) {
	corpo, err := MontarXMLExportacaoMAL(deckDeTeste)
	if err != nil {
		t.Fatal(err)
	}
	// O arquivo exportado precisa ser aceito pelo próprio importador do MAL do AniDeck.
	itens, err := ParsearXMLMyAnimeList(corpo)
	if err != nil {
		t.Fatalf("importador recusou o export: %v\n%s", err, corpo)
	}
	porID := map[int]ItemImportacaoMAL{}
	for _, it := range itens {
		porID[it.MalID] = it
	}
	if porID[52991].Status != "Completo" || porID[52991].Nota != 10 || porID[52991].EpisodiosAssistidos != 28 {
		t.Errorf("Frieren: %+v", porID[52991])
	}
	if porID[21].Status != "Assistindo" {
		t.Errorf("Em Dia deveria sair como Watching: %+v", porID[21])
	}
	if porID[1].Status != "Quero Assistir" || porID[5].Status != "Dropado" || porID[5].Nota != 3 {
		t.Errorf("status ou nota errados: %+v %+v", porID[1], porID[5])
	}
}

func TestHandleExportar(t *testing.T) {
	original := lerDeckParaExportar
	defer func() { lerDeckParaExportar = original }()

	var pediuPara string
	lerDeckParaExportar = func(token, userID string) ([]ItemExportacao, error) {
		pediuPara = userID
		return deckDeTeste, nil
	}
	h := &EntriesHandler{}
	pedir := func(url string, autenticado bool) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, url, nil)
		if autenticado {
			ctx := context.WithValue(context.Background(), middleware.TokenKey, "tok")
			ctx = context.WithValue(ctx, middleware.UserIDKey, "u-jwt")
			req = req.WithContext(ctx)
		}
		rec := httptest.NewRecorder()
		h.HandleExportar(rec, req)
		return rec
	}

	rec := pedir("/api/entries/exportar", true)
	if rec.Code != http.StatusOK || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/csv") {
		t.Fatalf("csv: %d %s", rec.Code, rec.Header().Get("Content-Type"))
	}
	if !strings.Contains(rec.Header().Get("Content-Disposition"), "attachment") || pediuPara != "u-jwt" {
		t.Errorf("cabeçalho ou usuário errado: %s %s", rec.Header().Get("Content-Disposition"), pediuPara)
	}

	rec = pedir("/api/entries/exportar?formato=mal", true)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<myanimelist>") {
		t.Errorf("mal: %d %s", rec.Code, rec.Body.String())
	}

	if rec = pedir("/api/entries/exportar?formato=pdf", true); rec.Code != http.StatusBadRequest {
		t.Errorf("formato inválido: %d", rec.Code)
	}
	if rec = pedir("/api/entries/exportar", false); rec.Code != http.StatusUnauthorized {
		t.Errorf("sem login: %d", rec.Code)
	}

	lerDeckParaExportar = func(string, string) ([]ItemExportacao, error) { return nil, errors.New("fora") }
	if rec = pedir("/api/entries/exportar", true); rec.Code != http.StatusInternalServerError {
		t.Errorf("banco fora: %d", rec.Code)
	}
}
