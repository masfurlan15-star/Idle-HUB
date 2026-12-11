# Documentação do Idle HUB

Índice central da documentação técnica, operacional e arquitetural do **Idle HUB**.

## Mapa de Documentos

| Documento | Quando consultar |
| --- | --- |
| [Arquitetura do Sistema](arquitetura.md) | Entender camadas (React, Contexto, Storage, Ponte Tauri, Rust), fluxo de dados e isolamento de perfis |
| [Eco Engine, WebView2 e IPC Desktop](eco-engine-e-webview2.md) | Trabalhar com slots embutidos, controle de CPU/RAM, hibernação nativa, métricas de memória ou comandos IPC Rust |
| [Adaptadores de Jogos e Analytics de Hunts](adaptadores-e-hunts.md) | Criar novos adaptadores de jogos, evoluir o parser de logs ou entender as fórmulas de recomendação de hunts |
| [Desenvolvimento, Testes e Build](desenvolvimento-e-build.md) | Configurar ambiente, rodar web/desktop, depurar WebView2, executar testes e gerar executáveis/instaladores |
| [ADR 0001 — Arquitetura Base e WebView2 Híbrida](decisoes/0001-arquitetura-base-e-webview2-hibrida.md) | Entender o porquê das escolhas técnicas (Tauri v2, perfis `shared`/`isolated`, persistência local) |

## Guias na Raiz

- [`README.md`](../README.md) — Visão geral do produto, recursos e comandos rápidos.
- [`AGENTS.md`](../AGENTS.md) — Convenções de engenharia, comando padrão de verificação e armadilhas conhecidas.

## Convenção para Novos Documentos

- Mantenha documentos técnicos objetivos e sincronizados com o código real (`src/` e `src-tauri/`).
- Decisões arquiteturais duráveis entram em `docs/decisoes/` com numeração sequencial (`0002-titulo-curto.md`).
- Evite duplicar listas que mudam a cada commit (como contagem exata de testes); prefira referenciar o caminho do módulo ou o comando de verificação.
