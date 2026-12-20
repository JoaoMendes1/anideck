package handlers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestPremioDoNivel(t *testing.T) {
	casos := []struct{ nivel, ouro, bilhetes int }{
		{0, 0, 0}, {2, 60, 2}, {5, 150, 7}, {22, 660, 2}, {25, 750, 7},
	}
	for _, c := range casos {
		ouro, bilhetes := PremioDoNivel(c.nivel)
		if ouro != c.ouro || bilhetes != c.bilhetes {
			t.Errorf("PremioDoNivel(%d) = %d, %d; esperado %d, %d", c.nivel, ouro, bilhetes, c.ouro, c.bilhetes)
		}
	}
}

func TestBausDeNivelPendentes(t *testing.T) {
	casos := []struct{ atual, premiado, esperado int }{
		{21, 21, 0}, {22, 21, 1}, {25, 21, 4}, {20, 21, 0}, {30, 0, 0},
	}
	for _, c := range casos {
		if got := BausDeNivelPendentes(c.atual, c.premiado); got != c.esperado {
			t.Errorf("BausDeNivelPendentes(%d, %d) = %d, esperado %d", c.atual, c.premiado, got, c.esperado)
		}
	}
}

func TestNivelPremiadoDaLeitura(t *testing.T) {
	casos := []struct {
		dados    string
		esperado int
	}{
		{`[{"ouro":10,"nivel_premiado":21}]`, 21}, {`[]`, 0}, {`{`, 0},
	}
	for _, c := range casos {
		if got := nivelPremiadoDaLeitura([]byte(c.dados)); got != c.esperado {
			t.Errorf("nivelPremiadoDaLeitura(%s) = %d, esperado %d", c.dados, got, c.esperado)
		}
	}
}

func TestLerRetornoBauDeNivel(t *testing.T) {
	r, erro, falhou := lerRetornoBauDeNivel(`{"ok":true,"nivel":22,"niveis":[{"nivel":22,"ouro":660,"bilhetes":2,"monstros":["Golem"],"itens":1}],"ouro_ganho":660,"bilhetes_ganhos":2,"ouro":900,"bilhetes":5}`)
	if falhou || erro != "" || len(r.Niveis) != 1 || r.Niveis[0].Monstros[0] != "Golem" || r.OuroGanho != 660 {
		t.Fatalf("leitura do caminho feliz errada: %+v %q %v", r, erro, falhou)
	}
	r, _, falhou = lerRetornoBauDeNivel(`{"ok":true,"nivel":21,"niveis":null}`)
	if falhou || r.Niveis == nil {
		t.Fatalf("sem nível novo deve devolver lista vazia, veio %+v", r)
	}
	if _, erro, _ := lerRetornoBauDeNivel(`{"erro":"Desperte o seu personagem primeiro."}`); erro == "" {
		t.Fatal("erro da regra deveria ser lido")
	}
	for _, bruto := range []string{"", "nada", `{"ok":false}`} {
		if _, _, falhou := lerRetornoBauDeNivel(bruto); !falhou {
			t.Errorf("%q deveria ser falha", bruto)
		}
	}
}

func TestHandleResgatarBauDeNivel_SemAutenticacao(t *testing.T) {
	h := &RPGHandler{}
	req := httptest.NewRequest(http.MethodPost, "/api/rpg/bau-nivel", nil).WithContext(context.Background())
	rec := httptest.NewRecorder()
	h.HandleResgatarBauDeNivel(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, esperado 401", rec.Code)
	}
}

// A regra vive no banco; o teste confere que a migration usa a mesma conta do Go e não paga
// de novo um nível já premiado.
func TestBauDeNivelNaMigration(t *testing.T) {
	bruto, err := os.ReadFile("../../sql/148_rpg_bau_de_nivel.sql")
	if err != nil {
		t.Fatalf("falha ao ler sql/148: %v", err)
	}
	sql := string(bruto)
	for _, trecho := range []string{
		"'ouro', 30 * p_nivel",
		"'bilhetes', 2 + CASE WHEN p_nivel % 5 = 0 THEN 5 ELSE 0 END",
		"IF v_nivel <= v_recursos.nivel_premiado THEN",
		"FOR UPDATE",
		"v_desde := GREATEST(v_recursos.nivel_premiado, v_nivel - 5)",
	} {
		if !strings.Contains(sql, trecho) {
			t.Errorf("sql/148 sem o trecho %q", trecho)
		}
	}
}
