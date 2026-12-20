package handlers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAtividadesPendentes(t *testing.T) {
	tudoFeito := ResumoDoDia{ExpedicoesFeitas: 5, ExpedicoesLimite: 5, MasmorrasFeitas: 1, MasmorrasLimite: 1,
		EventoFeito: true, DuelosFeitos: 3, DuelosLimite: 3, TemCla: true, ClaAtacou: true}
	if got := AtividadesPendentes(tudoFeito); got != 0 {
		t.Fatalf("tudo feito: %d pendentes, esperado 0", got)
	}
	comprou := tudoFeito
	comprou.ExpedicoesLimite = 7
	if got := AtividadesPendentes(comprou); got != 1 {
		t.Fatalf("lutas compradas abrem a expedição: %d, esperado 1", got)
	}
	novo := ResumoDoDia{ExpedicoesLimite: 5, MasmorrasLimite: 1, DuelosLimite: 3}
	if got := AtividadesPendentes(novo); got != 4 {
		t.Fatalf("dia novo sem clã: %d, esperado 4", got)
	}
	novo.TemCla = true
	if got := AtividadesPendentes(novo); got != 5 {
		t.Fatalf("dia novo com clã: %d, esperado 5", got)
	}
}

func TestLerRetornoResumoDoDia(t *testing.T) {
	r, erro, falhou := lerRetornoResumoDoDia(`{"ok":true,"expedicoes_feitas":3,"expedicoes_limite":5,"masmorras_feitas":1,"masmorras_limite":1,"evento_feito":false,"duelos_feitos":3,"tem_cla":false,"cla_atacou":false}`)
	if falhou || erro != "" {
		t.Fatalf("caminho feliz falhou: %q %v", erro, falhou)
	}
	if r.DuelosLimite != duelosPorDia || r.Pendentes != 2 {
		t.Fatalf("limite de duelos ou pendentes errados: %+v", r)
	}
	if _, erro, _ := lerRetornoResumoDoDia(`{"erro":"Desperte o seu personagem primeiro."}`); erro == "" {
		t.Fatal("erro da regra deveria ser lido")
	}
	for _, bruto := range []string{"", "x", `{"ok":false}`} {
		if _, _, falhou := lerRetornoResumoDoDia(bruto); !falhou {
			t.Errorf("%q deveria ser falha", bruto)
		}
	}
}

func TestHandleGetResumoDoDia_SemAutenticacao(t *testing.T) {
	h := &RPGHandler{}
	req := httptest.NewRequest(http.MethodGet, "/api/rpg/hoje", nil).WithContext(context.Background())
	rec := httptest.NewRecorder()
	h.HandleGetResumoDoDia(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, esperado 401", rec.Code)
	}
}
