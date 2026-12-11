# Idle HUB

Hub desktop e web (Companion PWA) para organizar, rodar e monitorar múltiplos jogos idle com contas reais em **WebView2 embutida**, controle agressivo de **CPU/RAM (Eco Engine)**, alertas de rotina e **relatórios inteligentes de desempenho de hunts** (XP/h, moeda/h, lucro líquido/h e recomendação de melhor rota).

## Principais Recursos

- **Deck de Jogos com Navegador Real Embutido:** abra e jogue contas reais diretamente nos slots do Deck (via child WebView2 nativa no desktop Tauri v2, com fallback em `iframe` no modo web) ou destaque qualquer slot em janela separada sem perder a sessão.
- **Layouts Flexíveis:** `1x1`, `2x1`, `2x2`, `3col` (3x2), `Foco + Lista` e `Lista Eco` (mantém instâncias rodando em segundo plano sem renderização ativa).
- **Eco Engine & Controle de CPU/RAM:**
  - **Normal (60 FPS):** renderização completa.
  - **Eco (~5 FPS):** throttle de `requestAnimationFrame`, simplificação de animações CSS e `SetMemoryUsageTargetLevel(LOW)`.
  - **Ultra Eco (~1 FPS):** economia máxima com jogo ainda ativo em background (`Page Visibility` preservado).
  - **Hibernado (0% CPU):** suspensão nativa via `TrySuspend`/`Resume` do WebView2.
  - **Auto-Eco em 2º plano:** reduz automaticamente slots ocultos ao trocar de aba, abrir modais ou entrar no modo Lista/HUD.
- **Perfis Híbridos de Sessão:** perfil compartilhado (`shared-main`) para economizar RAM entre jogos diferentes e perfis isolados (`isolated-{game}-{account}`) para rodar múltiplas contas do mesmo jogo com cookies independentes.
- **Relatórios & Recomendador de Hunts:** tracker de sessão em tempo real, parser universal de logs/JSON, gráficos SVG comparativos e ranking automático por objetivo (`Equilibrado`, `XP/h`, `Lucro Líquido/h` ou `Kills/h`).
- **Catálogo, Alertas, Rotinas & Companion PWA:** gestão de jogos/contas, timers com alerta sonoro, checklists diários, links de wikis/calculadoras e acesso rápido via Companion (`/?view=companion`).

## Stack

- **Frontend:** React 19, TypeScript 5.8, Vite 6, Lucide React
- **Testes:** Vitest 3
- **Desktop Shell:** Tauri v2 (Rust 2021), WebView2 (`webview2-com`, `windows-core`)
- **Persistência:** `localStorage` (`idle-hub:state:v1`) com exportação e importação de backup JSON

## Pré-requisitos

- **Node.js** (LTS com `npm`)
- **Rust** (`rustc` + `cargo`) e **Visual Studio Build Tools (MSVC)** — necessários apenas para compilar/rodar o app desktop Tauri
- **Microsoft Edge WebView2 Runtime** (já presente no Windows 10/11)

## Como Rodar

```bash
# Instalar dependências do frontend
npm install

# Rodar interface web / Companion PWA em http://127.0.0.1:5173
npm run dev

# Rodar o aplicativo desktop Tauri em desenvolvimento
npm run tauri:dev
```

## Scripts e Verificação

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Sobe o servidor Vite em `http://127.0.0.1:5173` (`--strictPort`) |
| `npm run typecheck` | Valida tipos TypeScript (`tsc --noEmit`) |
| `npm test` | Executa a suíte de testes unitários com Vitest (`vitest run`) |
| `npm run build` | Valida tipos e gera o bundle web em `dist/` |
| `npm run preview` | Serve o build web em `http://127.0.0.1:4173` |
| `npm run tauri:dev` | Abre o shell desktop Tauri apontando para o Vite local |
| `npm run tauri:build` | Compila o executável Windows (`idle-hub.exe`) e instaladores MSI/NSIS |
| `cargo check --manifest-path src-tauri/Cargo.toml` | Valida a compilação do backend Rust/Tauri sem gerar instaladores |

Verificação completa recomendada antes de commit:

```bash
npm run typecheck && npm test && npm run build && cargo check --manifest-path src-tauri/Cargo.toml
```

## Estrutura do Projeto

```text
Idle HUB/
├── docs/                  # Documentação técnica, guias e ADRs
├── public/                # Ícone SVG e manifest.webmanifest (Companion PWA)
├── src/
│   ├── adapters/          # Adaptadores de jogos e parser universal de telemetria
│   ├── analytics/         # Cálculos de XP/h, lucro líquido, consistência e ranking de hunts
│   ├── components/        # Views principais (Deck, Relatórios, Catálogo, Alertas, Companion, Sidebar, Gráficos)
│   ├── context/           # Estado global (HubContext) e ações puras testáveis
│   ├── services/          # Ponte desktop Tauri (desktopBridge) e alertas sonoros
│   ├── storage/           # Seed inicial, persistência localStorage e import/export JSON
│   └── types/             # Contratos TypeScript centrais (hub.ts)
├── src-tauri/
│   ├── capabilities/      # Permissões Tauri v2 da janela principal
│   ├── icons/             # Ícones nativos Windows/macOS/mobile
│   └── src/               # Comandos IPC (lib.rs), Eco Engine (eco.rs) e métricas de RAM (metrics.rs)
├── AGENTS.md              # Convenções de engenharia e guia para agentes/contribuidores
└── README.md              # Este arquivo
```

> **Nota:** se existir localmente a pasta `BigoDAO-Idle-Hub-v0.9.3-Windows-x64/`, ela é apenas um binário de referência externo mantido fora do Git (`.gitignore`) e não faz parte do build do Idle HUB.

## Documentação

Consulte o índice completo em [`docs/README.md`](docs/README.md):

- [Arquitetura do Sistema](docs/arquitetura.md)
- [Eco Engine, WebView2 e IPC Desktop](docs/eco-engine-e-webview2.md)
- [Adaptadores de Jogos e Analytics de Hunts](docs/adaptadores-e-hunts.md)
- [Desenvolvimento, Testes e Build](docs/desenvolvimento-e-build.md)
- [ADR 0001 — Arquitetura Base e WebView2 Híbrida](docs/decisoes/0001-arquitetura-base-e-webview2-hibrida.md)
