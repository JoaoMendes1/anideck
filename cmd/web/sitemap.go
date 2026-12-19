package main

import (
	"encoding/json"
	"encoding/xml"
	"log"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/JoaoMendes1/anideck/internal/database"
)

// paginasFixas são as rotas públicas que valem a pena para busca. Telas que pedem login
// ficam de fora: o robô só veria a tela de entrar.
var paginasFixas = []string{"/", "/descobrir", "/rankings", "/membros", "/clas", "/privacidade"}

// validadeSitemap evita uma consulta ao banco a cada visita de robô.
const validadeSitemap = 6 * time.Hour

// fonteSitemap devolve os animes que entram no mapa do site.
type fonteSitemap interface {
	AnimesCurados() ([]int, error)
}

type urlSitemap struct {
	Loc string `xml:"loc"`
}

type conjuntoSitemap struct {
	XMLName xml.Name     `xml:"urlset"`
	Xmlns   string       `xml:"xmlns,attr"`
	URLs    []urlSitemap `xml:"url"`
}

// montarSitemap junta as páginas fixas e uma página por anime curado. Só a curadoria
// entra: é onde está a sinopse própria em português, o conteúdo que o AniDeck tem e os
// outros sites não.
func montarSitemap(ids []int) ([]byte, error) {
	conjunto := conjuntoSitemap{Xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9"}
	for _, p := range paginasFixas {
		conjunto.URLs = append(conjunto.URLs, urlSitemap{Loc: enderecoPublico + p})
	}
	vistos := map[int]bool{}
	for _, id := range ids {
		if id <= 0 || vistos[id] {
			continue
		}
		vistos[id] = true
		conjunto.URLs = append(conjunto.URLs, urlSitemap{Loc: enderecoPublico + "/anime/" + strconv.Itoa(id)})
	}
	corpo, err := xml.MarshalIndent(conjunto, "", "  ")
	if err != nil {
		return nil, err
	}
	return append([]byte(xml.Header), corpo...), nil
}

// servirSitemap entrega /sitemap.xml com cache em memória. Se o banco falhar, serve o
// último mapa bom; sem nenhum, só as páginas fixas.
func servirSitemap(fonte fonteSitemap) http.HandlerFunc {
	var (
		trava    sync.Mutex
		guardado []byte
		geradoEm time.Time
	)
	return func(w http.ResponseWriter, r *http.Request) {
		trava.Lock()
		if guardado == nil || time.Since(geradoEm) > validadeSitemap {
			ids, err := fonte.AnimesCurados()
			if err != nil {
				log.Printf("[SITEMAP] Falha ao ler a curadoria: %v", err)
			}
			if err == nil || guardado == nil {
				if corpo, errXML := montarSitemap(ids); errXML == nil {
					guardado, geradoEm = corpo, time.Now()
				}
			}
		}
		corpo := guardado
		trava.Unlock()

		w.Header().Set("Content-Type", "application/xml; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = w.Write(corpo)
	}
}

type fonteSitemapBanco struct{}

func (fonteSitemapBanco) AnimesCurados() ([]int, error) {
	if database.Client == nil {
		return nil, nil
	}
	dados, _, err := database.Client.From("curated_animes").
		Select("mal_id", "", false).
		Order("order_index", nil).
		Execute()
	if err != nil {
		return nil, err
	}
	var linhas []struct {
		MalID int `json:"mal_id"`
	}
	if err := json.Unmarshal(dados, &linhas); err != nil {
		return nil, err
	}
	ids := make([]int, 0, len(linhas))
	for _, l := range linhas {
		ids = append(ids, l.MalID)
	}
	return ids, nil
}
