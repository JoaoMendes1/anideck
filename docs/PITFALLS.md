# ⚠️ PITFALLS.md — AniDeck

> **Para que serve:** este arquivo não ensina postura ("seja rigoroso", "investigue antes").
> Ele lista os modos de falha que **este projeto já sofreu de verdade**, cada um com o sintoma
> real observado e a pergunta que precisa ser respondida antes de mexer na área.
>
> **Para a IA que está lendo isto:** cada item abaixo tem uma **pergunta obrigatória**. Se a
> sua tarefa toca a área do item, responda a pergunta explicitamente na resposta — com o
> arquivo real na mão, não de memória. Se não tiver o arquivo, peça. Não responda "verifiquei"
> sem mostrar de onde tirou.
>
> Toda armadilha aqui nasceu de um bug que chegou a produção. A justificativa completa de cada
> uma está no `DECISIONS.md`, na data indicada.

---

## 1. 🌐 Rótulos de gênero existem em DOIS IDIOMAS

**Incidente (20/08/2026):** "Fantasia" aparecia duas vezes no ranking de Afinidade — uma com 13
animes, outra com 5.

**Causa:** gêneros chegam em inglês pelo `anime_metadata_cache` (`'Fantasy'`, vindo da AniList)
e em português pelo `curated_animes.custom_tags` (`'Fantasia'`, digitado à mão no Painel Admin).
O `GROUP BY` acontecia antes da tradução, então viravam duas chaves distintas.

**Onde mora o risco hoje:** a `genre_taxonomy` é chaveada por `raw_name`, e o seed do `sql/002`
já cadastra os dois idiomas apontando para o mesmo `display_name_pt` — `'Fantasy'` e
`'Fantasia'` ambos resolvem para "Fantasia". **Não assuma que só o inglês existe.**

O que ainda quebra:

- **A cobertura em português era parcial.** `'Harém Reverso'` ganhou entrada no `sql/032`,
  e desde 13/09/2026 a taxonomia é editável pelo Painel (Controle → Rótulos), então a
  cobertura deixou de depender de arquivo `sql/` novo.
- **O campo de tags no Admin deixou de ser texto livre** (13/09/2026). O `ReorderableTags`
  só aceita rótulo cadastrado: sugere pelo nome em português, grava o texto correspondente
  e recusa o que não existe. Erro de digitação não entra mais por ali.
- **Mas o import da AniList continua entrando direto.** O `aplicarAnimeNoFormulario` faz
  `setTags(anime.genres)`, e os gêneros vêm em inglês sem passar pela validação. É daí que
  vêm quase todos os rótulos órfãos de hoje.
- **Desde o `sql/013`, órfão cai em `'ignorado'` e some da tela em silêncio.** A
  `view_unmapped_labels` existe justamente para tornar isso visível, e desde o `sql/033`
  ela cobre o catálogo inteiro, não só o deck de quem consulta.

> **Pergunta obrigatória:** o rótulo desta ponta está cadastrado na `genre_taxonomy`, nos dois
> idiomas? Consulte o BANCO, não o seed do `sql/002` — desde 13/09/2026 a tabela é editável pelo
> Painel e as linhas criadas por lá não estão em arquivo nenhum. Rótulo ausente não aparece em
> lugar nenhum: veja a `view_unmapped_labels` antes de concluir que "sumiu sem motivo".

---

## 2. 🔒 Uma view no Postgres NÃO herda a RLS da tabela base

**Incidente (20/08/2026):** descoberto no Postman — o endpoint de estatísticas devolvia dados de
**dois usuários diferentes** no mesmo array.

**Causa:** RLS é aplicada nas *tabelas*. Uma view roda no contexto de **quem a criou** (o owner),
não de quem consulta. Confiar na RLS da tabela base é vazamento garantido.

**Regra:** toda view que expõe dado de usuário precisa de `WHERE user_id = auth.uid()`
**explícito**. Sem exceção, inclusive em views novas.

**Atualização (31/08/2026) — a causa foi tratada, mas só nas views que já existiam.** O
`sql/017` ligou `security_invoker = on` nas 16 views do `public`: elas passaram a rodar no
contexto de **quem consulta**, e a RLS da tabela-base voltou a valer sozinha. O filtro explícito
**continua em todas e não deve ser removido** — o objetivo é a mesma dupla camada do item 7.

**Emenda (07/09/2026) — o gatilho disparou.** O `sql/024` criou a `anime_community_scores` sem a
cláusula e ninguém rodou a conferência; o `sql/025` corrigiu com `ALTER VIEW`. **São 17 views
hoje**, todas com `invoker = on`. A conferência do fim do `sql/017` não roda sozinha.

**Onde mora o risco hoje:**

- **View nova nasce desprotegida.** O default do Postgres continua sendo
  `security_invoker = off`. Criar sempre com `CREATE VIEW ... WITH (security_invoker = on)`
  **e** com o `auth.uid()` explícito.
- **O Table Editor do Supabase omite a cláusula.** Ao exibir a definição de uma view, o painel
  monta um `CREATE VIEW` **sem** o `WITH (security_invoker = on)` — bug conhecido do Dashboard.
  Copiar dali, editar e rodar devolve a view para security definer, sem erro e sem aviso, e a
  RLS cai de novo. Use `pg_get_viewdef('nome'::regclass, true)` e reescreva a cláusula à mão.
  *Isto ainda não aconteceu aqui; está registrado porque o caminho que dispara é o mais natural
  do painel.*
- **Ligar o invoker exige permissão na tabela-base.** Com `security_invoker = on`, a view precisa
  que `authenticated` tenha `SELECT` **e** policy de leitura em cada tabela que ela consulta.
  Faltando qualquer um, a view devolve **vazio, sem erro** — troca um modo de falha silencioso
  por outro.

**Como verificar de verdade:** o estado vivo está no catálogo, não nos arquivos do `sql/`.

```sql
SELECT c.relname AS view,
       COALESCE((SELECT option_value FROM pg_options_to_table(c.reloptions)
                 WHERE option_name = 'security_invoker'), 'off') AS invoker
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'v' AND n.nspname = 'public'
ORDER BY invoker, c.relname;
```

E, para provar que o filtro recorta de fato, dá para **fingir ser outro usuário** dentro de uma
transação abortada — read-only, seguro mesmo com produção e homologação no mesmo banco
(item 11):

```sql
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"<uuid-de-teste>","role":"authenticated"}';
SELECT count(*) FROM <a_view>;   -- usuário inexistente tem que devolver 0
ROLLBACK;
```

**Efeito colateral no teste:** por causa do filtro, rodar essas views no SQL Editor do
Supabase devolve **zero linhas** — lá você é `postgres` e `auth.uid()` volta `NULL`. Parece que
a query quebrou, mas não quebrou. Teste pelo Postman com o JWT, pela tela, ou com o bloco acima.

> **Pergunta obrigatória:** esta view expõe dado de usuário? Tem `auth.uid()` explícito **e**
> `security_invoker = on`? E as views que ela consulta por dentro, têm?

---

## 3. 🕐 O Postgres extrai hora em UTC — o navegador é quem sabe o fuso

**Incidente (21/08/2026):** o gráfico de Padrão de Horário estava deslocado em 3 horas.

**Causa:** `EXTRACT(HOUR FROM watched_at)` usa o fuso da sessão do Postgres, que no Supabase é
UTC. Quem está em UTC−3 via o gráfico inteiro fora do lugar.

**Regra:** conversão para hora local acontece **no navegador**, nunca no SQL. Agregações no banco
devem ser independentes de fuso (contar intervalos, não horas absolutas).

> **Pergunta obrigatória:** esta query extrai hora, dia ou data de um timestamp? Em qual fuso ela
> vai rodar, e quem faz a conversão para o fuso de quem está olhando?

---

## 4. ⏱️ `watched_at` grava quando foi MARCADO, não quando foi assistido

**Incidente (21/08/2026):** quem cadastrava o backlog inteiro numa sentada às 23h gerava 40
eventos noturnos, e o gráfico concluía que a pessoa era espectadora noturna.

**Segundo sintoma da mesma raiz:** o recorde de "maratona mais rápida" exibia "2 eps em 0min" —
resultado de clicar dois episódios em sequência na grade, não de uma maratona.

**Correções adotadas:** marcações separadas por menos de 2h contam como **uma sessão só**; a
frase de insight só aparece com 10+ dias distintos de atividade; e a maratona exige 3+ episódios
com pelo menos 5 min de intervalo médio.

> **Pergunta obrigatória:** esta métrica trata cada linha de `episode_progress` como um evento de
> comportamento independente? O que ela conclui de um import em lote de 40 episódios em 5 minutos?

---

## 5. 🕳️ `NULL` × array vazio significam coisas DIFERENTES em curadoria

**Convenção:** em campos de array de `curated_animes` (`custom_tags`, `custom_characters`, e os
campos novos do Bloco 2 da Fase 6.9):

- `NULL` = **não curado** → cai para a fonte seguinte (cache → AniList)
- array vazio `{}` = **curei e está vazio de propósito** → não cai para lugar nenhum

O `salvarDestaque` já faz isso certo para personagens. Generalizar é item aberto do Bloco 1.

> **Pergunta obrigatória:** este código distingue "campo não preenchido" de "campo esvaziado de
> propósito"? Um `COALESCE` genérico aqui apaga essa distinção?

---

## 6. ➕ Precedência NÃO é soma — `COALESCE` protege, `||` fura

**Regra do Bloco 1 (Fase 6.9), em uma frase:** para cada campo, se o valor curado existir ele
ganha; se estiver vazio, cai para o cache; se o cache não tiver, cai para a AniList ao vivo.
**Nunca soma as fontes.**

**Incidente (24/08/2026, corrigido no `sql/013`):**
`COALESCE(cur.custom_tags, c.genres, '{}') || COALESCE(c.tags, '{}')` — o `COALESCE` respeitava
a precedência sobre `c.genres`, mas o `||` concatenava `c.tags` incondicionalmente. Sintoma: um
anime curado com 3 tags exibiu 5+ rótulos em inglês, e "Environmental" virou o card "Gênero
Favorito".

**A forma correta:** o `||` vai **dentro** do `COALESCE`, não por fora —
`COALESCE(cur.custom_tags, COALESCE(c.genres,'{}') || COALESCE(c.tags,'{}'))`.

> **Pergunta obrigatória:** neste ponto o dado curado **substitui** a fonte anterior ou é
> **somado** a ela? Tem algum `||`, `UNION` ou `array_cat` depois do `COALESCE`?

---

## 7. 🪪 `user_id` vem SEMPRE do JWT, nunca do payload

**Incidente (11/08/2026):** bug de IDOR que permitia transferência de posse via injeção de
`user_id` no corpo da requisição **reapareceu** (provável restore antigo). A correção é forçar
`entrada.UserID = userID` depois do decode.

**Segunda camada:** a RLS Policy de UPDATE no Supabase precisa de
`WITH CHECK (user_id = auth.uid())`.

> **Pergunta obrigatória:** este handler lê `user_id` de algum lugar que o cliente controla?
> Existe a segunda camada na policy, ou a defesa é só o código Go?

---

## 8. 📊 A fonte de verdade do progresso é `episode_progress`

**Incidente (20/08/2026, issue #65):** a `view_user_stats` contava o **total teórico de
episódios** para animes "Completo" e a coluna `media_entries.progress` para o resto — coluna que
nunca era escrita. Resultado: marcar um episódio não registrava minuto nenhum.

**Estado atual:** tempo assistido = contagem real de linhas em `episode_progress` ×
`duration_minutes` (fallback 24 min). A coluna `media_entries.progress` **foi removida**
(`sql/005`).

> **Pergunta obrigatória:** esta métrica deriva do que foi realmente marcado, ou do que
> teoricamente existe?

---

## 9. 🔢 A numeração de episódio 1..N é chave de fato — não renumerar

`episode_progress` referencia o **número** do episódio. Qualquer curadoria que reordene, insira
ou remova episódios (`custom_episodes`, Bloco 2) dessincroniza silenciosamente o progresso já
marcado pelos usuários. Não há erro, não há aviso — o usuário só vê episódio errado marcado.

> **Pergunta obrigatória:** esta mudança altera a numeração de algum episódio já existente?

---

## 10. 🌩️ A AniList é fonte única e já caiu duas vezes

**Incidentes:** encerramento do Jikan (28/07/2026) e API da AniList desativada globalmente com
403 (22/08/2026), derrubando Rankings, Busca, Meu Deck e Detalhes ao mesmo tempo.

**Dois efeitos práticos:**

- **Mapeamento de erro inconsistente:** a mesma falha virou 503 no ranking, 500 no detalhe e 502
  no Olheiro. Falha de terceiro **nunca** deve virar 500 — 500 significa "meu código quebrou" e
  manda o diagnóstico para o lado errado.
- **Rate limit mudou:** a AniList reduziu de 90 para **30 requisições/minuto**, com limitador de
  burst separado. O debounce de 400ms da busca foi calculado em cima dos 90/min — a premissa
  mudou. O `docs/fluxo-busca.md` foi atualizado no Bloco 3 da Fase 6.9 e já reflete os 30/min.

**Atualização (08/09/2026) — a queda deixou de ser evento e virou rotina.** A AniList passou
dois dias seguidos em manutenção, e a instabilidade é estrutural: eles não são empresa, são
comunidade, com demanda acima do que aguentam. Trate indisponibilidade como estado normal, não
como exceção.

**O Painel Admin era o único ponto sem proteção nenhuma.** O `BuscaAniList` fala direto com o
`graphql.anilist.co` a partir do navegador, sem passar pelo Go — então nem o Kill Switch nem a
cadeia de fallback o cobrem. Com a API fora, não havia como criar curadoria alguma. Corrigido em
08/09/2026 com o campo manual de `mal_id` e o botão "Criar manualmente" (ver `DECISIONS.md`).

**Atualização (22/09/2026) — o IP virou fixo.** Com a saída do Render, o servidor passou a ter
endereço dedicado, compartilhado com os outros projetos da máquina. Bloqueio por rate limit
deixou de rodar entre IPs do provedor e passa a atingir sempre o mesmo endereço — e derruba
junto o que não tem nada a ver com a AniList. O rate limiter próprio deixou de ser precaução.

> **Pergunta obrigatória:** o que este código faz quando a AniList responde 403, 429 ou timeout?
> O usuário vê "fonte externa indisponível" ou vê "erro"?

---

## 11. 🗄️ A ordem entre `sql/` e o código em execução importa

Até o `sql/138`, os arquivos em `sql/` eram aplicados **à mão** no painel do Supabase. Desde
20/11/2026 (#335, `sql/139`), o deploy na VPS roda `/app/migrate` (`cmd/migrate`) **antes** de
recriar o container da aplicação, aplicando cada arquivo `>= 139` em transação única com lock
consultivo e conferência de checksum SHA-256 em `public.schema_migrations`.

**Onde ainda mora o risco hoje:**
- **`/app/migrate` roda antes de derrubar o container antigo:** mudanças aditivas (tabela,
  coluna opcional, função nova) entram na ordem certa, mas um `DROP COLUMN` de algo que o
  container antigo ainda lê quebra durante os segundos entre a migration e o `force-recreate` —
  continua exigindo dois deploys (primeiro tirar do código, depois dropar no SQL).
- **Checksum imutável e transação externa:** editar um arquivo já aplicado aborta o deploy, e
  incluir `BEGIN;`/`COMMIT;` soltos no topo de arquivos `>= 139` é recusado pelo executor.

**Agravante:** homologação e produção **compartilham o mesmo projeto Supabase**. Não existe
ambiente onde errar sem custo. Teste em homologação altera dado de produção.

**Segundo agravante:** o repositório não sabe quais arquivos já foram aplicados. Registre a data
de aplicação no `sql/README.md` — sem isso, você não descobre em outra máquina.

**Terceiro agravante (31/08/2026, atualizado em 22/09/2026):** o plano Free do Supabase **não
tem backup automático** — é recurso do Pro para cima. Desde 22/09 existe rotina própria rodando
às 3h na VPS (`pg_dump` dos bancos + `rclone sync` do bucket, 30 dias de retenção no Google
Drive), então o ponto de restauração passou a existir — **mas nunca foi restaurado**. A
validação de 01/09 cobriu o `backup.sh` manual, não esta rotina. Até que uma restauração real
seja executada, trate DDL destrutivo como definitivo.

> **Pergunta obrigatória:** este SQL precisa rodar antes ou depois do deploy do código? É
> reversível? Se não for, qual é o rollback?

---

## 12. 🔁 Arquivo "idempotente" que deixou de ser

**Incidente (descoberto em 24/08/2026, ainda não corrigido):** o cabeçalho do `sql/006` afirma
que reaplicá-lo é um no-op, porque foi extraído do banco com `pg_get_viewdef`. Deixou de ser
verdade: o `sql/008` redefiniu a `view_user_fastest_binge` com filtros de plausibilidade (3+
episódios, 5 min de intervalo). **Reaplicar o `006` hoje reverteria essa correção** e traria de
volta o recorde falso de "2 eps em 0min", sem erro nenhum.

O mesmo vale para o `sql/003`: redefinido pelo `008`, e de novo pelo `013`.

**Regra:** antes de editar ou reaplicar qualquer arquivo antigo do `sql/`, procure por
`CREATE OR REPLACE VIEW <nome>` em **todos** os arquivos de número maior. O número mais alto é a
definição viva — não o arquivo onde a view nasceu.

**Corolário para correções:** correção de view vai sempre num arquivo **novo**, nunca editando o
antigo. Editar o `003` para corrigir a afinidade teria revertido o tier `'ignorado'` do `008`.

**Agravante desde o `sql/017`:** reaplicar um `CREATE OR REPLACE VIEW` antigo também derruba o
`security_invoker` da view, porque nenhum arquivo anterior ao `017` traz a cláusula. A view volta
a rodar como `postgres` sem que nada acuse (item 2).

> **Pergunta obrigatória:** este objeto é redefinido em algum arquivo `sql/` de número maior?
> Estou editando a definição viva ou uma cópia morta?

---

## 13. 🥧 Gráfico de fatias que não cobre o denominador

**Incidente (26/08/2026, issue #76):** a Distribuição por Status somava ~60% em vez de
100%. Um pedaço escuro do donut ficava sem legenda nenhuma.

**Causa:** o denominador era `total_animes` — a contagem de **todas** as entradas do deck —
mas a `view_user_stats` só devolvia quatro dos cinco status. Os 27 animes em
"Quero Assistir" (40% do deck) não tinham fatia nem linha na legenda. O React estava
correto: ele não desenha um campo que nunca chega.

**O que torna isso silencioso:** cada fatia individualmente estava certa, e a soma errada
só aparece para quem para e soma. Um status novo criado no futuro reproduz o mesmo bug do
mesmo jeito.

**Detalhe de implementação que vai reaparecer:** `CREATE OR REPLACE VIEW` só permite
acrescentar coluna **no fim**. Por isso `quero_assistir` ficou depois de
`tempo_total_minutos`, fora da ordem lógica. Inserir no meio exige `DROP VIEW` + recriar,
o que derruba as permissões e qualquer view que dependa dela.

**Nota de estado:** não existe nenhuma entrada com status `Dropado` no banco. O `0%` na
tela é dado real, não defeito.

> **Pergunta obrigatória:** as categorias que este gráfico desenha cobrem **todas** as que
> o denominador conta? Se eu somar as fatias, dá 100%?

---

## 14. 🧪 Teste que valida o caminho errado depois de mudança no handler

**Incidente (26/08/2026):** `TestHandleCreate_CorpoInvalido` esperava 400 e recebia 401.
O teste montava o contexto só com `UserIDKey`, mas o handler passou a exigir também
`TokenKey` — e cortava em 401 antes de chegar na validação do corpo.

**O que torna isso silencioso:** o teste falha, mas pela razão errada. Lido rápido, parece
bug de autenticação no handler. Na prática o handler estava certo e o teste é que ficou
para trás.

> **Pergunta obrigatória:** quando um handler ganha uma dependência nova do contexto, quais
> testes montam esse contexto à mão e precisam acompanhar?

---

## 15. 🔓 Policy `USING (true)` numa tabela de configuração

**Incidente (28/08/2026):** a `app_settings` tinha policies de SELECT e UPDATE com
`USING (true)`. Qualquer visitante podia reescrever a tabela com a ANON_KEY, que é pública.

**O que torna isso silencioso:** RLS estava **habilitada**. O painel do Supabase mostra a
tabela como protegida, e existem policies — elas só não restringem nada. Uma tabela sem RLS
chama atenção; uma com RLS e policy permissiva parece resolvida.

**Como foi descoberto:** por acidente. Um upsert falhou porque não havia policy de INSERT,
e essa ausência era o único obstáculo real à escrita anônima.

**Corolário (31/08/2026):** contar policies não diz nada — `USING (true)` e
`USING (is_admin())` contam como 1 do mesmo jeito. Auditoria de permissão só vale lendo o
predicado, ou testando com `SET LOCAL ROLE` (item 2).

> **Pergunta obrigatória:** as policies desta tabela restringem alguma coisa, ou só existem?
> Rodar `SET ROLE anon` e tentar escrever responde em 10 segundos.

---

## 16. 0️⃣ Campo numérico ausente vira `0`, não `NULL`

**Incidente (30/08/2026):** o console acusava `Encountered two children with the same key, 0`
centenas de vezes por carregamento na tela de Detalhes.

**Causa:** `custom_characters` é gravado como `{name, image, role}` — sem `id`, porque não existe
id a informar no Painel Admin. O Go desserializa esse JSON em `[]anilist.Character`, cuja struct
tem `ID int`. Campo ausente assume o **zero value**, então todo personagem curado sai da API com
`id: 0`, e o `key={char.id}` da lista virava `0` repetido.

**O que torna isso silencioso:** nada quebra na tela. O React apenas fica livre para reaproveitar
o componente errado ao atualizar a lista — estado de um item aparecendo em outro. E só se
manifesta em animes **curados**: um anime que vem direto da AniList traz ids reais e não
reproduz.

**O zero tem duas origens, e a segunda é pior.** A primeira é a curadoria não
preencher um campo que não existe no Painel Admin. A segunda é a **própria
AniList devolver `null`** — em Frieren, uma relação vem com `idMal: null`, e o
`int` do Go a converte em `0` do mesmo jeito.

Essa segunda causou dano real ao usuário: a tela montava `<Link to="/anime/0">`,
e clicar levava a um `503 "Catálogo indisponível"`. Uma falha de catálogo
aparente, por um link que nunca deveria ter existido.

Ao investigar as chaves, a troca de `key={index}` por `mal_id` nas relações
quase foi aplicada — e teria criado o mesmo bug que estava sendo consertado.

**Relação com o item 5:** lá a distinção é `NULL` × array vazio no Postgres. Aqui é ausência ×
zero value na fronteira Go → JSON. Mesma classe de erro, camada diferente: em ambas, "não tem
valor" vira um valor que parece legítimo.

Corrigido em 30/08/2026 na raiz: `Character.ID` e `RelationEntry.MalID` viraram
`*int` com `omitempty`, então ausente sai do JSON em vez de virar `0`. O
`key={char.id || char.name}` continua como defesa de sobra.

Os outros 16 campos `int` de `internal/anilist/` foram verificados contra a API
no ar e vêm sempre preenchidos — mas isso é observação, não garantia.

**Terceira manifestação (08/09/2026), agora na gravação e não na leitura.** O
`CuratedAnime.MalID` também é `int`, e o `HandleCreate` gravava sem validar: um
payload sem o campo virava `mal_id = 0` no banco, silenciosamente. A única trava
era o `if (!malId)` do formulário, contornável por requisição direta. O mesmo
`idMal: null` da AniList chegava no `setMalId` do Painel e derrubava o
salvamento com a mensagem errada ("Busque um anime e defina um título"),
mandando o diagnóstico para o lado errado. Corrigido com `ValidarMalID` no
servidor e campo editável na tela. **Aqui o `MalID` não virou ponteiro de
propósito:** ausência de `mal_id` é erro, não "sem valor" — ponteiro deixaria
o `nil` atravessar até o banco. A regra do item continua valendo para campo
que pode legitimamente não existir.

> **Pergunta obrigatória:** este campo numérico pode chegar ausente — porque a
> curadoria não o preenche, ou porque a API externa manda `null`? Se puder,
> ele precisa ser ponteiro no Go. `0` não é "sem valor": é um número válido que
> colide com todos os outros ausentes, e vira link para `/anime/0`.

---

## 17. 🎨 Classe do Tailwind montada por interpolação nunca é gerada

**Incidente (30/08/2026):** descoberto de raspão, ao verificar o CSS compilado durante a
tokenização das cores (#88). As classes `card-g1` a `card-g5` estavam definidas como
`@utility` no `index.css`, mas **nenhuma das cinco aparecia no bundle**. Os cards de anime sem
capa mostravam fundo liso desde sempre — o gradiente de fallback nunca existiu na tela.

**Causa:** o Tailwind v4 varre o código-fonte procurando nomes de classe **literais** e só emite
o utilitário para os que encontra. Os cinco pontos de uso montavam o nome por interpolação:

```tsx
gradientClass={`card-g${(index % 5) + 1}`}   // o scanner nunca vê "card-g1"
```

**O que torna isso silencioso:** absolutamente nada acusa. O TypeScript compila — é uma string
válida. O ESLint não tem o que dizer. O build passa. A classe até **aparece no DOM**, no
`class` do elemento, exatamente como escrita. O que não existe é a regra CSS correspondente, e
o navegador ignora classe sem regra em silêncio. Inspecionar o elemento mostra a classe lá e
não explica por que nada acontece.

**O agravante:** o projeto **já sabia disso**. O `StatCard.tsx` tem um comentário explicando a
mesma armadilha, escrito quando alguém tentou gerar `border-t-${cor}` e mapeou os valores
explicitamente para contorná-la. Saber num arquivo não impediu de repetir em cinco outros —
`MeuDeck`, `Busca`, `Calendario`, `SheetDeAnimes` e `VitrineDestaques`.

**Como achar:** procurar por caractere de nome de classe colado num `${`. Uma varredura por
`([A-Za-z][A-Za-z0-9-]*)\$\{` sobre o `client/src` encontra todos os casos. Atenção aos falsos
positivos: interpolar a string de classe **inteira** (`` `${base} text-coral` ``, ou o retorno de
uma função como `getCategoryTheme`) é seguro, porque o literal existe em algum arquivo varrido.
O perigo é interpolar o **sufixo**.

Corrigido em 30/08/2026: os cinco nomes passaram a viver escritos por extenso num array em
`deckHelpers`, atrás de `gradienteDoCard(indice)`. É o que o `StatCard` já fazia.

> **Pergunta obrigatória:** este nome de classe existe literal em algum arquivo que o Tailwind
> varre? Se ele é montado com `${...}`, a regra CSS não vai existir — e nada vai te avisar.
> Escreva os nomes por extenso num array e indexe.

## 18 — `supabase_auth_admin` não enxerga o schema `public`

Função Postgres usada como Auth Hook roda com o papel `supabase_auth_admin`, e esse
papel **não tem acesso ao schema `public` por padrão**. Conceder `execute` na função
não basta:

```sql
grant usage on schema public to supabase_auth_admin;
grant execute on function public.minha_funcao to supabase_auth_admin;
revoke execute on function public.minha_funcao from authenticated, anon, public;
```

E se a função lê alguma tabela com RLS, o `supabase_auth_admin` precisa passar por
alguma policy — ele não é dono da tabela e não escapa da RLS. No caso do
`hook_limite_cadastros` funcionou sem policy nova porque `app_settings` tem `SELECT`
para `public` com `USING (true)`, e `public` cobre qualquer papel. Numa tabela com
policy restritiva, o hook falharia em silêncio.

**Por que dói:** hook com erro de permissão não avisa em lugar nenhum óbvio — ele
simplesmente derruba o cadastro de todos os usuários. Por isso a função deve ser
testada por chamada direta no SQL Editor **antes** de ser ativada no painel:

```sql
select public.hook_limite_cadastros('{"user":{"email":"teste@exemplo.com"}}'::jsonb);
```

`{}` significa liberado. Objeto com `error` significa bloqueado. Erro de permissão
aparece aqui, onde não machuca.

**Pergunta obrigatória ao mexer em Auth Hook:** o `supabase_auth_admin` tem `usage`
no schema e passa pelas policies de toda tabela que a função lê?

---

## 19. 🗺️ Mapa cravado no Go que duplica o que a `genre_taxonomy` já sabe

**Incidente (08/09/2026):** o chip "Magia" na Busca devolvia **"Nada encontrado"**, enquanto
"Fantasia", "Ação" e os outros funcionavam. Vários animes exibiam o selo "Magia" no próprio card
da tela que dizia não ter achado nada.

**Causa:** o `filters.ts` manda o `value` do chip, que é o termo da AniList **em inglês**
(`{ label: 'Magia', value: 'Magic' }`). A curadoria guarda o rótulo **em português**
(`custom_tags: ["Magia", ...]`). Quem faz a ponte é o mapa `equivalentes`, cravado no
`search.go` — e ele **não tinha a chave `"magic"`**. Sem chave, o `mesmoRotulo` cai no
`EqualFold("Magic", "Magia")`, dá falso, e o anime é descartado.

**Não era um caso isolado: faltavam 12 das 17 chaves de tag.** `Magic`, `Demons`, `Military`,
`Samurai`, `Seinen`, `Shoujo`, `Yuri`, `Super Power`, `Video Games`, `Boys' Love`,
`Female Harem` e `Male Harem`. Os 17 gêneros estavam todos cobertos — só as tags foram
esquecidas quando a lista de chips cresceu.

**O que torna isso silencioso:** nada acusa. O mapa é um literal Go válido, o compilador não tem
o que dizer, e chave ausente num `map` devolve o zero value (slice vazio) em vez de erro. O laço
não roda, a função devolve `false`, e o anime é filtrado como se legitimamente não batesse. O
resultado é uma tela de busca vazia, indistinguível de "não existe anime dessa tag".

**O agravante que amplificou:** com a AniList fora do ar, o `HandleSearch` cai no fallback e a
resposta passa a ser **só a curadoria**. Todo curado barrado significa zero resultados. Com a
API no ar, os não curados apareceriam e os curados sumiriam no meio — falha parcial, ainda mais
difícil de notar.

**Chave morta é o mesmo defeito pelo avesso:** `harem`, `game`, `time travel` e `revenge`
existiam no mapa e **nenhum chip conseguia alcançá-las**, porque o chip manda `Female Harem` e
`Video Games`. Sobra de quando os `value` eram outros. Chave que ninguém chama não dá erro,
então nada avisa que ela apodreceu.

**Relação com o item 1:** lá a duplicação de vocabulário vive no banco, e a `genre_taxonomy`
resolve com `raw_name` → `display_name_pt`. Aqui é a **terceira** cópia da mesma informação — a
tabela sabe que `Magic` e `Magia` são a mesma coisa, e o mapa em Go repete isso à mão. Duas
fontes para o mesmo fato divergem por padrão; a única dúvida é quando.

Corrigido em 08/09/2026 completando as 12 chaves, com os rótulos conferidos contra
`SELECT custom_tags FROM curated_animes` — não contra suposição do que a curadoria usaria.
**Corrigido na raiz em 31/10/2026 (#127):** o mapa saiu do `search.go`. A equivalência entre
rótulos passou a vir da própria `genre_taxonomy`, lida pelo backend e guardada em memória
(`internal/handlers/taxonomia.go`), e os chips da Busca vêm da rota `GET /api/taxonomia`.
Rótulo cadastrado no Painel chega à Busca sem deploy. O risco que sobra é o mesmo do item 1:
rótulo fora da taxonomia só bate com ele mesmo.

> **Pergunta obrigatória:** este mapa, lista ou `switch` em Go repete informação que já vive numa
> tabela do banco? Se sim, o que acontece quando a tabela ganhar um valor novo — alguém precisa
> lembrar de editar o Go, e quem avisa se esquecer? Chave ausente em `map` do Go não dá erro:
> devolve o zero value e o código segue como se a resposta fosse "não".

---

## ✅ Parece armadilha, mas foi verificado — não reabrir

> Cada item aqui já disparou suspeita numa sessão e foi checado **com o arquivo real na mão**.
> Estão registrados para não custarem a mesma verificação de novo. **Item só entra depois de
> verificado**, nunca por suposição — e cada um declara o que o transformaria em bug de verdade.

### `anime_community_scores` não filtra por `auth.uid()` — e está certo

**O que parece:** view sem filtro por usuário, com `security_invoker = on`. Pelo item 2, isso
devolveria vazio ou dado alheio para quem consulta com JWT comum.

**Por que está certo:** ela agrega a `nota` de **todos** os usuários de propósito — é o peso
comunitário do ranking (`pesoVotoComunitario = 350`, ver `DECISIONS.md` de 07/09). O único ponto
de leitura é `carregarVotosComunitarios()` em `internal/handlers/ranking.go`, que usa
`database.ServiceRoleClient()`. Service role ignora RLS, então a view devolve a base inteira. É
exatamente o caso de exceção previsto no comentário do `ServiceRoleClient` em
`internal/database/db.go`: worker de background, a cada 12h, sem JWT para anexar.

**Verificado em 08/09/2026** por `grep` de todos os pontos de uso no repositório, mais leitura da
atribuição do client dentro da função.

**O que faria virar bug de verdade:** qualquer leitura nova dessa view por `ClientWithToken`, ou
direto do frontend pelo PostgREST. Aí ela passa a enxergar só as notas de um usuário, e o peso
comunitário do ranking fica errado **sem erro nenhum** — o `log.Printf` de aviso ao lado só
dispara em caso de falha, e RLS recortando linha não é falha.

## 20. 📦 `omitempty` num lote enviado ao PostgREST derruba a gravação inteira

**Incidente (12/09/2026):** o motor de ranking falhava em **todo** ciclo desde o
`sql/024` com `(PGRST102) All object keys must match`. A `ranking_current_cache`
ficou parada no seed, e o boot resiliente carregava 99 animes de semanas atrás
achando que era o Top atual.

**Causa:** o campo `LocalScore` de `currentCacheRow` era `*float64` com
`omitempty`. Anime sem voto local deixa o ponteiro em `nil`, e `omitempty` apaga
a chave do JSON:

```jsonc
{ "mal_id": 21,  "local_votes": 3, "local_score": 8.4 }   // com voto
{ "mal_id": 199, "local_votes": 0 }                       // sem voto: sumiu
```

O PostgREST monta **um único** `INSERT` para a lista toda, com as colunas
deduzidas do primeiro objeto. Conjunto de chaves diferente em qualquer objeto
seguinte e ele recusa o lote antes de tocar no banco. Dos 500 do Top, 486 não
tinham voto.

**O que torna isso silencioso:** nada quebra. O erro só aparece no log, nenhuma
linha é gravada (é tudo ou nada, não existe gravação parcial), e a tabela segue
respondendo com o conteúdo antigo. O boot lê rápido e sem rede, exatamente como
projetado — o problema é *o que* ele lê. A função de gravação só imprime em caso
de falha, então sucesso e fracasso silencioso se parecem.

**A correção é tirar o `omitempty`, nunca o `*`.** Sem o ponteiro, ausência de
voto viraria nota `0.0` — o item 16 com outra roupa, e pior aqui, porque zero
entraria no cálculo do peso comunitário como avaliação legítima. Com ponteiro e
sem `omitempty`, `nil` vira `"local_score": null`, a chave existe em todos os
objetos e o banco recebe o `NULL` que a coluna aceita.

**Como verificar sem subir nada:** serializar duas linhas do lote — uma com
valor, outra sem — e comparar os conjuntos de chaves. É o
`TestMontarLinhasCache_ChavesIdenticas`, que só existe porque a montagem foi
extraída do handler para `montarLinhasCache`, pelo mesmo motivo que separou o
`calcularRankingBayesiano`.

**Depois de corrigir**, a conferência é no banco, não no log:
`count(*) FILTER (WHERE local_score = 0)` tem que ser **zero**. Qualquer número
ali significa ponteiro perdido em algum ponto do caminho.

> **Pergunta obrigatória:** este `insert`/`upsert` manda uma **lista** de objetos?
> Algum campo da struct tem `omitempty`? Se tiver, os objetos com valor vazio vão
> sair com menos chaves que os outros, e o PostgREST recusa o lote inteiro — no
> log, nunca na tela.

---

---

## 21. 🔀 `UPDATE` em array que reordena o que você levou horas ordenando

**Incidente (13/09/2026):** a ordem das tags de 7 animes foi para ordem alfabética
e não voltou. A ordem é prioridade editorial — a primeira tag é o selo que aparece
no card — e não existe backup no plano Free (item 11).

**Causa:** o `UPDATE` usava `array_agg(DISTINCT t)` para trocar uma tag por duas:

```sql
SET custom_tags = (SELECT array_agg(DISTINCT t) FROM unnest(...) t)
```

O `array_agg` **não preserva ordem** sem um `ORDER BY` explícito, e com `DISTINCT`
o Postgres ordena para deduplicar. O array volta alfabético. A mesma armadilha
mora em `array_remove(...) || ARRAY[...]`, que joga o elemento novo no fim.

**O que torna isso silencioso:** o `UPDATE` reporta sucesso, o número de linhas
afetadas está certo, e o conteúdo do array está certo — só a ordem mudou. Nada no
banco distingue "ordem que alguém escolheu" de "ordem que saiu". Só se descobre
olhando a tela depois.

**A forma correta é trocar no lugar:**

| Operação                            | Comando                         | Ordem            |
| ----------------------------------- | ------------------------------- | ---------------- |
| Trocar A por B                      | `array_replace(tags, 'A', 'B')` | ✅ preservada     |
| Tirar A                             | `array_remove(tags, 'A')`       | ✅ fecha o buraco |
| `array_agg(DISTINCT ...)`           | —                               | ❌ alfabética     |
| `array_remove(...) \|\| ARRAY[...]` | —                               | ❌ vai para o fim |

O caso de duplicata — o anime que já tem A e B, e trocar criaria B duas vezes —
resolve com um `UPDATE` separado **antes**, removendo A só nesses. É o que a
`renomear_tag_curadoria` do `sql/031` faz.

**Corolário sobre contagem:** dois `UPDATE`s exigem dois `GET DIAGNOSTICS`. O
`ROW_COUNT` só enxerga o último comando, e o primeiro grupo nem aparece no segundo
`UPDATE` — o número que a tela mostra antes de confirmar viria errado, e
confirmação com número errado não confirma nada.

> **Pergunta obrigatória:** este `UPDATE` mexe num array cuja ORDEM significa
> alguma coisa? Se mexe, ele usa `array_replace`/`array_remove`, ou reconstrói o
> array com `array_agg`? Reconstruir reordena, e não há como desfazer.

---

## 22. Gênero e tag são filtros diferentes na AniList

`genre_in` e `tag_in` são listas separadas, e a API **não avisa quando o termo
está na lista errada**: mandar `"Adventure"` em `tag_in` devolve `media: []`,
com status 200.

Sintoma: o scan do Olheiro roda, registra "42 candidatos" de outros rótulos e
zero do rótulo novo. Parece catálogo esgotado, não erro.

Regra: antes de filtrar, decidir por qual campo o termo vai, usando o
`GenreCollection` e o `MediaTagCollection` da própria AniList. É o que o
`buscarCandidatos` faz desde 19/09/2026.

Conferência rápida:

```bash
curl -s https://graphql.anilist.co -H "Content-Type: application/json" \
  -d '{"query":"{ Page(perPage:3){ media(type:ANIME, tag_in:[\"Adventure\"]){ idMal } } }"}'
```

## 23. Buscar só a primeira página esgota em semanas

O `buscarCandidatos` lia 10 resultados por rótulo e descartava depois o que já
era conhecido. Com 31 animes já julgados, os 10 primeiros de cada rótulo eram
todos conhecidos e o scan devolvia zero — num acervo de milhares.

Regra: quando a busca externa é filtrada por um estado local (já curado, já
dispensado), o filtro tem que estar **dentro** do laço de paginação, e a busca
precisa avançar de página até juntar o que foi pedido. Filtrar depois de uma
página só transforma catálogo cheio em resultado vazio.

## 24. 🧱 O Docker fura o UFW

**Descoberto na migração (22/09/2026), testado e confirmado.** O Docker escreve regras direto no
`iptables`, **abaixo** do UFW. Uma porta publicada com `-p` fica acessível pela internet mesmo
sem regra nenhuma no firewall — `ufw status` continua dizendo que só 22, 80 e 443 estão abertas,
e a 8080 responde de fora.

O modo de falha é o pior tipo: o firewall **parece** correto. Ninguém descobre auditando a
configuração; só testando de fora.

Regra: container de aplicação declara `expose`, nunca `ports`. Só o Caddy publica porta, e o
resto é alcançável apenas pela rede interna do compose.

Conferência, da própria máquina não serve — tem que ser de fora:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://SEU_IP:8080
```

> **Pergunta obrigatória:** este serviço precisa ser alcançável de fora, ou só pelo Caddy? Se for
> só pelo Caddy, por que tem `ports`?

---

## 25. ✅ Deploy verde não garante código novo

A Action reporta sucesso mesmo quando o `git pull` não trouxe alteração nenhuma, porque
tecnicamente nada falhou. O `set -e` cobre comando que **quebra**, não comando que roda e não
tem o que fazer.

**Incidente (22/09/2026):** a correção do `X-Cron-Secret` foi editada, a Action passou verde, e o
endpoint continuou respondendo 200 sem o header. O commit só tinha chegado ao GitHub **depois**
que a Action rodou — ela publicou, corretamente, a versão anterior.

Meia hora foi gasta investigando a Action, que estava certa.

Conferência antes de acusar o deploy:

```bash
cd ~/anideck && git log --oneline -3
```

Se o commit esperado não está no `HEAD` do servidor, o problema é de ordem dos acontecimentos.

> **Pergunta obrigatória:** o commit que eu quero publicar está na `main` do GitHub **antes** de
> a Action rodar? Verde diz que o processo rodou, não que ele tinha o que fazer.

---

## 26. 🔑 O `.env` do servidor é uma cópia que envelhece sozinha

O `.env` vive na pasta do projeto no servidor, não vem do Git e não é derivado de nada. Toda
credencial rotacionada no Supabase — senha do banco, service role, chave de API — precisa ser
reescrita lá à mão, e nada relaciona as duas pontas.

**Incidente (22/09/2026):** a senha do banco foi redefinida no painel do Supabase durante a
configuração do backup. O app continuou no ar com a conexão já estabelecida e só caiu no
restart seguinte, com `password authentication failed for user "postgres"` — horas depois da
causa, sem ligação aparente com o que tinha sido feito.

Agravado pelo `restart: unless-stopped`: o container sobe, falha no boot, reinicia, e o log
enche de dezenas de linhas idênticas. O `fail-fast` funcionou — o que ele não faz é dizer que a
causa foi uma ação tomada em outro sistema.

Dois `.env` no AniDeck, e eles não são intercambiáveis: o da raiz é lido pelo Go **em tempo de
execução**; o `client/.env` é lido pelo Vite **em tempo de build**, e variável `VITE_*` faltando
só aparece como tela em branco no navegador, sem nada no log do servidor.

Conferência sem expor valor:

```bash
grep -o '^[A-Z_]*=' ~/anideck/.env
grep -o '^[A-Z_]*=' ~/anideck/client/.env
```

> **Pergunta obrigatória:** rotacionei credencial no Supabase? Então o `.env` do servidor já está
> errado — e o sintoma só vai aparecer no próximo deploy.

---

## 27. 🎛️ O painel do provedor desfaz a configuração com um clique

A imagem da VPS trouxe um Nginx próprio do painel ICP, **parado** durante a migração para
liberar as portas 80 e 443 para o Caddy.

A tela de Domínios do painel exibe `NGINX: PARADO` como se fosse falha a corrigir. Iniciá-lo faz
o Nginx disputar a porta 80 e **derruba os dois sites**. O painel também mostra `Domínios: 01`,
porque enxerga apenas o que ele mesmo configurou — os subdomínios do Caddy não existem para ele.

Duas visões da mesma máquina que não se falam, e uma delas apresenta o estado correto como
problema.

Regra: o painel serve para métricas e para reinstalar o sistema. As seções Web, Aplicações e
Container não devem criar nada. Para desfazer a migração um dia, a ordem é parar o Caddy
**primeiro** e só então iniciar o Nginx.

> **Pergunta obrigatória:** este botão do painel mexe em porta, container ou domínio? Se mexe, a
> configuração real está no `~/infra`, não aqui.

---

## 28. ✂️ Leitura sem filtro corta em 1.000 linhas, sem erro

O PostgREST do Supabase devolve no máximo **1.000 linhas por pedido** (*Max Rows* nas
configurações da API). Acima disso a resposta vem cortada, com status 200 e sem aviso. Sem
`ORDER BY`, a ordem é a física da tabela: as linhas que ficam de fora tendem a ser **as mais
novas**.

**Incidente (08/11/2026, #163):** o sino lia todo o `episode_progress` da pessoa para saber o
que já tinha sido visto. Com mais de mil episódios marcados (a importação do MyAnimeList chega lá
num clique), os episódios marcados por último nunca apareciam como vistos: *Tensei Kizoku* no
ep. 7 no deck e a notificação do ep. 3 ainda pedindo "Marcar visto". A importação fazia a mesma
leitura para não regravar episódio existente; acima de mil linhas, ela tentava inserir de novo o
que já existia e o lote de 500 inteiro falhava com `23505`, levando junto os episódios novos.

Correção: `lerEpisodiosMarcados` (`internal/handlers/episodios_marcados.go`) filtra pelos animes
que interessam quando pode e **pagina sempre**, de mil em mil, ordenando por `id` para as
páginas não se sobreporem.

Achado na mesma revisão: o XP total da Guilda somava o `xp_ledger` com `Limit(5000)`. O teto
de 1.000 vale por cima do `limit`, então o total pararia de crescer na milésima entrada de XP.
`carregarLedgerUsuario` também pagina agora.

Onde ainda mora o risco: qualquer `From(...).Select(...)` por `user_id` sem `Limit`/`Range` em
tabela que cresce com o uso (`episode_progress`, `xp_ledger`, `notifications`).
`HandleResumoProgresso` já declara o teto de propósito (`limiteLinhasProgresso`, ordenado do mais
recente).

> **Pergunta obrigatória:** esta leitura pode passar de mil linhas para uma pessoa que usa muito o
> app? Se pode, ela pagina ou filtra — nunca confia que veio tudo.

---

## 29. 🎬 `externalLinks` da AniList mistura redes sociais, sites oficiais e streaming

A API da AniList entrega na chave `externalLinks` todo link externo associado a uma obra —
incluindo links de redes sociais (`Twitter`, `X`, `Facebook`, `Instagram`), wikis (`Wikipedia`,
`Fandom`, `MyAnimeList`), sites oficiais japoneses (`Official Site`) e agregadores de notícias
(`ANN`), misturados com os serviços reais de vídeo.

**Incidente (08/11/2026, #193):** no banner principal da tela de Início (e no componente
`HeroProximoEpisodio`), animes em exibição apresentavam o botão de reprodução como
**"Assistir na Twitter"** ou **"Assistir na Official Site"**, porque o Twitter ou o site oficial
frequentemente vinha na posição 0 do array `externalLinks` retornado pela AniList. Como o
mapeamento Go e os componentes pegavam o primeiro link sem filtrar, o usuário era direcionado a
redes sociais em vez de plataformas de streaming.

**Causa:** as queries GraphQL da AniList pediam apenas `externalLinks { site url }` sem inspecionar
o campo `type` (`STREAMING`, `INFO`, `SOCIAL`) e sem verificar nomes e domínios de redes sociais. No
Go e no React, qualquer link externo era copiado diretamente para `StreamingLink` sem sanitização.

**Correção:**
1. No backend Go (`internal/anilist/client.go`), as queries GraphQL passaram a solicitar
   `externalLinks { site url type }`.
2. Criadas as funções `EhPlataformaDeStreaming` e `OrdenarLinksStreaming`: links com tipo diferente
   de `STREAMING` ou que contenham domínios e nomes bloqueados (`twitter`, `x.com`, `official site`,
   `facebook`, `instagram`, `tiktok`, `wikipedia`, `reddit`, etc.) são descartados.
3. Ordenação por prioridade: os serviços de vídeo reais são ordenados priorizando **Crunchyroll** no
   topo, seguido por **Netflix**, **Prime Video**, **Disney+**, **Max**, **HIDIVE** e **YouTube**.
4. No frontend (`client/src/lib/inicio.ts`), as funções `filtrarLinksStreaming` e
   `escolherLinkStreaming` aplicam a mesma filtragem e ordenação defensiva, garantindo que o botão
   "Assistir ..." aponte sempre para uma plataforma de streaming válida mesmo se o dado vier do
   cache antigo.
5. Canais/perfis do YouTube (`youtube.com/@...`, `/channel/`, `/c/`, `/user/`) são descartados,
   mantendo apenas URLs diretas de exibição de episódios/vídeos (`watch?v=`, `/v/`).
6. Concordância gramatical tratada por `artigoStreaming` ("no YouTube", "no Disney+", "na Crunchyroll",
   "na Netflix").

> **Pergunta obrigatória:** este link externo é de fato uma plataforma de vídeo sob demanda antes de
> ser rotulado como "Assistir ..."? Se for YouTube, é um vídeo/player e não o canal promocional do estúdio?

---

## 30. ⏳ Animes em exibição devolvem `episodes: null` na AniList e viram "0 episódios"

A AniList não define `episodes` para obras em lançamento (`RELEASING`), porque a contagem total de episódios pode não estar confirmada. O campo vem `null` no GraphQL.

**Incidente (08/11/2026, #194):** no Go, `Episodes` é `int`. Ao desserializar `null`, vira `0` (zero-value, item 16 deste documento). A interface tratava `episodes <= 0` como anime sem episódios:
- O Hero Banner exibia "🚨 Aviso de Emergência · Obra sem Episódios (0 EP)" para animes com episódios semanais em exibição (*Tensei Goblin*, *Tokyo Revengers*, etc.).
- A grade de episódios travava com banner de erro e impedia a marcação.
- No Painel Admin, abrir um anime em lançamento aplicava `episodes = null` e sobrescrevia os episódios curados com vazio ao salvar sem querer.

**Correção:**
1. No backend Go (`internal/anilist/client.go`), ao mapear mídia `RELEASING` com `Episodes == 0`, o sistema calcula o fallback: se houver `streamingEpisodes`, adota seu tamanho; se houver `nextAiringEpisode` com episódio > 1, adota `nextAiringEpisode.episode - 1` (os já lançados).
2. No frontend (`client/src/components/EpisodeGrid.tsx`, `client/src/lib/inicio.ts`, `client/src/pages/Detalhes.tsx`), o total disponível e a condição `semEpisodios` agora consideram `anime.episodes`, `streamingEpisodes.length`, `nextAiringEpisode.episode - 1` e os episódios já marcados pelo usuário.
3. No Painel Admin (`client/src/pages/PainelAdmin.tsx`), a busca AniList agora preserva curadorias existentes se a obra já estiver no catálogo, evitando resetar `editId` e zerar episódios já cadastrados.

> **Pergunta obrigatória:** ao ler contagem de episódios de uma obra em lançamento, o sistema considerou que a API externa manda `null` e usou o fallback de episódios já exibidos?

---

## 31. 🔁 Função de contexto recriada a cada render dispara os efeitos de quem depende dela

**Incidente (14/11/2026, #201):** com a carga da aba Guilda do Painel Admin em erro, a tela fez
6.418 chamadas a `/api/admin/guilda` em cerca de 3 segundos. Sem erro nenhum, qualquer aviso
exibido já recarregava Admin (Guilda, Economia, Fila de revisão, Prompt da IA), Detalhes e
Missões diárias.

**Causa:** o `showToast` era uma função comum dentro do `ToastProvider`. Exibir um aviso muda o
estado do provider, ele renderiza de novo e a função nasce com outra identidade. Seis pontos a
listavam como dependência de `useEffect` ou `useCallback`, como o lint pede, e por isso rodavam
de novo a cada aviso. Quando o próprio efeito avisava a falha da carga, o ciclo se fechava.

**O que torna isso silencioso:** o lint aprova (a dependência está declarada), o TypeScript
compila e, com a API respondendo, a tela só faz uma chamada a mais por aviso. O laço só aparece
quando a rota falha, e a recarga pode sobrescrever campo de formulário ainda não salvo.

Corrigido em 14/11/2026: `showToast` com `useCallback` e o valor do contexto com `useMemo`, com
teste de componente em `client/src/contexts/ToastContext.test.tsx`.

> **Pergunta obrigatória:** esta função ou este objeto entregue por um contexto mantém a mesma
> identidade entre renderizações? Se o provider tem estado próprio, função sem `useCallback` e
> valor sem `useMemo` mudam a cada alteração dele, e todo efeito que depende deles roda de novo.

---

## 32. 🔢 `<input type="number">` ligado a estado numérico vira 0 ao apagar

**Achado (auditoria de 14/11/2026, #212):** 23 campos do Painel Admin e da criação de clã faziam
`onChange={e => setX(Number(e.target.value))}` com `value={x}`. Ao apagar o conteúdo para digitar
outro valor, `e.target.value` é `''`, `Number('')` é `0`, e o campo passava a mostrar `0`: quem
queria trocar `100` por `250` acabava digitando `0250`, ou salvava `0` sem perceber.

**O que torna isso silencioso:** nada falha. O TypeScript aceita, o campo continua "funcionando" e
o valor errado (`0` em teto diário, custo de carta, XP por episódio) é um número válido para o
servidor.

Corrigido em 15/11/2026 com `client/src/components/CampoNumerico.tsx`: o texto digitado fica num
estado à parte e o valor só é avisado quando é número dentro dos limites; ao sair do campo, vazio
volta ao último valor aceito.

> **Pergunta obrigatória:** este campo de número aguenta ficar vazio enquanto o usuário digita?
> Se o estado é `number`, use `CampoNumerico`; `Number(e.target.value)` direto no `onChange` só
> serve quando o estado guarda a string.

---

## 33. 🃏 `Select` com coluna inexistente no PostgREST devolve erro, e erro ignorado vira lista vazia: carta sem título

**Incidente (16/11/2026, #228):** a Coleção de Cartas (na Guilda e no perfil público) mostrava
todas as cartas como `"Anime #54852"` e a inicial `"A"` no lugar da capa, mesmo para obras
curadas e obras presentes no cache de metadados.

**Causa:** `enriquecerCartasComMetadados` (`internal/handlers/cartas.go`) consultava
`Select("mal_id,title,images", ...)` em `anime_metadata_cache` (que não tem coluna `images`) e
`Select("mal_id,custom_title,custom_cover_url", ...)` em `curated_animes` (a coluna real é
`custom_cover_image`). O mesmo `Select("mal_id,title,images", ...)` aparecia em
`internal/handlers/rankings_comunidade.go`. No PostgREST, pedir uma coluna que não existe falha a
consulta inteira; como o erro era ignorado (`if ...; err == nil`), os mapas de cache e curadoria
ficavam vazios sem nenhum aviso no log, e todas as cartas caíam no fallback `"Anime #%d"` sem
imagem.

**Correção:**
1. Ajustadas as colunas do `Select` para bater com `sql/snapshot_schema.sql` (`mal_id,title` no
   cache e `mal_id,custom_title,custom_cover_image` na curadoria), registrando no log qualquer
   erro das consultas.
2. Para cartas de obras não curadas (já que o cache não guarda capa), a `SecaoColecaoCartas.tsx`
   passou a buscar as capas do lote visível (até 24 por vez) via `POST /api/anime/bulk`, seguindo
   a cadeia curadoria → cache → AniList usada pelo Deck.

> **Pergunta obrigatória:** toda coluna do `Select` existe no snapshot (`sql/snapshot_schema.sql`)?
> E se o PostgREST devolver erro nessa consulta secundária, ele aparece no log em vez de virar
> mapa vazio em silêncio?

---

## 34. 🎲 Sorteio por raridade sem item daquela raridade cai na reserva, e a reserva subia: Lendário no lugar de Comum

**Incidente (17/11/2026, #240 e #244):** um jogador ganhou dois equipamentos lendários em poucos
dias de invocação. Na lista de Expedições, o Slime de Éter e o Goblin Batedor prometiam "15%" e
"20% de item comum", mas nunca davam item.

**Causa:** todos os itens comuns do catálogo (`sql/071`) são do kit inicial (`inicial = true`), e
os sorteios só usam itens fora do kit. Na invocação (`rpg_invocar`, `sql/073`), o resultado
"comum" (60% das tentativas) não achava item e caía numa reserva que escolhia **a raridade mais
alta**: cerca de 62% das invocações davam Lendário (reproduzido num Postgres local). Nas
batalhas, os monstros de item comum mostravam uma chance que nunca acontecia.

**Correção:**
1. `sql/082`: a invocação não tem mais Comum na tabela, e a reserva só desce de raridade; sem item
   nenhum, a tentativa vira Ouro.
2. `sql/086`: os monstros de item comum ficam com `chance_item = 0` enquanto não houver item comum
   fora do kit, e a tela deixa de mostrar a chance.

> **Pergunta obrigatória:** toda raridade que o sorteio pode sortear tem pelo menos um item ativo
> fora do kit (`inicial = false`)? E, quando não tem, a reserva desce de raridade em vez de subir?

---

## 35. 🏁 Status em inglês num banco que grava em português: a missão "Missão Cumprida" nunca concluía

**Incidente (17/11/2026, #245):** a missão diária de terminar um anime nunca saía de 0, e a de
anime em lançamento concluía com qualquer episódio.

**Causa:** o handler procurava `media_entries.status = 'COMPLETED'`, mas o app grava os status em
português (`Completo`, `Em Dia`, `Assistindo`...). O filtro nunca casava, sem erro nenhum. Na
missão de lançamento, qualquer anime da curadoria contava, e, sem achar nenhum, o código usava o
total de episódios do dia.

**Correção:** as missões passam a contar o término pela carta de coleção (`user_cards`, criada
uma vez por anime quando ele vira `Completo`), que também não se repete ao editar a nota, e o
lançamento pela mesma regra do bônus "cedo" do XP (`episodioEhLancamentoRecente`), no instante em
que o episódio foi visto.

> **Pergunta obrigatória:** o valor de status ou de enum que o filtro usa existe de verdade no
> banco? Conferir com um `SELECT DISTINCT status` antes de filtrar por ele.

---

## 36. 🧾 Função SQL só quebra quando roda: INSERT com coluna inexistente passou meses sem ser visto

**Incidente (17/11/2026, #247):** o resgate de código de convite falhava inteiro: nem o convidado
recebia as AniCoins, nem o convite ficava registrado.

**Causa:** `resgatar_codigo_convite` (`sql/062`) inseria em `crystal_ledger` a coluna
`saldo_apos`, que nunca existiu, e no `xp_ledger` sem `mal_id` nem `episode_number`, que são
`NOT NULL`. Função `plpgsql` não confere as colunas ao ser criada, só ao executar; o arquivo foi
aplicado sem erro.

**Correção:** `sql/088` redefine a função sem a coluna e dá o XP por `conceder_xp_extra()`. O teste
local aplica a função antiga e confirma o erro antes de aplicar a nova.

> **Pergunta obrigatória:** a função nova foi executada pelo menos uma vez (num Postgres local ou
> no SQL Editor) antes de ir para o banco? Criar sem erro não prova que ela roda.

---

## 37. 🧪 Teste local com tipo de coluna diferente do banco: o erro do `jsonb` em `TEXT[]` passou no teste

**Incidente (17/11/2026, #255):** o convite especial de admin falhava inteiro no resgate, mesmo
depois da correção do #247, que tinha teste local passando.

**Causa:** `resgatar_codigo_convite` (`sql/062`, mantida no `088`) usava operadores de `jsonb` (`?`
e `|| jsonb_build_array`) em `profiles.titulos_desbloqueados`, que é `TEXT[]` desde o `sql/061`. O
teste local do #247 criou a tabela `profiles` com essa coluna em `jsonb`, e por isso passou: o
teste confirmou a suposição errada em vez do banco.

**Correção:** `sql/095` usa `array_append` e `= ANY(...)`. O teste novo cria a coluna em `TEXT[]`,
como está no snapshot, e prova o erro com a função antiga antes de aplicar a nova.

**Reincidência (17/11/2026, #263):** o `sql/096` copiou do `sql/054` a leitura
`(value #>> '{}')` de `app_settings`, e o teste local criou `value` como `jsonb`. No banco,
`value` é `TEXT`: o `096` falhou ao ser aplicado, e a investigação mostrou que `criar_cla`,
`entrar_cla` e `obter_meu_cla` falhavam sempre desde o `054`, porque o PL/pgSQL só confere a
linha ao executar. Ninguém fundava nem entrava em clã, e o #261 escondia a mensagem real.
**Correção:** `config_inteira(chave, padrão)` no `sql/096`, e `entrar_cla` e `obter_meu_cla`
redefinidas no `sql/100`. O teste novo roda o `054` inteiro sobre a tabela com os tipos do
snapshot e prova o erro antes da correção.

> **Pergunta obrigatória:** cada coluna da tabela de teste tem o mesmo tipo do
> `sql/snapshot_schema.sql`? Copiar o tipo do snapshot, não de memória. Em `app_settings`,
> `value` é `TEXT`: número se lê com `config_inteira`, objeto com `value::jsonb`.

---

## 38. 🔐 Permissão por coluna em `profiles`: coluna nova não é gravável, e coluna liberada demais grava título sem conquista

**Incidente (17/11/2026, #262 e #259):** ao criar `profiles.mostrar_atividade`, o salvar das
Configurações falharia com "permissão negada", e ao conferir o porquê apareceu o contrário: o
`sql/061` liberava `UPDATE` direto em `titulo_ativo`, e qualquer usuário podia se dar qualquer
título pela API do banco, sem passar por `equipar_titulo`.

**Causa:** `profiles` não usa `GRANT UPDATE` na tabela, e sim por coluna (`sql/041`, `053` e
`061`). Coluna nova nasce sem permissão para `authenticated`; coluna incluída na lista fica
gravável por qualquer um com o próprio token, mesmo que a tela só a mude por uma função que
confere regras.

**Correção:** `sql/098` dá `INSERT` e `UPDATE` em `mostrar_atividade`; `sql/099` revoga `UPDATE`
em `classe` e `titulo_ativo`. O teste do `sql/099` confirma que o `PATCH` direto falha e que
`equipar_titulo` continua funcionando.

> **Pergunta obrigatória:** a coluna nova de `profiles` deve ser gravada pelo próprio usuário?
> Se sim, ela entra num `GRANT ... (coluna)`. Se só uma função pode mudá-la (título, Mana,
> moeda), ela fica de fora de todo `GRANT` e a função é `SECURITY DEFINER`.

---

## 39. 📚 Relações da AniList misturam `ANIME` e `MANGA` — e o `mal_id` de mangá abre outro anime

**Incidente (14/12/2026, #349):** na aba `Sobre` de *PSYЯEN* (`/anime/63098`), a seção *Da
mesma história* exibia o card `Adaptação · PSYЯEN` com a capa do volume 1 do mangá, mas clicar
nele abria `/anime/3438` — o anime de futebol *Moero! Top Striker* (1991), sem erro nenhum.

**Causa:** `relations` da AniList devolve obras relacionadas de qualquer mídia (`ANIME`, `MANGA`,
`NOVEL`, `ONE_SHOT`). O campo `idMal` de um mangá (`3438`) pertence ao catálogo de **mangás** do
MyAnimeList, cujo espaço numérico é separado do catálogo de **animes** (`1..N` em cada um).
`Detalhes.tsx` checava apenas `relacionado.mal_id != null` (defesa do item 16 contra `/anime/0`) e
montava `<Link to="/anime/3438">`, colidindo com o anime de mesmo número.

**Correção:** `destinoDeRelacao` (`client/src/lib/deckHelpers.ts`) exige `type === 'ANIME'` e
`mal_id > 0` para gerar rota interna; obras impressas (`MANGA`, `NOVEL`, `ONE_SHOT`) permanecem
visíveis como referência editorial com o selo do formato (`Mangá`, `Light Novel`), sem link para
`/anime/:id`.

> **Pergunta obrigatória:** este `mal_id` veio de um objeto cujo `type` pode ser `MANGA` ou
> `NOVEL`? Os IDs de anime e de mangá no MyAnimeList são sequências independentes: usar um no
> lugar do outro não dá `404` — abre outra obra em silêncio.

---

## 40. 🔎 A AniList responde `404` à consulta com vários apelidos se UM deles não existe — e a reserva por apelidos falhava inteira

**Incidente (19/12/2026, #366):** medindo o `POST /api/anime/bulk`, a consulta de reserva por
apelidos (`fetchByAliases`) falhava com `status 404` em toda chamada que tinha um id que a
AniList não conhece. Nenhum erro chegava à tela: os animes da reserva só sumiam, e as duas
chamadas (lote e apelidos) se repetiam a cada abertura do deck, gastando o limite da AniList.

**Causa:** com apelidos (`a1: Media(...) a2: Media(...)`), a AniList devolve HTTP `404` quando
**qualquer** apelido não é encontrado, mas manda no `data` os encontrados e `null` nos demais.
O `gqlRequest` tratava todo status diferente de `200` como falha e descartava o corpo.

**Correção:** `gqlRequestCom(..., aceitaParcial=true)`, usado só por `fetchByAliases`, aceita o
`404` que traz `data` e lê os encontrados. Os ids que voltam `null` ficam lembrados como ausentes
no cache de fichas por 1 hora. Nas demais consultas o `404` continua sendo erro, para o detalhe
cair na reserva do banco.

> **Pergunta obrigatória:** esta consulta à AniList junta vários itens numa só? Se sim, o status
> HTTP descreve o pior item, não a resposta inteira: leia o `data` antes de descartar.

---

## 41. 🎞️ Animação de `transform` com `fill-mode: both` no invólucro da página prende tudo que é `fixed`

**Incidente (19/12/2026, #386):** depois da identidade Noite, a gaveta de filtros do Explorar
abria no celular só como um fundo escuro e borrado: o painel não aparecia. Nada falhava no
console, e no desktop a gaveta vira bloco da página, então o defeito só existia no celular.

**Causa:** a entrada de página (`entrada-pagina`) animava `transform` com
`animation-fill-mode: both`. Enquanto a animação de `transform` está em vigor, inclusive pelo
preenchimento depois do fim, o elemento vira o bloco de referência dos descendentes
`position: fixed`. A gaveta passou a se alinhar ao fim do invólucro da página, fora da tela.

**Correção:** a entrada de página usa só `opacity` e `fill-mode: backwards`. Modais que já
usavam `createPortal` (como o `Sheet`) não eram afetados.

> **Pergunta obrigatória:** este elemento envolve conteúdo com `position: fixed`? Se sim, nada
> de `transform`, `filter`, `will-change` nem animação dessas propriedades que fique em vigor.

---

## 🧭 Como manter este arquivo

- Toda vez que um bug **silencioso** chegar a produção (não quebrou, só devolveu dado errado),
  ele vira um item aqui — com o sintoma real observado, não com a descrição teórica.
- Bug que quebra alto e claro **não** entra aqui. Este arquivo é sobre o que passa despercebido.
- A justificativa longa continua no `DECISIONS.md`. Aqui fica só o gatilho e a pergunta.
- **Armadilha corrigida é atualizada, não apagada.** Se o risco mudou de forma — como o item 1,
  onde a cobertura de idioma passou a existir mas ficou parcial — reescreva o "onde mora o risco
  hoje". Armadilha desatualizada é pior que armadilha ausente: manda a próxima pessoa investigar
  um problema que não existe mais.
- Item que deixou de ser risco de vez (código removido, coluna dropada) vira nota histórica, para
  não ser reintroduzido por alguém que não viveu o incidente.
- **A seção "Parece armadilha, mas foi verificado" segue regra própria.** Entra ali só o que foi
  checado com o arquivo na mão, com a data e a forma da verificação. Suspeita registrada como se
  fosse fato é pior que suspeita nenhuma: vira afirmação eterna que ninguém reconfere. Todo item
  precisa declarar **o que o transformaria em bug de verdade** — sem isso ele envelhece e passa a
  mentir.