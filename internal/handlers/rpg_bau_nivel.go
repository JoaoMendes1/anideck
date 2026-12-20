package handlers

import (
	"encoding/json"
	"log"
	"net/http"
	"strings"
)

// NivelPremiado é o prêmio de um nível no baú (rpg_premio_do_nivel, sql/148) e o que ele liberou.
type NivelPremiado struct {
	Nivel    int      `json:"nivel"`
	Ouro     int      `json:"ouro"`
	Bilhetes int      `json:"bilhetes"`
	Monstros []string `json:"monstros"`
	// Itens é quantos equipamentos desse nível servem a algum herói desbloqueado.
	Itens int `json:"itens"`
}

// RespostaBauDeNivel é o corpo de POST /api/rpg/bau-nivel.
type RespostaBauDeNivel struct {
	Nivel          int             `json:"nivel"`
	Niveis         []NivelPremiado `json:"niveis"`
	OuroGanho      int             `json:"ouro_ganho"`
	BilhetesGanhos int             `json:"bilhetes_ganhos"`
	Ouro           int             `json:"ouro"`
	Bilhetes       int             `json:"bilhetes"`
}

// PremioDoNivel espelha rpg_premio_do_nivel (sql/148): 30 × nível de Ouro e 2 bilhetes, com 5
// bilhetes a mais nos múltiplos de 5.
func PremioDoNivel(nivel int) (ouro, bilhetes int) {
	if nivel < 1 {
		return 0, 0
	}
	bilhetes = 2
	if nivel%5 == 0 {
		bilhetes += 5
	}
	return 30 * nivel, bilhetes
}

// BausDeNivelPendentes diz quantos níveis ainda não foram premiados. Sem leitura do banco
// (premiado zero), não há baú: o aviso só aparece com a coluna do sql/148 lida.
func BausDeNivelPendentes(nivelAtual, nivelPremiado int) int {
	if nivelPremiado < 1 || nivelAtual <= nivelPremiado {
		return 0
	}
	return nivelAtual - nivelPremiado
}

// lerRetornoBauDeNivel interpreta rpg_resgatar_bau_nivel. `falhou` é resposta fora do formato;
// `erro` é regra recusada (sem personagem).
func lerRetornoBauDeNivel(bruto string) (resposta RespostaBauDeNivel, erro string, falhou bool) {
	var r struct {
		RespostaBauDeNivel
		Ok   bool   `json:"ok"`
		Erro string `json:"erro"`
	}
	if strings.TrimSpace(bruto) == "" || json.Unmarshal([]byte(bruto), &r) != nil {
		return RespostaBauDeNivel{}, "", true
	}
	if r.Erro != "" {
		return RespostaBauDeNivel{}, r.Erro, false
	}
	if !r.Ok {
		return RespostaBauDeNivel{}, "", true
	}
	if r.Niveis == nil {
		r.Niveis = []NivelPremiado{}
	}
	return r.RespostaBauDeNivel, "", false
}

// HandleResgatarBauDeNivel paga os níveis ainda não premiados. A conta, o crédito e a marca do
// nível premiado acontecem numa transação da função do banco; dois cliques pagam uma vez.
func (h *RPGHandler) HandleResgatarBauDeNivel(w http.ResponseWriter, r *http.Request) {
	sessao, ok := abrirSessaoRPG(w, r)
	if !ok {
		return
	}
	bruto := sessao.dbClient.Rpc("rpg_resgatar_bau_nivel", "", map[string]interface{}{})
	resposta, erro, falhou := lerRetornoBauDeNivel(bruto)
	if falhou {
		log.Printf("[RPG] Falha ao abrir o baú de nível (user=%s): %s", sessao.userID, bruto)
		responderErroJSON(w, http.StatusServiceUnavailable, "Não foi possível abrir o baú agora.")
		return
	}
	if erro != "" {
		responderErroJSON(w, http.StatusUnprocessableEntity, erro)
		return
	}
	responderJSON(w, http.StatusOK, resposta)
}
