package anilist

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func clienteDeTeste(t *testing.T, status int, corpo string) *Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(corpo))
	}))
	t.Cleanup(srv.Close)
	c := NewClient()
	c.baseURL = srv.URL
	c.httpClient = &http.Client{Timeout: 5 * time.Second}
	return c
}

func TestListaDoUsuario(t *testing.T) {
	corpo := `{"data":{"MediaListCollection":{"lists":[
	  {"isCustomList":false,"entries":[
	    {"status":"COMPLETED","progress":28,"score":9.5,"media":{"idMal":52991,"episodes":28,"title":{"romaji":"Sousou no Frieren","english":"Frieren"}}},
	    {"status":"CURRENT","progress":3,"score":0,"media":{"idMal":null,"episodes":null,"title":{"romaji":"Só AniList","english":""}}}
	  ]},
	  {"isCustomList":true,"entries":[
	    {"status":"COMPLETED","progress":28,"score":9.5,"media":{"idMal":52991,"episodes":28,"title":{"romaji":"Sousou no Frieren","english":"Frieren"}}}
	  ]},
	  {"isCustomList":false,"entries":[
	    {"status":"PLANNING","progress":0,"score":0,"media":{"idMal":1,"episodes":26,"title":{"romaji":"","english":"Cowboy Bebop"}}}
	  ]}
	]}}}`
	itens, semMAL, err := clienteDeTeste(t, http.StatusOK, corpo).ListaDoUsuario(context.Background(), "Taro")
	if err != nil {
		t.Fatal(err)
	}
	if len(itens) != 2 || semMAL != 1 {
		t.Fatalf("itens=%+v semMAL=%d", itens, semMAL)
	}
	if itens[0].MalID != 52991 || itens[0].Nota != 9.5 || itens[0].Episodios != 28 {
		t.Errorf("Frieren: %+v", itens[0])
	}
	if itens[1].Titulo != "Cowboy Bebop" {
		t.Errorf("sem romaji deveria cair no inglês: %+v", itens[1])
	}
}

func TestListaDoUsuarioNaoEncontrado(t *testing.T) {
	corpo := `{"errors":[{"message":"User not found","status":404}],"data":{"MediaListCollection":null}}`
	_, _, err := clienteDeTeste(t, http.StatusNotFound, corpo).ListaDoUsuario(context.Background(), "ninguem")
	if !errors.Is(err, ErrUsuarioNaoEncontrado) {
		t.Errorf("esperava ErrUsuarioNaoEncontrado, veio %v", err)
	}
	StateMutex.RLock()
	saude := ApiHealth
	StateMutex.RUnlock()
	if saude == "OFFLINE" {
		t.Error("usuário inexistente não pode marcar a AniList como fora do ar")
	}
	if _, _, err := NewClient().ListaDoUsuario(context.Background(), "nome inválido!"); !errors.Is(err, ErrUsuarioNaoEncontrado) {
		t.Errorf("nome inválido deveria falhar antes da requisição: %v", err)
	}
}
