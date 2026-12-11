# Adaptadores de Jogos e Analytics de Hunts

O Idle HUB é agnóstico ao jogo: qualquer jogo idle web pode ser adicionado ao catálogo usando um **Adaptador (`GameAdapter`)** e avaliado pelo motor de **Analytics & Recomendação de Hunts (`huntAnalytics.ts`)**.

## Adaptadores Integrados (`src/adapters/registry.ts`)

Todos os adaptadores implementam a interface `GameAdapter` (`src/types/hub.ts`), definindo capacidades (`supportsIframeEmbed`, `supportsIsolatedProfile`, `supportsSnapshotParser`, `telemetryFields`), sugestões de hunts, placeholder de log e função `parseTelemetrySnippet`.

| ID | Nome | Embed `iframe` (Web) | Foco / Preset |
| --- | --- | :---: | --- |
| `pokeidle` | PokeIdle Adapter | Sim | Rotas, shinies, Poké$, multi-contas isoladas |
| `melvor` | Melvor Idle Adapter | Não* | Slayer, dungeons, GP/h, custo de food/runas e loot |
| `milkyway` | Milky Way Idle Adapter | Não* | Combate solo/grupo, planetas, custo de drinks/food e mercado |
| `pokeclicker` | PokeClicker Adapter | Sim | Rotas por região, gyms, dungeon tokens, shinies |
| `idlemmo` | IdleMMO Adapter | Não* | Hunts de energia, world bosses, gold/h e mercado |
| `generic` | Adaptador Genérico Universal | Sim | Fallback para qualquer jogo idle via URL |

*\*No aplicativo desktop Tauri v2, todos os jogos rodam normalmente dentro dos slots via WebView2 embutida, mesmo quando o site bloqueia `iframe` no modo web.*

## Parser Universal de Telemetria (`parseGenericTelemetryText`)

Aceita dois formatos ao colar um resumo de sessão na aba **Relatórios & Hunts**:

1. **Texto livre (`chave: valor` ou `chave=valor`) com sufixos compactos (`k`, `m`, `b`):**
   ```text
   xp: 185k | gold: 42k | kills: 640 | cost: 6k | drops: 18k | shiny: 1
   ```
   Aliases reconhecidos:
   - `xpGain`: `xp`, `exp`
   - `currencyGain`: `gold`, `gp`, `coin`, `coins`, `pokedollar`, `moeda`, `dinheiro`, `cash`
   - `supplyCost`: `cost`, `custo`, `gasto`, `supply`, `supplies`
   - `dropValue`: `dropvalue`, `loot`, `drop`, `drops`, `item`, `itens`
   - `kills`: `kill`, `kills`, `abate`, `abates`, `battle`, `battles`, `batalha`, `batalhas`, `win`, `wins`, `cycle`, `cycles`, `ciclo`, `ciclos`
   - `rareDropsCount`: `shiny`, `shinies`, `rare`, `rares`, `raro`, `raros`

2. **Objeto JSON:**
   ```json
   { "xp": 185000, "gold": 42000, "kills": 640, "cost": 6000, "drops": 18000, "rareDropsCount": 1 }
   ```

> **Limitação atual:** a coleta de telemetria ainda é baseada no Tracker ao vivo (delta inicial/final) e no registro/colagem de logs — ainda não existe leitura automática direta do DOM interno dos jogos.

## Motor de Analytics e Recomendação (`src/analytics/huntAnalytics.ts`)

### Métricas por Sessão (`computeSessionMetrics`)
Para cada `HuntSession` com `durationSec > 0` (`hours = durationSec / 3600`):
- **Lucro líquido (`netProfit`):** `currencyGain + dropValue - supplyCost`
- **Taxas por hora:** `xpPerHour`, `grossCurrencyPerHour`, `costPerHour`, `netProfitPerHour`, `killsPerHour`, `dropsPerHour`
- **Eficiência por abate:** `xpPerKill = kills > 0 ? xpGain / kills : 0`

### Agregação por Hunt (`aggregateHunts`)
Agrupa sessões por `gameId::huntName` (normalizado em minúsculas), calcula médias ponderadas pelo tempo total (`totalHours`), identifica o `topBuildTag` mais usado e calcula o índice de consistência (`consistencyScore` de `0` a `100`):
- Baseado no coeficiente de variação (`CV = desvioPadrão / média`) das taxas de `xpPerHour` entre sessões da mesma hunt: `round((1 - min(CV, 1)) * 100)`.

### Ranking de Recomendação (`recommendHunts`)
Normaliza `avgXpPerHour`, `avgNetProfitPerHour`, `avgKillsPerHour` (escala 0..1) e `consistencyScore / 100`, combinando-os pelos pesos do objetivo escolhido (`HuntObjective`):

| Objetivo | Peso XP/h | Peso Lucro Líquido/h | Peso Kills/h | Peso Consistência |
| --- | ---: | ---: | ---: | ---: |
| `balanced` | 42% | 42% | 10% | 6% |
| `xp` | 78% | 12% | 5% | 5% |
| `profit` | 12% | 78% | 4% | 6% |
| `kills` | 15% | 15% | 64% | 6% |

Cada recomendação retorna ainda os deltas percentuais em relação à média do jogo (`xpDeltaPctVsGameAvg`, `profitDeltaPctVsGameAvg`, `killsDeltaPctVsGameAvg`) e uma justificativa textual (`rationale`).

## Como Adicionar um Novo Adaptador

1. Em `src/adapters/registry.ts`, adicione uma nova entrada em `BUILT_IN_ADAPTERS` **antes** do adaptador `generic` (que é o fallback de `getAdapterById`).
2. Se o jogo tiver formato de log específico, crie uma função dedicada `(rawText: string) => Partial<TelemetrySnapshotInput> | null` com fallback para `parseGenericTelemetryText`.
3. Adicione casos de teste em `src/adapters/registry.test.ts` cobrindo o parser e o fallback.
4. Opcionalmente, inclua sugestões de hunts e links úteis no seed inicial (`src/storage/hubStorage.ts`) se o jogo fizer parte do catálogo padrão.
