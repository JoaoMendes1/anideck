package handlers

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"log"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	postgrest "github.com/supabase-community/postgrest-go"

	"github.com/JoaoMendes1/anideck/internal/database"
	"github.com/JoaoMendes1/anideck/internal/middleware"
)

// ItemExportacao é uma linha do deck pronta para sair em CSV ou XML.
type ItemExportacao struct {
	MalID        int
	Titulo       string
	Status       string
	Nota         float64
	Episodios    int
	Favorito     bool
	Anotacao     string
	AdicionadoEm string
	CompletadoEm string
}

// statusParaMAL converte o status do AniDeck para o nome que o importador do MyAnimeList
// aceita. "Em Dia" é um Assistindo que alcançou o último episódio lançado.
func statusParaMAL(status string) string {
	switch status {
	case "Completo":
		return "Completed"
	case "Assistindo", "Em Dia":
		return "Watching"
	case "Dropado":
		return "Dropped"
	default:
		return "Plan to Watch"
	}
}

// csvSeguro impede que uma anotação começando com =, +, - ou @ vire fórmula ao abrir o
// arquivo no Excel ou no Google Planilhas (injeção de CSV).
func csvSeguro(texto string) string {
	if texto != "" && strings.ContainsRune("=+-@\t\r", rune(texto[0])) {
		return "'" + texto
	}
	return texto
}

func formatarNota(nota float64) string {
	if nota <= 0 {
		return ""
	}
	return strconv.FormatFloat(nota, 'f', -1, 64)
}

// MontarCSVExportacao gera o CSV com cabeçalho em português, separado por vírgula e em
// UTF-8 com BOM, para o Excel abrir os acentos certos.
func MontarCSVExportacao(itens []ItemExportacao) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString("\uFEFF")
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"mal_id", "titulo", "status", "nota", "episodios_vistos", "favorito", "anotacao", "adicionado_em", "completado_em"})
	for _, it := range itens {
		favorito := "nao"
		if it.Favorito {
			favorito = "sim"
		}
		if err := w.Write([]string{
			strconv.Itoa(it.MalID),
			csvSeguro(it.Titulo),
			it.Status,
			formatarNota(it.Nota),
			strconv.Itoa(it.Episodios),
			favorito,
			csvSeguro(it.Anotacao),
			it.AdicionadoEm,
			it.CompletadoEm,
		}); err != nil {
			return nil, err
		}
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

type xmlExportMAL struct {
	XMLName xml.Name           `xml:"myanimelist"`
	Info    xmlExportMALInfo   `xml:"myinfo"`
	Animes  []xmlExportMALItem `xml:"anime"`
}

type xmlExportMALInfo struct {
	TotalAnime int `xml:"user_total_anime"`
}

type xmlExportMALItem struct {
	MalID     int    `xml:"series_animedb_id"`
	Titulo    string `xml:"series_title"`
	Episodios int    `xml:"my_watched_episodes"`
	Nota      int    `xml:"my_score"`
	Status    string `xml:"my_status"`
	Atualizar int    `xml:"update_on_import"`
}

// MontarXMLExportacaoMAL gera o XML no formato do export do MyAnimeList, aceito pelo
// importador do MAL e pelo da AniList. A nota do MAL é inteira de 0 a 10.
func MontarXMLExportacaoMAL(itens []ItemExportacao) ([]byte, error) {
	doc := xmlExportMAL{Info: xmlExportMALInfo{TotalAnime: len(itens)}}
	for _, it := range itens {
		nota := int(it.Nota + 0.5)
		if nota < 0 || nota > 10 {
			nota = 0
		}
		doc.Animes = append(doc.Animes, xmlExportMALItem{
			MalID:     it.MalID,
			Titulo:    it.Titulo,
			Episodios: it.Episodios,
			Nota:      nota,
			Status:    statusParaMAL(it.Status),
			Atualizar: 1,
		})
	}
	corpo, err := xml.MarshalIndent(doc, "", "  ")
	if err != nil {
		return nil, err
	}
	return append([]byte(xml.Header), corpo...), nil
}

// lerDeckParaExportar junta entradas, contagem de episódios e títulos do cache. Tudo é
// lido com o token do usuário: a RLS garante que só sai o deck dele.
var lerDeckParaExportar = func(token, userID string) ([]ItemExportacao, error) {
	dbClient, err := database.ClientWithToken(token)
	if err != nil {
		return nil, err
	}
	type entrada struct {
		MalID        int      `json:"mal_id"`
		Status       string   `json:"status"`
		Nota         *float64 `json:"nota"`
		Anotacao     *string  `json:"anotacao"`
		Favorito     *bool    `json:"is_favorite"`
		CriadoEm     string   `json:"created_at"`
		CompletadoEm *string  `json:"completado_em"`
	}
	entradas, err := paginar[entrada](func(de, ate int) ([]byte, error) {
		dados, _, err := dbClient.From("media_entries").
			Select("mal_id,status,nota,anotacao,is_favorite,created_at,completado_em", "", false).
			Eq("user_id", userID).
			Order("created_at", &postgrest.OrderOpts{Ascending: true}).
			Range(de, ate, "").
			Execute()
		return dados, err
	}, tamanhoPaginaPostgREST)
	if err != nil {
		return nil, err
	}

	marcados, err := lerEpisodiosMarcados(dbClient, userID, nil)
	if err != nil {
		return nil, err
	}

	titulos := map[int]string{}
	if len(entradas) > 0 {
		ids := make([]string, 0, len(entradas))
		for _, e := range entradas {
			ids = append(ids, strconv.Itoa(e.MalID))
		}
		// Lotes de 200 ids: a lista inteira num filtro in.() estoura o tamanho da URL.
		for i := 0; i < len(ids); i += 200 {
			fim := min(i+200, len(ids))
			var linhas []struct {
				MalID  int    `json:"mal_id"`
				Titulo string `json:"title"`
			}
			if dados, _, errT := dbClient.From("anime_metadata_cache").
				Select("mal_id,title", "", false).
				In("mal_id", ids[i:fim]).
				Execute(); errT == nil && json.Unmarshal(dados, &linhas) == nil {
				for _, l := range linhas {
					titulos[l.MalID] = l.Titulo
				}
			}
		}
	}

	itens := make([]ItemExportacao, 0, len(entradas))
	for _, e := range entradas {
		it := ItemExportacao{
			MalID:        e.MalID,
			Titulo:       titulos[e.MalID],
			Status:       e.Status,
			Episodios:    len(marcados[e.MalID]),
			AdicionadoEm: dataCurta(e.CriadoEm),
		}
		if e.Nota != nil {
			it.Nota = *e.Nota
		}
		if e.Anotacao != nil {
			it.Anotacao = *e.Anotacao
		}
		if e.Favorito != nil {
			it.Favorito = *e.Favorito
		}
		if e.CompletadoEm != nil {
			it.CompletadoEm = dataCurta(*e.CompletadoEm)
		}
		itens = append(itens, it)
	}
	sort.SliceStable(itens, func(a, b int) bool {
		return strings.ToLower(itens[a].Titulo) < strings.ToLower(itens[b].Titulo)
	})
	return itens, nil
}

// dataCurta guarda só o dia (AAAA-MM-DD) no fuso de Brasília, o mesmo da Guilda.
func dataCurta(iso string) string {
	t, err := time.Parse(time.RFC3339Nano, iso)
	if err != nil {
		return ""
	}
	return t.In(fusoGuilda).Format("2006-01-02")
}

// HandleExportar devolve o deck inteiro do usuário como arquivo para baixar.
// ?formato=csv (padrão) ou ?formato=mal (XML do MyAnimeList).
func (h *EntriesHandler) HandleExportar(w http.ResponseWriter, r *http.Request) {
	token, ok := r.Context().Value(middleware.TokenKey).(string)
	userID, userOk := r.Context().Value(middleware.UserIDKey).(string)
	if !ok || !userOk || strings.TrimSpace(token) == "" || strings.TrimSpace(userID) == "" {
		http.Error(w, "Não autorizado", http.StatusUnauthorized)
		return
	}
	formato := r.URL.Query().Get("formato")
	if formato == "" {
		formato = "csv"
	}
	if formato != "csv" && formato != "mal" {
		http.Error(w, "Formato inválido: use csv ou mal.", http.StatusBadRequest)
		return
	}

	itens, err := lerDeckParaExportar(token, userID)
	if err != nil {
		log.Printf("[EXPORTAR] Falha ao ler o deck (user=%s): %v", userID, err)
		http.Error(w, "Não foi possível ler o seu deck agora.", http.StatusInternalServerError)
		return
	}

	hoje := time.Now().In(fusoGuilda).Format("2006-01-02")
	var corpo []byte
	var tipo, nome string
	if formato == "mal" {
		corpo, err = MontarXMLExportacaoMAL(itens)
		tipo, nome = "application/xml; charset=utf-8", "anideck-mal-"+hoje+".xml"
	} else {
		corpo, err = MontarCSVExportacao(itens)
		tipo, nome = "text/csv; charset=utf-8", "anideck-deck-"+hoje+".csv"
	}
	if err != nil {
		http.Error(w, "Não foi possível montar o arquivo.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", tipo)
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, nome))
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(corpo)
}
