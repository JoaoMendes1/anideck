package handlers

import (
	"encoding/json"
	"log"
	"net/http"
	"strings"
)

// ResumoDoDia é o corpo de GET /api/rpg/hoje: o que o jogador já fez no dia de Brasília e o
// limite de cada atividade (rpg_resumo_do_dia, sql/149).
type ResumoDoDia struct {
	ExpedicoesFeitas int  `json:"expedicoes_feitas"`
	ExpedicoesLimite int  `json:"expedicoes_limite"`
	MasmorrasFeitas  int  `json:"masmorras_feitas"`
	MasmorrasLimite  int  `json:"masmorras_limite"`
	EventoFeito      bool `json:"evento_feito"`
	DuelosFeitos     int  `json:"duelos_feitos"`
	DuelosLimite     int  `json:"duelos_limite"`
	TemCla           bool `json:"tem_cla"`
	ClaAtacou        bool `json:"cla_atacou"`
	// Pendentes conta as atividades que ainda têm luta disponível hoje.
	Pendentes int `json:"pendentes"`
}

// AtividadesPendentes conta as atividades com luta disponível: expedições, masmorra, evento,
// duelos e, para quem tem clã, o ataque ao chefe do clã.
func AtividadesPendentes(r ResumoDoDia) int {
	pendentes := 0
	if r.ExpedicoesFeitas < r.ExpedicoesLimite {
		pendentes++
	}
	if r.MasmorrasFeitas < r.MasmorrasLimite {
		pendentes++
	}
	if !r.EventoFeito {
		pendentes++
	}
	if r.DuelosFeitos < r.DuelosLimite {
		pendentes++
	}
	if r.TemCla && !r.ClaAtacou {
		pendentes++
	}
	return pendentes
}

// lerRetornoResumoDoDia interpreta rpg_resumo_do_dia e completa o limite de duelos, que mora no Go.
func lerRetornoResumoDoDia(bruto string) (resumo ResumoDoDia, erro string, falhou bool) {
	var r struct {
		ResumoDoDia
		Ok   bool   `json:"ok"`
		Erro string `json:"erro"`
	}
	if strings.TrimSpace(bruto) == "" || json.Unmarshal([]byte(bruto), &r) != nil {
		return ResumoDoDia{}, "", true
	}
	if r.Erro != "" {
		return ResumoDoDia{}, r.Erro, false
	}
	if !r.Ok {
		return ResumoDoDia{}, "", true
	}
	r.DuelosLimite = duelosPorDia
	r.Pendentes = AtividadesPendentes(r.ResumoDoDia)
	return r.ResumoDoDia, "", false
}

// HandleGetResumoDoDia devolve o painel "Hoje" da Guilda numa leitura só.
func (h *RPGHandler) HandleGetResumoDoDia(w http.ResponseWriter, r *http.Request) {
	sessao, ok := abrirSessaoRPG(w, r)
	if !ok {
		return
	}
	bruto := sessao.dbClient.Rpc("rpg_resumo_do_dia", "", map[string]interface{}{})
	resumo, erro, falhou := lerRetornoResumoDoDia(bruto)
	if falhou {
		log.Printf("[RPG] Falha ao ler o resumo do dia (user=%s): %s", sessao.userID, bruto)
		responderErroJSON(w, http.StatusServiceUnavailable, "Resumo do dia indisponível no momento.")
		return
	}
	if erro != "" {
		responderErroJSON(w, http.StatusUnprocessableEntity, erro)
		return
	}
	responderJSON(w, http.StatusOK, resumo)
}
