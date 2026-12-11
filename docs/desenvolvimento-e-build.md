# Desenvolvimento, Testes e Build

Guia prático para configurar o ambiente local, executar o Idle HUB em modo web ou desktop, rodar testes e gerar os binários de distribuição para Windows.

## Pré-requisitos

1. **Node.js** (com `npm`) para frontend, Vite e Vitest.
2. **Rust (`rustup`, `rustc`, `cargo`)** e **Visual Studio Build Tools (C++ / MSVC)** para compilar `src-tauri/`.
3. **Microsoft Edge WebView2 Runtime** (nativo no Windows 10/11).

## Fluxo Diário de Desenvolvimento

### Modo Web / Companion PWA (mais rápido para iterar UI)
```bash
npm install
npm run dev
```
- Interface principal: `http://127.0.0.1:5173/`
- Companion PWA: `http://127.0.0.1:5173/?view=companion`

### Modo Desktop Tauri v2 (necessário para testar WebView2, Eco Engine e RAM)
```bash
npm run tauri:dev
```
O Tauri sobe automaticamente o `npm run dev` (`beforeDevCommand`) e abre a janela nativa `main`.

## Testes e Qualidade

A suíte unitária roda com **Vitest** em ambiente `node` (`vitest.config.ts`, padrão `src/**/*.test.ts`):

- `src/adapters/registry.test.ts` — validação de URL, criação de jogos e parser de telemetria
- `src/analytics/huntAnalytics.test.ts` — métricas por sessão, deltas, agregação e ranking por objetivo
- `src/context/HubContext.test.ts` — transições puras de estado, visibilidade no Deck, tracker e timers
- `src/services/desktopBridge.test.ts` — normalização de URL e seleção de isolamento (`shared` vs `isolated`)
- `src/storage/hubStorage.test.ts` — validação, hidratação e importação de backup JSON

### Verificação Completa
```bash
npm run typecheck && npm test && npm run build && cargo check --manifest-path src-tauri/Cargo.toml
```

## Build de Produção e Instaladores Windows

```bash
npm run tauri:build
```

Antes de rodar, garanta que nenhuma instância anterior do `idle-hub.exe` esteja aberta (o Windows trava a substituição do executável em uso).

Artefatos gerados em `src-tauri/target/release/`:
- **Executável standalone:** `src-tauri/target/release/idle-hub.exe`
- **Instalador NSIS:** `src-tauri/target/release/bundle/nsis/Idle HUB_1.0.0_x64-setup.exe`
- **Instalador MSI:** `src-tauri/target/release/bundle/msi/Idle HUB_1.0.0_x64_en-US.msi`

Os ícones nativos em `src-tauri/icons/` são gerados a partir de `public/icon.svg`:
```bash
npx tauri icon public/icon.svg
```

## Depuração Avançada do WebView2

Para inspecionar DOM, console e chamadas IPC dentro do executável compilado via Chrome DevTools Protocol (CDP), inicie o binário com:

```bash
WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9229" ./src-tauri/target/release/idle-hub.exe
```

Depois consulte os alvos ativos em `http://127.0.0.1:9229/json`.

## Troubleshooting Comum

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| `npm run dev` cai com `EBUSY` durante build Tauri | Watcher do Vite monitorando `src-tauri/target/` | Conferir `server.watch.ignored: ['**/src-tauri/**']` em `vite.config.ts` |
| `npm run tauri:build` falha ao gravar `idle-hub.exe` | Instância anterior do `idle-hub.exe` ainda aberta | Encerrar o processo `idle-hub` antes de compilar |
| App trava ao abrir janela destacada ou conectar slot | Comando Tauri criando/inspecionando WebView de forma síncrona | Garantir que o comando em `src-tauri/src/lib.rs` seja `async fn` |
| Porta `5173` já ocupada ao rodar `npm run dev` | `strictPort: true` impede fallback silencioso de porta | Encerrar o processo antigo na porta `5173` ou reutilizar o servidor ativo |
