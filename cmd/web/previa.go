package main

import (
	"encoding/json"
	"fmt"
	"html"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/JoaoMendes1/anideck/internal/database"
)

// enderecoPublico é o mesmo do og:url do client/index.html. O link da prévia precisa ser
// absoluto: o WhatsApp e o Discord não resolvem caminho relativo.
const enderecoPublico = "https://anideck.joaomendes.dev.br"

// limiteDescricao corta a sinopse: as redes mostram umas duas linhas e descartam o resto.
const limiteDescricao = 200

// dadosPrevia é o que muda na prévia de uma página: o resto do index.html fica igual.
type dadosPrevia struct {
	Titulo    string
	Descricao string
	// Imagem vazia mantém a og-image.jpg padrão.
	Imagem string
	URL    string
}

// fontePrevia separa a leitura do banco da montagem da prévia, para o teste não precisar
// do Supabase.
type fontePrevia interface {
	// Anime devolve título, sinopse e capa. ok=false quando o AniDeck não conhece a obra.
	Anime(malID int) (titulo, sinopse, capa string, ok bool)
	// Perfil devolve o nome de exibição de um perfil PÚBLICO. ok=false para privado ou
	// inexistente: a prévia não pode confirmar que um perfil privado existe.
	Perfil(handle string) (nome string, ok bool)
}

var (
	rotaAnime   = regexp.MustCompile(`^/anime/(\d{1,9})/?$`)
	rotaPerfil  = regexp.MustCompile(`^/u/([a-z0-9_]{3,20})/?$`)
	rotaWrapped = regexp.MustCompile(`^/u/([a-z0-9_]{3,20})/wrapped/(\d{4})/?$`)
)

// previaDoCaminho decide a prévia de uma rota pública. ok=false deixa o index.html como está.
func previaDoCaminho(caminho string, fonte fontePrevia) (dadosPrevia, bool) {
	if fonte == nil {
		return dadosPrevia{}, false
	}
	if m := rotaAnime.FindStringSubmatch(caminho); m != nil {
		id, _ := strconv.Atoi(m[1])
		titulo, sinopse, capa, ok := fonte.Anime(id)
		if !ok || titulo == "" {
			return dadosPrevia{}, false
		}
		descricao := resumirTexto(sinopse, limiteDescricao)
		if descricao == "" {
			descricao = "Progresso por episódio, agenda e avaliações em português no AniDeck."
		}
		return dadosPrevia{
			Titulo:    titulo + " · AniDeck",
			Descricao: descricao,
			Imagem:    capa,
			URL:       enderecoPublico + "/anime/" + m[1],
		}, true
	}
	if m := rotaWrapped.FindStringSubmatch(caminho); m != nil {
		nome, ok := fonte.Perfil(m[1])
		if !ok {
			return dadosPrevia{}, false
		}
		return dadosPrevia{
			Titulo:    fmt.Sprintf("Retrospectiva %s de %s · AniDeck", m[2], nome),
			Descricao: fmt.Sprintf("Horas vistas, animes favoritos e gêneros de %s em %s.", nome, m[2]),
			URL:       enderecoPublico + "/u/" + m[1] + "/wrapped/" + m[2],
		}, true
	}
	if m := rotaPerfil.FindStringSubmatch(caminho); m != nil {
		nome, ok := fonte.Perfil(m[1])
		if !ok {
			return dadosPrevia{}, false
		}
		return dadosPrevia{
			Titulo:    fmt.Sprintf("%s (@%s) · AniDeck", nome, m[1]),
			Descricao: fmt.Sprintf("O que %s está assistindo, os favoritos e o gosto em animes.", nome),
			URL:       enderecoPublico + "/u/" + m[1],
		}, true
	}
	return dadosPrevia{}, false
}

// resumirTexto tira o Markdown simples da sinopse curada (**negrito**, *itálico*) e corta
// numa palavra inteira.
func resumirTexto(texto string, limite int) string {
	t := strings.NewReplacer("**", "", "*", "", "_", "", "\r", " ", "\n", " ").Replace(texto)
	t = strings.Join(strings.Fields(t), " ")
	if utf8.RuneCountInString(t) <= limite {
		return t
	}
	runas := []rune(t)[:limite]
	corte := string(runas)
	if i := strings.LastIndex(corte, " "); i > limite/2 {
		corte = corte[:i]
	}
	return strings.TrimRight(corte, " ,.;:") + "…"
}

var (
	tagTitulo     = regexp.MustCompile(`<title>[^<]*</title>`)
	metaDescricao = regexp.MustCompile(`<meta name="description" content="[^"]*"`)
	metaOG        = regexp.MustCompile(`<meta property="og:(title|description|url|image)" content="[^"]*"`)
	// A largura e a altura da og-image.jpg não valem para a capa de um anime.
	metaTamanho = regexp.MustCompile(`\s*<meta property="og:image:(width|height)" content="[^"]*" />`)
)

// aplicarPrevia troca título e metatags do index.html. Todo valor passa por escape: título
// de anime e nome de exibição vêm de fora e não podem virar HTML.
func aplicarPrevia(indice string, p dadosPrevia) string {
	titulo := html.EscapeString(p.Titulo)
	descricao := html.EscapeString(p.Descricao)
	out := tagTitulo.ReplaceAllLiteralString(indice, "<title>"+titulo+"</title>")
	out = metaDescricao.ReplaceAllLiteralString(out, `<meta name="description" content="`+descricao+`"`)
	out = metaOG.ReplaceAllStringFunc(out, func(tag string) string {
		campo := metaOG.FindStringSubmatch(tag)[1]
		valor := ""
		switch campo {
		case "title":
			valor = titulo
		case "description":
			valor = descricao
		case "url":
			valor = html.EscapeString(p.URL)
		case "image":
			if p.Imagem == "" || !strings.HasPrefix(p.Imagem, "https://") {
				return tag
			}
			valor = html.EscapeString(p.Imagem)
		}
		return `<meta property="og:` + campo + `" content="` + valor + `"`
	})
	if strings.HasPrefix(p.Imagem, "https://") {
		out = metaTamanho.ReplaceAllLiteralString(out, "")
	}
	return out
}

// fonteBanco lê a prévia do Supabase, só do que já está gravado: a prévia nunca chama a
// AniList, para um robô de rede social não gastar a cota de requisições do site.
type fonteBanco struct{}

func (fonteBanco) Anime(malID int) (string, string, string, bool) {
	if database.Client == nil {
		return "", "", "", false
	}
	id := strconv.Itoa(malID)
	var curados []struct {
		Titulo  string `json:"custom_title"`
		Sinopse string `json:"custom_synopsis"`
		Capa    string `json:"custom_cover_image"`
	}
	if dados, _, err := database.Client.From("curated_animes").
		Select("custom_title,custom_synopsis,custom_cover_image", "", false).
		Eq("mal_id", id).Limit(1, "").Execute(); err == nil {
		_ = json.Unmarshal(dados, &curados)
	}
	if len(curados) > 0 && curados[0].Titulo != "" {
		return curados[0].Titulo, curados[0].Sinopse, curados[0].Capa, true
	}
	var cache []struct {
		Titulo string `json:"title"`
	}
	if dados, _, err := database.Client.From("anime_metadata_cache").
		Select("title", "", false).
		Eq("mal_id", id).Limit(1, "").Execute(); err == nil {
		_ = json.Unmarshal(dados, &cache)
	}
	if len(cache) > 0 && cache[0].Titulo != "" {
		return cache[0].Titulo, "", "", true
	}
	return "", "", "", false
}

func (fonteBanco) Perfil(handle string) (string, bool) {
	if database.Client == nil {
		return "", false
	}
	var perfis []struct {
		Nome    string `json:"nome"`
		Publico bool   `json:"publico"`
	}
	dados, _, err := database.Client.From("profiles").
		Select("nome,publico", "", false).
		Eq("handle", handle).Limit(1, "").Execute()
	if err != nil || json.Unmarshal(dados, &perfis) != nil || len(perfis) == 0 || !perfis[0].Publico {
		return "", false
	}
	nome := strings.TrimSpace(perfis[0].Nome)
	if nome == "" {
		nome = "@" + handle
	}
	return nome, true
}
