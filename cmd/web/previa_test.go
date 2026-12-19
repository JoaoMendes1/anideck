package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type fonteFalsa struct {
	animes map[int][3]string
	perfis map[string]string
}

func (f fonteFalsa) Anime(id int) (string, string, string, bool) {
	a, ok := f.animes[id]
	return a[0], a[1], a[2], ok
}

func (f fonteFalsa) Perfil(handle string) (string, bool) {
	nome, ok := f.perfis[handle]
	return nome, ok
}

const indiceDeTeste = `<html><head>
    <title>AniDeck · seu deck de animes</title>
    <meta name="description" content="Padrão." />
    <meta property="og:title" content="AniDeck · seu deck de animes" />
    <meta property="og:description" content="Padrão og." />
    <meta property="og:url" content="https://anideck.joaomendes.dev.br/" />
    <meta property="og:image" content="https://anideck.joaomendes.dev.br/og-image.jpg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
</head><body></body></html>`

var fonteDeTeste = fonteFalsa{
	animes: map[int][3]string{
		52991: {"Frieren", "A **elfa** Frieren segue viagem.", "https://s4.anilist.co/capa.jpg"},
		1:     {"Sem Sinopse", "", ""},
		666:   {`<script>alert(1)</script>`, `"aspas" & <tags>`, "javascript:alert(1)"},
	},
	perfis: map[string]string{"joao": "João"},
}

func TestPreviaDoCaminho(t *testing.T) {
	casos := []struct {
		caminho      string
		ok           bool
		tituloTem    string
		descricaoTem string
	}{
		{"/anime/52991", true, "Frieren · AniDeck", "A elfa Frieren segue viagem."},
		{"/anime/1", true, "Sem Sinopse", "AniDeck"},
		{"/anime/999", false, "", ""},
		{"/anime/abc", false, "", ""},
		{"/u/joao", true, "João (@joao)", "João"},
		{"/u/joao/wrapped/2026", true, "Retrospectiva 2026 de João", "2026"},
		{"/u/privado", false, "", ""},
		{"/u/JOAO", false, "", ""},
		{"/deck", false, "", ""},
	}
	for _, c := range casos {
		p, ok := previaDoCaminho(c.caminho, fonteDeTeste)
		if ok != c.ok {
			t.Errorf("%s: ok = %v, esperado %v", c.caminho, ok, c.ok)
			continue
		}
		if !ok {
			continue
		}
		if !strings.Contains(p.Titulo, c.tituloTem) {
			t.Errorf("%s: título %q não contém %q", c.caminho, p.Titulo, c.tituloTem)
		}
		if !strings.Contains(p.Descricao, c.descricaoTem) {
			t.Errorf("%s: descrição %q não contém %q", c.caminho, p.Descricao, c.descricaoTem)
		}
		if !strings.HasPrefix(p.URL, enderecoPublico+c.caminho) {
			t.Errorf("%s: URL %q", c.caminho, p.URL)
		}
	}
	if _, ok := previaDoCaminho("/anime/52991", nil); ok {
		t.Error("fonte nil deveria desligar a prévia")
	}
}

func TestAplicarPrevia(t *testing.T) {
	p, _ := previaDoCaminho("/anime/52991", fonteDeTeste)
	html := aplicarPrevia(indiceDeTeste, p)
	for _, esperado := range []string{
		"<title>Frieren · AniDeck</title>",
		`<meta property="og:title" content="Frieren · AniDeck"`,
		`<meta property="og:image" content="https://s4.anilist.co/capa.jpg"`,
		`<meta property="og:url" content="https://anideck.joaomendes.dev.br/anime/52991"`,
		`<meta name="description" content="A elfa Frieren segue viagem."`,
	} {
		if !strings.Contains(html, esperado) {
			t.Errorf("faltou %q em:\n%s", esperado, html)
		}
	}
	if strings.Contains(html, "og:image:width") {
		t.Error("largura da imagem padrão não vale para a capa")
	}

	// Perfil sem imagem própria mantém a og-image padrão e o tamanho dela.
	p, _ = previaDoCaminho("/u/joao", fonteDeTeste)
	html = aplicarPrevia(indiceDeTeste, p)
	if !strings.Contains(html, "og-image.jpg") || !strings.Contains(html, "og:image:width") {
		t.Errorf("perfil deveria manter a imagem padrão:\n%s", html)
	}
}

func TestAplicarPreviaEscapaTextoDeFora(t *testing.T) {
	p, _ := previaDoCaminho("/anime/666", fonteDeTeste)
	html := aplicarPrevia(indiceDeTeste, p)
	if strings.Contains(html, "<script>") || strings.Contains(html, `"aspas"`) {
		t.Errorf("texto de fora virou HTML:\n%s", html)
	}
	if strings.Contains(html, "javascript:") {
		t.Error("imagem que não é https não pode entrar")
	}
}

func TestResumirTexto(t *testing.T) {
	longo := strings.Repeat("palavra ", 60)
	r := resumirTexto(longo, 50)
	if len([]rune(r)) > 51 || !strings.HasSuffix(r, "…") {
		t.Errorf("corte errado: %q", r)
	}
	if resumirTexto("curto", 50) != "curto" {
		t.Error("texto curto não deveria mudar")
	}
}

func TestServirEstaticosComPrevia(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(indiceDeTeste), 0o644); err != nil {
		t.Fatal(err)
	}
	handler := servirEstaticos(dir, fonteDeTeste)

	rec := httptest.NewRecorder()
	handler(rec, httptest.NewRequest(http.MethodGet, "/anime/52991", nil))
	if !strings.Contains(rec.Body.String(), "<title>Frieren · AniDeck</title>") {
		t.Errorf("rota de anime sem prévia: %s", rec.Body.String())
	}
	if rec.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("Cache-Control = %q", rec.Header().Get("Cache-Control"))
	}

	rec = httptest.NewRecorder()
	handler(rec, httptest.NewRequest(http.MethodGet, "/deck", nil))
	if !strings.Contains(rec.Body.String(), "<title>AniDeck · seu deck de animes</title>") {
		t.Errorf("rota sem prévia deveria servir o index original: %s", rec.Body.String())
	}
}

type sitemapFalso struct {
	ids []int
	err error
}

func (s *sitemapFalso) AnimesCurados() ([]int, error) { return s.ids, s.err }

func TestSitemap(t *testing.T) {
	fonte := &sitemapFalso{ids: []int{52991, 52991, 0, 21}}
	handler := servirSitemap(fonte)
	rec := httptest.NewRecorder()
	handler(rec, httptest.NewRequest(http.MethodGet, "/sitemap.xml", nil))
	corpo := rec.Body.String()
	if strings.Count(corpo, "/anime/52991<") != 1 || !strings.Contains(corpo, "/anime/21<") {
		t.Errorf("animes errados no mapa:\n%s", corpo)
	}
	if strings.Contains(corpo, "/anime/0<") {
		t.Error("id zero não entra")
	}
	if !strings.Contains(corpo, "<loc>https://anideck.joaomendes.dev.br/descobrir</loc>") {
		t.Error("faltou página fixa")
	}
	if !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/xml") {
		t.Errorf("Content-Type = %q", rec.Header().Get("Content-Type"))
	}
}

func TestSitemapSemBancoServeSoPaginasFixas(t *testing.T) {
	handler := servirSitemap(&sitemapFalso{err: errors.New("fora")})
	rec := httptest.NewRecorder()
	handler(rec, httptest.NewRequest(http.MethodGet, "/sitemap.xml", nil))
	if !strings.Contains(rec.Body.String(), "/rankings</loc>") || strings.Contains(rec.Body.String(), "/anime/") {
		t.Errorf("mapa inesperado:\n%s", rec.Body.String())
	}
}
