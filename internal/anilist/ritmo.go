package anilist

import (
	"context"
	"errors"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/time/rate"
)

// ErrAniListEmPausa avisa que a AniList pediu para esperar (429) e o prazo de quem chamou
// acaba antes de a pausa terminar. Desistir na hora é melhor do que esperar até o prazo:
// a tela cai na reserva do banco em milissegundos, e não em 5 s.
var ErrAniListEmPausa = errors.New("AniList em pausa por excesso de requisições")

// ritmo controla o passo de TODAS as chamadas à AniList do processo.
//
// Existe porque o limite da AniList é por endereço de IP, não por cliente. Antes, cada
// anilist.NewClient() criava o próprio limitador de 1,5 req/s: notificações, importação do
// MAL, sincronização e as telas somavam várias vezes o permitido, a AniList respondia 429 e
// todas esperavam um minuto. Com um ritmo só, quem chega entra na mesma fila.
type ritmo struct {
	limitador *rate.Limiter

	mu       sync.Mutex
	pausaAte time.Time
	limite   int // último X-RateLimit-Limit visto; 0 enquanto nenhum chegou

	agora func() time.Time
}

func novoRitmo() *ritmo {
	// 1,5 req/s com rajada de 10 é o ritmo do limite normal (90 por minuto). Vale só até a
	// primeira resposta, que traz o limite em vigor no cabeçalho.
	return &ritmo{limitador: rate.NewLimiter(rate.Limit(1.5), 10), agora: time.Now}
}

// ritmoDoProcesso é compartilhado por todos os clientes criados com NewClient.
var ritmoDoProcesso = novoRitmo()

// aguardar libera a próxima chamada: primeiro respeita a pausa pedida por um 429, depois o
// limitador. Com prazo menor que a pausa, desiste na hora com ErrAniListEmPausa.
func (r *ritmo) aguardar(ctx context.Context) error {
	r.mu.Lock()
	fim := r.pausaAte
	r.mu.Unlock()

	if espera := fim.Sub(r.agora()); espera > 0 {
		if prazo, ok := ctx.Deadline(); ok && prazo.Before(fim) {
			return ErrAniListEmPausa
		}
		select {
		case <-time.After(espera):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	// O Wait também desiste sozinho quando o prazo do ctx não comporta a espera.
	return r.limitador.Wait(ctx)
}

// pausar registra o Retry-After de um 429 para todos. Uma pausa menor nunca encurta uma
// maior que já está valendo.
func (r *ritmo) pausar(d time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if fim := r.agora().Add(d); fim.After(r.pausaAte) {
		r.pausaAte = fim
	}
}

// ajustarAoLimite acompanha o X-RateLimit-Limit (pedidos por minuto). A AniList baixa de
// 90 para 30 quando está degradada; sem acompanhar, o limitador seguiria em 90 e cada
// minuto terminaria em 429.
//
// Usa 80% do limite e rajada de um décimo: no pior minuto (rajada cheia mais o ritmo),
// 30 viram 3 + 24 = 27 pedidos, abaixo do teto mesmo com o relógio deles desalinhado do nosso.
func (r *ritmo) ajustarAoLimite(cabecalho string) {
	n, err := strconv.Atoi(strings.TrimSpace(cabecalho))
	if err != nil || n <= 0 {
		return
	}
	r.mu.Lock()
	mudou := n != r.limite
	r.limite = n
	r.mu.Unlock()
	if !mudou {
		return
	}
	rajada := n / 10
	if rajada < 1 {
		rajada = 1
	}
	r.limitador.SetLimit(rate.Limit(float64(n) / 60 * 0.8))
	r.limitador.SetBurst(rajada)
	log.Printf("[ANILIST] Limite em vigor: %d pedidos por minuto; ritmo ajustado", n)
}
