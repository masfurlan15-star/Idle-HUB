# AGENTS.md — Guia de Engenharia do Idle HUB

Instruções técnicas e convenções do repositório **Idle HUB** para contribuidores e agentes de código.

## Visão Geral da Stack

- **Frontend:** React 19 + TypeScript (`strict: true`, `noUnusedLocals`, `noUnusedParameters`) + Vite 6 + CSS próprio (`src/styles.css`)
- **Testes:** Vitest (`environment: 'node'`, padrão `src/**/*.test.ts`)
- **Desktop:** Tauri v2 (`features = ["unstable"]` para child WebViews embutidas) + Rust 2021 + `webview2-com` / `windows-core` (Windows)
- **Persistência:** `localStorage` sob a chave `idle-hub:state:v1` com validação de schema e hidratação segura em `src/storage/hubStorage.ts`

## Mapa Rápido de Responsabilidades

| Caminho | Responsabilidade |
| --- | --- |
| `src/types/hub.ts` | Tipos centrais de domínio (`HubState`, `GameDefinition`, `DeckSlot`, `HuntSession`, `GameAdapter`, etc.) |
| `src/context/HubContext.tsx` | Estado global do Hub, helpers puros de transição (`apply*`) e ciclo de vida de timers/alertas |
| `src/components/DeckView.tsx` | Orquestração dos slots, layouts (`1x1`..`list`), sincronização de bounds WebView2 e controles de energia/URL/zoom |
| `src/components/ReportsView.tsx` | Tracker de hunt ao vivo, entrada manual/parser e visualização de recomendações |
| `src/components/HuntCharts.tsx` | Gráficos SVG nativos (sem dependência pesada de charting) |
| `src/components/CatalogView.tsx` | CRUD de jogos, contas e hunts conhecidas |
| `src/components/AlertsView.tsx` | Timers recorrentes e rotinas diárias |
| `src/components/CompanionView.tsx` | Resumo compacto PWA, links/recursos e backup JSON |
| `src/adapters/registry.ts` | Adaptadores built-in (`pokeidle`, `melvor`, `milkyway`, `pokeclicker`, `idlemmo`, `generic`) e parser universal |
| `src/analytics/huntAnalytics.ts` | Métricas por sessão, agregação por hunt, consistência e pontuação de recomendação |
| `src/services/desktopBridge.ts` | Camada de abstração entre navegador web e comandos IPC Tauri v2 |
| `src/storage/hubStorage.ts` | Seed inicial, leitura/gravação e importação/exportação de backup |
| `src-tauri/src/lib.rs` | Registry de slots embutidos (`SlotRegistry`), comandos IPC, perfis WebView2 e janelas destacáveis |
| `src-tauri/src/eco.rs` | Script JS injetado nas WebViews para throttle de FPS (`rAF`), CSS Eco e preservação de `Page Visibility` |
| `src-tauri/src/metrics.rs` | Coleta de RAM (Working Set) da árvore de processos do Hub e dos WebView2 no Windows |

## Comando de Verificação Padrão

Sempre valide alterações no projeto com:

```bash
npm run typecheck && npm test && npm run build && cargo check --manifest-path src-tauri/Cargo.toml
```

Para gerar o executável desktop e os instaladores Windows (MSI/NSIS):

```bash
npm run tauri:build
```

## Convenções do Projeto

1. **Funções puras testáveis para regras de estado e domínio:** lógica de transição em `HubContext.tsx`, cálculos em `huntAnalytics.ts`, validação/parser em `registry.ts`, normalização em `desktopBridge.ts` e hidratação em `hubStorage.ts` devem permanecer puras e cobertas por testes em `src/**/*.test.ts`.
2. **`setState` sempre puro:** efeitos colaterais (áudio `playAlertChime`, notificações, chamadas IPC Tauri) nunca devem rodar dentro de updaters `setState((prev) => ...)` para evitar duplicação em `React.StrictMode`.
3. **Limpeza de recursos nativos:** qualquer fluxo que remova jogo/conta, importe backup ou resete o estado deve encerrar WebViews antigas associadas via `desktopBridge.ts` para evitar vazamento de RAM.
4. **Degradação graciosa no modo Web/PWA:** toda chamada em `src/services/desktopBridge.ts` deve detectar ausência do runtime Tauri (`isTauriDesktop()`) e retornar fallback seguro sem lançar exceções no navegador.
5. **Segurança de URLs:** aceitar exclusivamente esquemas `http://` e `https://`, tanto no frontend (`validateGameUrl` / `normalizeSlotUrl`) quanto no backend Rust (`parse_http_url`).

## Armadilhas Conhecidas (Leia Antes de Mexer)

- **Deadlock de WebView2 no Tauri v2 (Windows):** comandos Tauri que criam WebViews/janelas (`WebviewBuilder::build`, `WebviewWindowBuilder::build`) ou consultam WebViews de forma bloqueante (`connect_embedded_slot`, `get_runtime_metrics`, `open_isolated_game_window`) **devem ser `async fn`** para não travar a main thread / fila de IPC.
- **Colisão de rótulo ao recriar slot:** WebViews embutidas usam rótulos versionados por geração (`-g{gen}` em `SlotRegistry`) para evitar erro de label duplicado durante trocas rápidas de perfil (`shared` ↔ `isolated`).
- **Watcher do Vite no Windows:** `vite.config.ts` deve manter `server.watch.ignored: ['**/src-tauri/**']`; sem isso, builds do Cargo causam crash `EBUSY` no servidor `npm run dev`.
- **Sobreposição de WebView nativa sobre modais/abas:** WebViews nativas ficam acima do DOM HTML. Ao sair da aba `deck`, abrir modais ou ativar modo `Lista`/HUD, é obrigatório ocultar os slots embutidos (`hideAllEmbeddedSlots` ou `syncEmbeddedSlots` com `visible: false`).
- **Pasta de referência externa:** `BigoDAO-Idle-Hub-v0.9.3-Windows-x64/` é um binário compilado .NET 8 de referência — **nunca** edite, remova ou adicione ao Git (já ignorada em `.gitignore`).

## Documentação Complementar

Veja [`docs/README.md`](docs/README.md) para detalhes de arquitetura, contratos IPC, Eco Engine, adaptadores e ADRs.
