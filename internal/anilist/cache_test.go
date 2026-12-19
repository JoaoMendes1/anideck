package anilist

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// relogio é um relógio de teste que só anda quando o teste manda.
type relogio struct{ t time.Time }

func (r *relogio) agora() time.Time { return r.t }

func cacheComRelogio(teto int) (*cacheDeFichas, *relogio) {
	r := &relogio{t: time.Unix(1_800_000_000, 0)}
	c := novoCacheDeFichas(teto)
	c.agora = r.agora
	return c, r
}

func TestCacheDeFichas_GuardaEDevolve(t *testing.T) {
	c, _ := cacheComRelogio(10)
	c.guardar(Anime{MalID: 1, Title: "Cowboy Bebop", Genres: []Genre{{Name: "Action"}}})

	a, existe, emCache := c.obter(1)
	if !emCache || !existe || a.Title != "Cowboy Bebop" || len(a.Genres) != 1 {
		t.Fatalf("obter = %+v, existe=%v, emCache=%v", a, existe, emCache)
	}
	if _, _, emCache := c.obter(2); emCache {
		t.Error("id nunca guardado não deveria estar em cache")
	}
}

func TestCacheDeFichas_DevolveCopia(t *testing.T) {
	c, _ := cacheComRelogio(10)
	c.guardar(Anime{MalID: 1, Title: "Original", Genres: []Genre{{Name: "Action"}}})

	// A curadoria altera a resposta; o que está guardado não pode mudar junto.
	a, _, _ := c.obter(1)
	a.Title = "Curado"
	a.Genres[0].Name = "Ação"

	b, _, _ := c.obter(1)
	if b.Title != "Original" || b.Genres[0].Name != "Action" {
		t.Errorf("a alteração vazou para o cache: %+v", b)
	}
}

func TestCacheDeFichas_VenceDepoisDaValidade(t *testing.T) {
	c, r := cacheComRelogio(10)
	c.guardar(Anime{MalID: 1})

	r.t = r.t.Add(validadeDaFicha - time.Second)
	if _, _, emCache := c.obter(1); !emCache {
		t.Fatal("ficha deveria valer até o fim da validade")
	}
	r.t = r.t.Add(time.Second)
	if _, _, emCache := c.obter(1); emCache {
		t.Error("ficha deveria vencer ao fim da validade")
	}
}

func TestCacheDeFichas_VenceQuandoOEpisodioVaiAoAr(t *testing.T) {
	c, r := cacheComRelogio(10)
	estreia := r.t.Add(10 * time.Minute)
	c.guardar(Anime{MalID: 1, NextAiringEpisode: &NextAiringEpisode{AiringAt: int(estreia.Unix()), Episode: 5}})

	r.t = r.t.Add(4 * time.Minute)
	a, _, emCache := c.obter(1)
	if !emCache {
		t.Fatal("ficha deveria estar em cache antes da estreia")
	}
	// Contagem refeita na leitura: faltam 6 minutos, não os 10 da hora da consulta.
	if got := a.NextAiringEpisode.TimeUntilAiring; got != 360 {
		t.Errorf("TimeUntilAiring = %d, esperado 360", got)
	}

	r.t = estreia
	if _, _, emCache := c.obter(1); emCache {
		t.Error("ficha deveria vencer quando o episódio vai ao ar")
	}
}

func TestCacheDeFichas_EpisodioJaPassadoNaoEntra(t *testing.T) {
	c, r := cacheComRelogio(10)
	c.guardar(Anime{MalID: 1, NextAiringEpisode: &NextAiringEpisode{AiringAt: int(r.t.Add(-time.Minute).Unix())}})
	if _, _, emCache := c.obter(1); emCache {
		t.Error("ficha com episódio já exibido não deveria ser guardada")
	}
}

func TestCacheDeFichas_Ausente(t *testing.T) {
	c, _ := cacheComRelogio(10)
	c.guardarAusente(7)
	if _, existe, emCache := c.obter(7); !emCache || existe {
		t.Errorf("ausente: existe=%v emCache=%v, esperado false/true", existe, emCache)
	}
}

func TestCacheDeFichas_RespeitaOTeto(t *testing.T) {
	c, _ := cacheComRelogio(3)
	for id := 1; id <= 10; id++ {
		c.guardar(Anime{MalID: id})
	}
	if n := len(c.itens); n > 3 {
		t.Errorf("cache com %d itens, teto 3", n)
	}
	if _, _, emCache := c.obter(10); !emCache {
		t.Error("o último guardado deveria estar em cache")
	}
}

// servidorAniList finge a AniList: responde ao lote com os ids pedidos que estão em
// conhecidos e conta as chamadas.
func servidorAniList(t *testing.T, conhecidos map[int]bool, chamadas *int32) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(chamadas, 1)
		w.Header().Set("X-RateLimit-Limit", "90")
		var corpo strings.Builder
		buf := make([]byte, 4096)
		for {
			n, err := r.Body.Read(buf)
			corpo.Write(buf[:n])
			if err != nil {
				break
			}
		}
		pedido := corpo.String()
		if strings.Contains(pedido, "idMal_in") {
			var midias []string
			for id := range conhecidos {
				if strings.Contains(pedido, fmt.Sprintf("%d", id)) {
					midias = append(midias, fmt.Sprintf(`{"idMal":%d,"title":{"romaji":"Anime %d"}}`, id, id))
				}
			}
			fmt.Fprintf(w, `{"data":{"Page":{"media":[%s]}}}`, strings.Join(midias, ","))
			return
		}
		// Consulta de reserva por apelidos: ninguém conhecido. A AniList real responde 404
		// com "data" quando algum apelido não existe.
		w.WriteHeader(http.StatusNotFound)
		fmt.Fprint(w, `{"errors":[{"message":"Not Found.","status":404}],"data":{"a99":null,"a33":null}}`)
	}))
}

func TestGetAnimesByMalIDs_SegundaChamadaNaoVaiAAniList(t *testing.T) {
	antigo := fichasDoLote
	fichasDoLote = novoCacheDeFichas(100)
	defer func() { fichasDoLote = antigo }()

	var chamadas int32
	srv := servidorAniList(t, map[int]bool{11: true, 22: true}, &chamadas)
	defer srv.Close()
	c := &Client{httpClient: srv.Client(), ritmo: novoRitmo(), baseURL: srv.URL}

	// 99 não existe: gera a consulta de reserva na primeira vez e fica lembrado como ausente.
	res, err := c.GetAnimesByMalIDs(context.Background(), []int{11, 22, 99})
	if err != nil || len(res.Data) != 2 {
		t.Fatalf("primeira chamada: %v, %d animes", err, len(res.Data))
	}
	primeira := atomic.LoadInt32(&chamadas)
	if primeira != 2 {
		t.Fatalf("primeira chamada fez %d pedidos, esperado 2 (lote + apelidos)", primeira)
	}

	res, err = c.GetAnimesByMalIDs(context.Background(), []int{22, 11, 99})
	if err != nil || len(res.Data) != 2 {
		t.Fatalf("segunda chamada: %v, %d animes", err, len(res.Data))
	}
	if n := atomic.LoadInt32(&chamadas); n != primeira {
		t.Errorf("segunda chamada foi à AniList (%d pedidos a mais)", n-primeira)
	}

	// Id novo no deck: só ele vai à AniList.
	if _, err := c.GetAnimesByMalIDs(context.Background(), []int{11, 22, 33}); err != nil {
		t.Fatal(err)
	}
	if n := atomic.LoadInt32(&chamadas); n == primeira {
		t.Error("id novo deveria ir à AniList")
	}
}

func TestRitmo_PausaCompartilhadaDesisteComPrazoCurto(t *testing.T) {
	r := novoRitmo()
	r.pausar(time.Minute)

	ctx, cancelar := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelar()
	inicio := time.Now()
	err := r.aguardar(ctx)
	if !errors.Is(err, ErrAniListEmPausa) {
		t.Fatalf("err = %v, esperado ErrAniListEmPausa", err)
	}
	if d := time.Since(inicio); d > 100*time.Millisecond {
		t.Errorf("deveria desistir na hora, levou %s", d)
	}
}

func TestRitmo_PausaMenorNaoEncurtaAMaior(t *testing.T) {
	r := novoRitmo()
	r.pausar(time.Minute)
	fim := r.pausaAte
	r.pausar(time.Second)
	if !r.pausaAte.Equal(fim) {
		t.Error("pausa menor encurtou a pausa em vigor")
	}
}

func TestRitmo_AcompanhaOLimiteDaAniList(t *testing.T) {
	r := novoRitmo()
	r.ajustarAoLimite("30")
	if got := float64(r.limitador.Limit()); got < 0.39 || got > 0.41 {
		t.Errorf("ritmo = %.2f req/s, esperado 0,4 (80%% de 30 por minuto)", got)
	}
	if got := r.limitador.Burst(); got != 3 {
		t.Errorf("rajada = %d, esperado 3", got)
	}

	// Cabeçalho ausente ou inválido não mexe no ritmo.
	r.ajustarAoLimite("")
	r.ajustarAoLimite("abc")
	if got := r.limitador.Burst(); got != 3 {
		t.Errorf("cabeçalho inválido alterou a rajada para %d", got)
	}
}

func TestNewClient_CompartilhaORitmo(t *testing.T) {
	if NewClient().ritmo != NewClient().ritmo {
		t.Error("cada cliente ganhou um ritmo próprio; o limite da AniList é por IP")
	}
}

func TestGqlRequest_429PausaTodosOsClientes(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Retry-After", "60")
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()

	compartilhado := novoRitmo()
	a := &Client{httpClient: srv.Client(), ritmo: compartilhado, baseURL: srv.URL}
	b := &Client{httpClient: srv.Client(), ritmo: compartilhado, baseURL: srv.URL}

	ctx, cancelar := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancelar()
	var out map[string]any
	if err := a.gqlRequest(ctx, "{}", nil, &out); !errors.Is(err, ErrAniListEmPausa) {
		t.Fatalf("cliente a: err = %v, esperado ErrAniListEmPausa", err)
	}
	inicio := time.Now()
	if err := b.gqlRequest(ctx, "{}", nil, &out); !errors.Is(err, ErrAniListEmPausa) {
		t.Fatalf("cliente b: err = %v, esperado ErrAniListEmPausa", err)
	}
	if d := time.Since(inicio); d > 100*time.Millisecond {
		t.Errorf("o segundo cliente esperou %s em vez de desistir na hora", d)
	}
}

func TestGqlRequest_404ParcialSoNaConsultaPorApelidos(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		fmt.Fprint(w, `{"errors":[{"status":404}],"data":{"a1":{"idMal":1},"a2":null}}`)
	}))
	defer srv.Close()
	c := &Client{httpClient: srv.Client(), ritmo: novoRitmo(), baseURL: srv.URL}

	var parcial map[string]*aniListMedia
	if err := c.gqlRequestCom(context.Background(), "{}", nil, &parcial, true); err != nil {
		t.Fatalf("consulta por apelidos: %v", err)
	}
	if parcial["a1"] == nil || parcial["a2"] != nil {
		t.Errorf("resultado parcial = %+v", parcial)
	}

	// Nas outras consultas, 404 continua sendo erro: o detalhe cai na reserva do banco.
	var out map[string]any
	if err := c.gqlRequest(context.Background(), "{}", nil, &out); err == nil {
		t.Error("gqlRequest aceitou 404")
	}
}

func TestCacheDeEstatisticas_GuardaCopiaEVence(t *testing.T) {
	r := &relogio{t: time.Unix(1_800_000_000, 0)}
	c := &cacheDeEstatisticas{itens: make(map[int]estatisticasGuardadas), teto: 10, agora: r.agora}
	original := AnimeStatistics{Scores: []ScoreDistribution{{Score: 10, Votes: 5}}}
	c.guardar(1, original)
	original.Scores[0].Votes = 999 // quem guardou altera depois

	e, ok := c.obter(1)
	if !ok || e.Scores[0].Votes != 5 {
		t.Fatalf("obter = %+v, %v; esperado 5 votos", e, ok)
	}
	e.Scores[0].Votes = 1 // quem leu altera
	if e2, _ := c.obter(1); e2.Scores[0].Votes != 5 {
		t.Error("alteração de quem leu vazou para o cache")
	}

	r.t = r.t.Add(validadeDaFicha)
	if _, ok := c.obter(1); ok {
		t.Error("estatísticas deveriam vencer ao fim da validade")
	}
}

func TestGetAnimeStatistics_SegundaChamadaNaoVaiAAniList(t *testing.T) {
	antigo := estatisticasEmCache
	estatisticasEmCache = &cacheDeEstatisticas{itens: make(map[int]estatisticasGuardadas), teto: 10, agora: time.Now}
	defer func() { estatisticasEmCache = antigo }()

	var chamadas int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&chamadas, 1)
		fmt.Fprint(w, `{"data":{"Media":{"stats":{"scoreDistribution":[{"score":100,"amount":4}],"statusDistribution":[{"status":"COMPLETED","amount":4}]}}}}`)
	}))
	defer srv.Close()
	c := &Client{httpClient: srv.Client(), ritmo: novoRitmo(), baseURL: srv.URL}

	for i := 0; i < 2; i++ {
		res, err := c.GetAnimeStatistics(context.Background(), "5114")
		if err != nil || len(res.Data.Scores) != 1 || res.Data.Scores[0].Score != 10 {
			t.Fatalf("chamada %d: %+v, %v", i+1, res, err)
		}
	}
	if n := atomic.LoadInt32(&chamadas); n != 1 {
		t.Errorf("foram %d chamadas à AniList, esperado 1", n)
	}
}
