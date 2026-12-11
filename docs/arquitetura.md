# Arquitetura do Sistema

O **Idle HUB** combina uma interface **React + TypeScript (Vite)** com um shell desktop **Tauri v2 (Rust)** capaz de hospedar múltiplas instâncias reais de jogos idle em **child WebViews (WebView2)**, mantendo compatibilidade com execução em navegador comum (**Companion PWA**).

## Visão de Camadas

```mermaid
flowchart TD
    UI["Views React (Deck, Reports, Catalog, Alerts, Companion)"]
    CTX["HubContext (Estado Global + Ações Puras + Timers)"]
    STG["hubStorage.ts (localStorage + Backup JSON)"]
    ADP["adapters/registry.ts (Adaptadores + Parser)"]
    ANL["analytics/huntAnalytics.ts (Métricas + Ranking)"]
    BRG["services/desktopBridge.ts (Detecção Web vs Tauri)"]
    IPC["src-tauri/src/lib.rs (13 Comandos IPC + SlotRegistry)"]
    ECO["src-tauri/src/eco.rs (Script rAF/CSS/Visibility)"]
    MET["src-tauri/src/metrics.rs (Working Set Win32)"]
    WV["WebView2 Filhas & Janelas Destacadas"]

    UI --> CTX
    UI --> ADP
    UI --> ANL
    UI --> BRG
    CTX --> STG
    CTX --> BRG
    BRG -- "Tauri IPC (desktop)" --> IPC
    BRG -- "Fallback iframe / window.open (web)" --> UI
    IPC --> ECO
    IPC --> MET
    IPC --> WV
```

## Módulos do Frontend (`src/`)

### 1. Contratos de Domínio (`src/types/hub.ts`)
Centraliza os tipos compartilhados por toda a aplicação:
- **Navegação e Layout:** `NavView` (`deck`, `reports`, `catalog`, `alerts`, `companion`), `DeckLayoutMode` (`1x1`, `2x1`, `2x2`, `3col`, `focus`, `list`).
- **Energia e Isolamento:** `SlotPowerMode` (`normal`, `eco`, `ultra-eco`, `hibernated`), `SlotIsolationMode` (`shared`, `isolated`).
- **Jogos e Contas:** `GameDefinition`, `GameAccount`, `GameAdapter`, `GameAdapterCapabilities`, `DeckSlot`.
- **Telemetria de Hunts:** `HuntSession`, `ActiveHuntTracker`, `HuntSessionMetrics`, `HuntAggregate`, `HuntRecommendation`, `HuntObjective`.
- **Rotinas e Recursos:** `GameAlertTimer`, `DailyRoutineItem`, `GameResourceLink`, `HubState`.

### 2. Estado Global (`src/context/HubContext.tsx`)
Gerencia o `HubState`, notificações (toasts), sincronização de status desktop e o tick de 1 segundo para alertas e tracker ativo.
- **Regras puras exportadas:** operações críticas de mutação (`applyOpenGameInDeck`, `applyRemoveGame`, `applyAddHuntSession`, `applyQuickConnectCustomGame`, etc.) ficam isoladas em funções puras testáveis por Vitest.
- **Efeitos fora do `setState`:** sons (`playAlertChime`) e notificações são disparados fora do updater de estado (via `stateRef`) para evitar duplicidade sob `React.StrictMode`.
- **Saneamento de WebViews:** ao remover jogos/contas, importar backup ou resetar dados, o contexto desconecta as WebViews antigas no backend desktop.

### 3. Views (`src/components/`)
- **`App.tsx` + `Sidebar.tsx`:** shell principal; quando o usuário sai da aba `deck`, `App.tsx` chama `hideAllEmbeddedSlots(autoEcoBackground)` para impedir que WebViews nativas fiquem visíveis sobre outras abas.
- **`DeckView.tsx`:** orquestra os slots conectados, barra de economia global, troca de layouts, sincronização de geometria (`ResizeObserver` + `syncEmbeddedSlots`), barra de URL, zoom, mute, destaque em janela separada e modal *Conectar Jogo / URL*.
- **`ReportsView.tsx` + `HuntCharts.tsx`:** tracker ao vivo, registro manual/colado via parser, tabela agregada por hunt, cards de recomendação e gráficos SVG.
- **`CatalogView.tsx`:** cadastro/edição de jogos, múltiplas contas e lista de hunts conhecidas.
- **`AlertsView.tsx`:** gerenciamento de timers recorrentes e checklist de rotinas diárias.
- **`CompanionView.tsx`:** modo compacto (`/?view=companion`, configurado em `public/manifest.webmanifest`), recursos úteis (wikis/calculadoras) e importação/exportação de backup JSON.

### 4. Persistência Local (`src/storage/hubStorage.ts`)
- Chave de armazenamento: `idle-hub:state:v1`.
- **Seed inicial (`createSeedState`):** popula jogos de exemplo (PokeIdle, Melvor Idle, Milky Way Idle, PokeClicker, IdleMMO), slots, sessões, alertas, rotinas e links.
- **Hidratação segura (`hydrateHubState`):** garante defaults compatíveis (`autoEcoBackground: true`, `powerMode: 'eco'`, `zoom: 0.9`) e reinicia `connected: false` ao carregar o app, pois WebViews nativas não sobrevivem entre execuções do processo.
- **Backup JSON (`parseImportedBackup`):** valida a estrutura com `isValidHubState` antes de substituir o estado.

### 5. Ponte Desktop (`src/services/desktopBridge.ts`)
Detecta automaticamente o ambiente (`isTauriDesktop()` via `window.__TAURI__.core.invoke` ou `window.__TAURI_INTERNALS__.invoke`):
- **No Desktop (Tauri v2):** invoca os comandos Rust de WebView2 embutida, energia, áudio, zoom, métricas e janela destacada.
- **No Navegador / Companion PWA:** degrada graciosamente (preview em `iframe`, abertura externa via `window.open`, status `web-browser-pwa`).

## Backend Desktop (`src-tauri/`)

- **`tauri.conf.json`:** identificador `com.vynex.idlehub`, janela principal `main` (`1440x900`, mínimo `1024x680`), apontando para `http://127.0.0.1:5173` em dev e `../dist` em build.
- **`src-tauri/src/lib.rs`:** mantém o `SlotRegistry` (protegido por `Mutex`) com rótulos versionados por geração (`-g{gen}`) e expõe os 13 comandos IPC.
- **`src-tauri/src/eco.rs`:** gera o script injetado nas WebViews para controle de FPS, animações CSS e `Page Visibility`.
- **`src-tauri/src/metrics.rs`:** mede RAM real (Working Set) da árvore de processos no Windows via `kernel32` (`CreateToolhelp32Snapshot` + `K32GetProcessMemoryInfo`).

## Estratégia Híbrida de Perfis WebView2

Para equilibrar **economia de RAM** e **multi-conta real**, `resolveDefaultIsolationMode` (`src/services/desktopBridge.ts`) escolhe automaticamente o diretório de dados (`data_directory`) de cada slot:

| Perfil | Caminho em `app_data_dir` | Quando é usado por padrão | Benefício |
| --- | --- | --- | --- |
| `shared` | `profiles/shared-main` | 1ª conta de cada jogo (domínios diferentes não colidem cookies) | Compartilha processo Browser/GPU/Network do WebView2, reduzindo consumo base de RAM |
| `isolated` | `profiles/isolated/isolated-{game}-{account}` | 2ª+ conta do mesmo jogo ou múltiplos slots do mesmo jogo | Cookies, `localStorage` e sessões 100% independentes |

O usuário pode alternar manualmente entre **Eco RAM (`shared`)** e **Isolado (`isolated`)** no card do slot; ao trocar, a WebView antiga é encerrada e uma nova é criada com rótulo de nova geração.
