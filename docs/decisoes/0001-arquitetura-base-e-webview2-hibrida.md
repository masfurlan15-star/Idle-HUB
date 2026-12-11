# ADR 0001 — Arquitetura Base Tauri v2, WebView2 Híbrida e Persistência Local

- **Status:** Aceita
- **Data:** 2026-12-11
- **Contexto:** Criação do **Idle HUB** para unificar multi-contas reais de jogos idle, controle agressivo de CPU/RAM, alertas/rotinas, Companion PWA e relatórios de desempenho de hunts.

## Contexto e Motivação

O projeto precisava entregar três objetivos simultâneos:
1. Executar jogos idle web reais dentro de um único hub desktop com **baixo overhead de memória e CPU**, permitindo manter várias contas abertas.
2. Isolar cookies/sessões quando o jogador usa **múltiplas contas no mesmo jogo**, sem multiplicar processos desnecessariamente quando os jogos são de domínios diferentes.
3. Oferecer também uma experiência web leve (**Companion PWA**) e um motor de relatórios de hunts independente de jogo específico.

Existia localmente o binário de referência `BigoDAO-Idle-Hub-v0.9.3-Windows-x64` (.NET 8 + WebView2), mas apenas compilado (sem código-fonte para evoluir).

## Decisões Tomadas

### 1. Tauri v2 (Rust) + React/TypeScript (Vite) em vez de Electron ou .NET
- **Por quê:** Tauri v2 usa o **WebView2 nativo do Windows** (evitando embutir outro Chromium completo como no Electron), gera executáveis leves (~9 MB), permite child WebViews embutidas diretamente na janela principal (`features = ["unstable"]`) e dá acesso direto às APIs `webview2-com` (`TrySuspend`/`Resume`, `SetMemoryUsageTargetLevel`) e Win32 (`K32GetProcessMemoryInfo`).
- **Trade-off:** comandos que manipulam WebViews exigem cuidado com `async fn` para evitar deadlocks na main thread do Windows.

### 2. Estratégia Híbrida de Perfis (`shared-main` + `isolated`)
- **Por quê:** abrir 1 `data_directory` exclusivo para cada jogo diferente cria processos GPU/Network redundantes no WebView2. Por isso, a 1ª conta de cada jogo usa por padrão o perfil `shared-main` (domínios distintos não colidem cookies), enquanto contas secundárias ou múltiplos slots do mesmo jogo recebem perfis `isolated-{game}-{account}` automaticamente.
- **Trade-off:** ao trocar o perfil de um slot já conectado, é necessário encerrar e recriar a WebView usando rótulos versionados (`-g{gen}`).

### 3. Eco Engine via Injeção de Script + Controle Nativo WebView2
- **Por quê:** combinar throttle de `requestAnimationFrame` + CSS simplificado + preservação de `Page Visibility` (`eco.rs`) com `SetMemoryUsageTargetLevel(LOW)` e `TrySuspend` permite escolher entre manter o auto-battle ativo com ~80–90% menos CPU (`Eco`/`Ultra Eco`) ou zerar CPU e derrubar a RAM para ~20 MB (`Hibernated`).

### 4. Persistência Local (`localStorage`) + Backup JSON
- **Por quê:** reduz fricção inicial, funciona igualmente no Desktop Tauri e no Companion PWA sem servidor externo, e oferece portabilidade via importação/exportação JSON validada (`hubStorage.ts`). A arquitetura permanece desacoplada para futura migração para SQLite local se o volume de histórico de sessões crescer.

### 5. Manter Binário de Referência Fora do Git
- **Por quê:** `BigoDAO-Idle-Hub-v0.9.3-Windows-x64/` é preservado intacto apenas como referência local e listado no `.gitignore` para manter o repositório limpo e leve.

## Consequências

- **Positivas:** build rápido, baixo uso de memória em múltiplas contas, mesma base React servindo Desktop e Companion PWA, alta testabilidade de regras puras com Vitest.
- **Limitações aceitas:** telemetria de hunts ainda não lê automaticamente o DOM de cada jogo (usa tracker/parser universal); a coleta de RAM por processo em `metrics.rs` é específica para Windows (`#[cfg(windows)]`).
