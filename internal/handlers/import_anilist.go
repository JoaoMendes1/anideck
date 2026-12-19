package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/JoaoMendes1/anideck/internal/anilist"
	"github.com/JoaoMendes1/anideck/internal/middleware"
)

// buscarListaAniList é trocada no teste; em produção usa o cliente com o ritmo único do
// processo, que respeita o limite da AniList e o Kill Switch.
var buscarListaAniList = func(ctx context.Context, nome string) ([]anilist.ItemListaUsuario, int, error) {
	return anilist.NewClient().ListaDoUsuario(ctx, nome)
}

// MapearStatusAniList converte o status da lista da AniList para o do AniDeck, com a
// mesma regra do importador do MAL: pausado vira Quero Assistir.
func MapearStatusAniList(status string) (string, bool) {
	switch status {
	case "COMPLETED", "REPEATING":
		return "Completo", true
	case "CURRENT":
		return "Assistindo", true
	case "PLANNING", "PAUSED":
		return "Quero Assistir", true
	case "DROPPED":
		return "Dropado", true
	default:
		return "", false
	}
}

// ConverterListaAniList leva a lista da AniList para o formato do importador do MAL, que
// já sabe gravar entradas e episódios sem XP cheio (faixa Acervo) e sem sujar o Streak.
func ConverterListaAniList(itens []anilist.ItemListaUsuario) []ItemImportacaoMAL {
	saida := make([]ItemImportacaoMAL, 0, len(itens))
	for _, it := range itens {
		status, ok := MapearStatusAniList(it.Status)
		if !ok || it.MalID <= 0 {
			continue
		}
		eps := it.Progresso
		// Quem completou ou está revendo viu a obra inteira, mesmo que o progresso da
		// revisão atual seja menor.
		if status == "Completo" && it.Episodios > eps {
			eps = it.Episodios
		}
		eps = max(0, min(eps, maxEpisodiosPorAnimeMAL))
		nota := it.Nota
		if nota < 0 || nota > 10 {
			nota = 0
		}
		saida = append(saida, ItemImportacaoMAL{
			MalID:               it.MalID,
			Titulo:              strings.TrimSpace(it.Titulo),
			Status:              status,
			EpisodiosAssistidos: eps,
			Nota:                nota,
		})
	}
	return saida
}

// PreviaImportacaoAniList resume a lista antes de gravar, como a prévia do MAL na tela.
type PreviaImportacaoAniList struct {
	Total         int `json:"total"`
	Completo      int `json:"completo"`
	Assistindo    int `json:"assistindo"`
	QueroAssistir int `json:"quero_assistir"`
	Dropado       int `json:"dropado"`
	Episodios     int `json:"episodios"`
	SemMAL        int `json:"sem_mal"`
}

func montarPreviaAniList(itens []ItemImportacaoMAL, semMAL int) PreviaImportacaoAniList {
	p := PreviaImportacaoAniList{Total: len(itens), SemMAL: semMAL}
	for _, it := range itens {
		p.Episodios += it.EpisodiosAssistidos
		switch it.Status {
		case "Completo":
			p.Completo++
		case "Assistindo":
			p.Assistindo++
		case "Quero Assistir":
			p.QueroAssistir++
		case "Dropado":
			p.Dropado++
		}
	}
	return p
}

// HandleImportAniList importa a lista pública de um usuário da AniList pelo nome.
// Com "previa": true só devolve o resumo, sem gravar nada.
func (h *EntriesHandler) HandleImportAniList(w http.ResponseWriter, r *http.Request) {
	token, ok := r.Context().Value(middleware.TokenKey).(string)
	userID, userOk := r.Context().Value(middleware.UserIDKey).(string)
	if !ok || !userOk || strings.TrimSpace(token) == "" || strings.TrimSpace(userID) == "" {
		http.Error(w, "Não autorizado", http.StatusUnauthorized)
		return
	}

	var req struct {
		Usuario           string `json:"usuario"`
		Previa            bool   `json:"previa"`
		ImportarNotas     *bool  `json:"importar_notas"`
		IgnorarDuplicados *bool  `json:"ignorar_duplicados"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Pedido inválido.", http.StatusBadRequest)
		return
	}
	nome := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(req.Usuario), "@"))
	if !anilist.NomeAniListValido(nome) {
		http.Error(w, "Digite o nome de usuário da AniList: letras, números e _.", http.StatusBadRequest)
		return
	}

	prazo, cancelar := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancelar()
	brutos, semMAL, err := buscarListaAniList(prazo, nome)
	if errors.Is(err, anilist.ErrUsuarioNaoEncontrado) {
		http.Error(w, "Não achamos esse usuário na AniList, ou a lista dele é privada.", http.StatusNotFound)
		return
	}
	if err != nil {
		log.Printf("[IMPORT ANILIST] Falha ao ler a lista de %s: %v", nome, err)
		http.Error(w, "A AniList não respondeu agora. Tente de novo em alguns minutos.", http.StatusServiceUnavailable)
		return
	}

	itens := ConverterListaAniList(brutos)
	if len(itens) == 0 {
		http.Error(w, "A lista desse usuário está vazia ou só tem obras que o AniDeck ainda não reconhece.", http.StatusUnprocessableEntity)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	if req.Previa {
		_ = json.NewEncoder(w).Encode(montarPreviaAniList(itens, semMAL))
		return
	}

	opcoes := OpcoesImportacaoMAL{ImportarNotas: true, IgnorarDuplicados: true}
	if req.ImportarNotas != nil {
		opcoes.ImportarNotas = *req.ImportarNotas
	}
	if req.IgnorarDuplicados != nil {
		opcoes.IgnorarDuplicados = *req.IgnorarDuplicados
	}
	resumo, err := executarImportacaoMAL(token, userID, itens, opcoes)
	if err != nil {
		log.Printf("[ERRO DB] HandleImportAniList (user=%s): %v", userID, err)
		w.Header().Del("Content-Type")
		http.Error(w, "Erro ao importar lista para o Deck", http.StatusInternalServerError)
		return
	}
	_ = json.NewEncoder(w).Encode(resumo)
}
