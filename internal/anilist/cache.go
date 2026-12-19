package anilist

import (
	"encoding/json"
	"sync"
	"time"
)

// validadeDaFicha é quanto uma ficha da AniList fica em memória. Título, capa, gêneros e
// nota mudam raramente; o que muda no dia, o próximo episódio, vence a ficha antes (ver
// guardar).
const validadeDaFicha = time.Hour

// cacheDeFichas guarda fichas de anime vindas da AniList, por MAL id.
//
// Existe porque as telas (Meu Deck, Início, Calendário, detalhe) pediam a mesma ficha à
// AniList a cada abertura, esperando de 0,3 s a 5 s. A curadoria continua sendo aplicada
// depois, a cada resposta, então edição no Painel aparece na hora.
//
// A ficha é guardada em JSON e decodificada a cada leitura: quem lê recebe uma cópia
// completa, e a curadoria, que altera a resposta, nunca altera o que está guardado.
type cacheDeFichas struct {
	mu    sync.RWMutex
	itens map[int]fichaGuardada
	teto  int
	agora func() time.Time
}

type fichaGuardada struct {
	json  []byte // nil: a AniList respondeu que o id não existe
	vence time.Time
}

func novoCacheDeFichas(teto int) *cacheDeFichas {
	return &cacheDeFichas{itens: make(map[int]fichaGuardada), teto: teto, agora: time.Now}
}

// Caches separados porque a consulta do detalhe traz mais campos (elenco, relações,
// episódios) que a do lote: a ficha de um não serve para o outro.
var (
	fichasDoLote    = novoCacheDeFichas(5000)
	fichasDoDetalhe = novoCacheDeFichas(2000)
)

// obter devolve a ficha guardada. emCache diz se há resposta válida guardada; existe diz
// se essa resposta foi um anime (false quando a AniList não conhece o id).
func (c *cacheDeFichas) obter(malID int) (anime Anime, existe bool, emCache bool) {
	c.mu.RLock()
	f, ok := c.itens[malID]
	c.mu.RUnlock()

	agora := c.agora()
	if !ok || !agora.Before(f.vence) {
		return Anime{}, false, false
	}
	if f.json == nil {
		return Anime{}, false, true
	}
	if err := json.Unmarshal(f.json, &anime); err != nil {
		return Anime{}, false, false
	}
	// A contagem regressiva é relativa ao momento da resposta; guardada, ficaria parada
	// no instante da consulta. O airingAt é absoluto, então dá para refazer a conta.
	if anime.NextAiringEpisode != nil && anime.NextAiringEpisode.AiringAt > 0 {
		anime.NextAiringEpisode.TimeUntilAiring = anime.NextAiringEpisode.AiringAt - int(agora.Unix())
	}
	return anime, true, true
}

// guardar grava a ficha por validadeDaFicha, ou até o próximo episódio ir ao ar, o que vier
// antes: depois dele, a ficha guardada apontaria um episódio que já passou.
func (c *cacheDeFichas) guardar(anime Anime) {
	dados, err := json.Marshal(anime)
	if err != nil || anime.MalID <= 0 {
		return
	}
	agora := c.agora()
	vence := agora.Add(validadeDaFicha)
	if ep := anime.NextAiringEpisode; ep != nil && ep.AiringAt > 0 {
		if estreia := time.Unix(int64(ep.AiringAt), 0); estreia.Before(vence) {
			vence = estreia
		}
	}
	if !agora.Before(vence) {
		return
	}
	c.gravar(anime.MalID, fichaGuardada{json: dados, vence: vence})
}

// guardarAusente lembra que a AniList não conhece o id, para não repetir a consulta (e a
// consulta de reserva por apelidos) a cada abertura do deck que o contém.
func (c *cacheDeFichas) guardarAusente(malID int) {
	if malID <= 0 {
		return
	}
	c.gravar(malID, fichaGuardada{vence: c.agora().Add(validadeDaFicha)})
}

func (c *cacheDeFichas) gravar(malID int, f fichaGuardada) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.itens) >= c.teto {
		// Primeiro saem as vencidas; se ainda estiver cheio, começa de novo. O teto só
		// protege a memória: o catálogo real dos decks fica bem abaixo dele.
		agora := c.agora()
		for id, item := range c.itens {
			if !agora.Before(item.vence) {
				delete(c.itens, id)
			}
		}
		if len(c.itens) >= c.teto {
			c.itens = make(map[int]fichaGuardada)
		}
	}
	c.itens[malID] = f
}

// estatisticasEmCache guarda a distribuição de notas e de status da comunidade da AniList,
// que a tela de detalhe pede a cada abertura. Ela muda devagar (milhares de votos), então
// 1 hora velha não muda o gráfico e poupa uma chamada do limite da AniList por visita.
type cacheDeEstatisticas struct {
	mu    sync.Mutex
	itens map[int]estatisticasGuardadas
	teto  int
	agora func() time.Time
}

type estatisticasGuardadas struct {
	dados AnimeStatistics
	vence time.Time
}

var estatisticasEmCache = &cacheDeEstatisticas{itens: make(map[int]estatisticasGuardadas), teto: 2000, agora: time.Now}

func (c *cacheDeEstatisticas) obter(malID int) (AnimeStatistics, bool) {
	c.mu.Lock()
	e, ok := c.itens[malID]
	c.mu.Unlock()
	if !ok || !c.agora().Before(e.vence) {
		return AnimeStatistics{}, false
	}
	// Cópia das fatias: quem recebe pode alterar sem mexer no que está guardado.
	return AnimeStatistics{
		Scores:   append([]ScoreDistribution(nil), e.dados.Scores...),
		Statuses: append([]StatusDistribution(nil), e.dados.Statuses...),
	}, true
}

func (c *cacheDeEstatisticas) guardar(malID int, dados AnimeStatistics) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.itens) >= c.teto {
		c.itens = make(map[int]estatisticasGuardadas)
	}
	c.itens[malID] = estatisticasGuardadas{
		dados: AnimeStatistics{
			Scores:   append([]ScoreDistribution(nil), dados.Scores...),
			Statuses: append([]StatusDistribution(nil), dados.Statuses...),
		},
		vence: c.agora().Add(validadeDaFicha),
	}
}
