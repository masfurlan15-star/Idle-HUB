# Eco Engine, WebView2 e IPC Desktop

Este documento detalha como o Idle HUB executa jogos reais em WebViews nativas dentro do Deck mantendo baixo consumo de CPU e RAM, quais comandos IPC ligam o frontend ao Rust e os resultados observados em jogo real.

## Modos de Energia (`SlotPowerMode`)

Cada slot conectado possui um modo configurado (`powerMode`) e um modo efetivo (`effectivePowerMode`), pois o **Auto-Eco em 2º plano** pode rebaixar temporariamente um slot oculto sem perder a preferência original do usuário.

| Modo | Alvo de renderização | O que o Idle HUB aplica |
| --- | --- | --- |
| `normal` | 60 FPS | `requestAnimationFrame` nativo, CSS original, áudio conforme mute do slot |
| `eco` | ~5 FPS (`200 ms`) | Throttle de `rAF` em `eco.rs`, redução de `animation/transition` e remoção de `backdrop-filter`, `SetMemoryUsageTargetLevel(LOW)` no WebView2 |
| `ultra-eco` | ~1 FPS (`1000 ms`) | Throttle de `rAF` para 1s, pausa de animações CSS/vídeos, remoção de sombras, `SetMemoryUsageTargetLevel(LOW)` |
| `hibernated` | 0% CPU (suspenso) | Oculta WebView e chama `TrySuspend()` nativo do WebView2; acorda via `Resume()` ao clicar em Retomar ou navegar na barra de URL |

### Comportamento do `eco.rs`
O script `build_eco_init_script` (`src-tauri/src/eco.rs`) é injetado em cada child WebView e expõe `window.__IDLEHUB_ECO__` (`setMode`, `getMode`):
- **Interceptação de `requestAnimationFrame`:** quando `targetIntervalMs > 0` (`200` ou `1000`), agenda o callback com `setTimeout` antes de delegar ao `origRAF`, preservando `cancelAnimationFrame` corretamente.
- **CSS leve dinâmico:** mantém uma tag `<style id="__idlehub_eco_style">` e o atributo `data-idlehub-power` no `<html>`.
- **Preservação de `Page Visibility`:** redefine `document.hidden` como `false` e `document.visibilityState` como `'visible'` para evitar que jogos idle pausem o auto-battle quando o slot está no **Modo Lista** ou em outra aba do Hub.

### Flags do Chromium / WebView2
Definidas em `EMBEDDED_BROWSER_ARGS` (`src-tauri/src/lib.rs`):

```text
--disable-background-timer-throttling
--disable-renderer-backgrounding
--disable-backgrounding-occluded-windows
--js-flags=--max-old-space-size=256
```

Essas flags evitam congelamento indesejado dos timers de combate dos jogos em segundo plano enquanto limitam o heap V8 por instância a 256 MB.

## Ciclo de Vida de Slots Embutidos e Destacamento

1. **Conexão (`connect_embedded_slot`):** valida URL (`http`/`https`), resolve o diretório de perfil (`shared` ou `isolated`), gera um rótulo versionado (`-g{gen}`), cria a child `Webview` posicionada no retângulo do slot na janela `main`, injeta `eco.rs`, aplica zoom, mute e nível de memória.
2. **Sincronização de geometria (`sync_embedded_slots`):** `DeckView.tsx` envia as coordenadas `(x, y, width, height, visible)` de cada slot; slots fora do layout visível (ex.: modo `Lista`, `HUD` ou modal aberto) ficam com `visible: false`. Se `autoEcoBackground` estiver ativo, slots ocultos em `normal` recebem `effectivePowerMode = eco` e retornam a `normal` ao voltar a ficar visíveis.
3. **Destaque em janela separada (`open_isolated_game_window`):** abre uma `WebviewWindow` independente usando o mesmo `data_directory` do slot e **fecha intencionalmente** a WebView embutida do slot para evitar conflito de sessão/cookies e RAM duplicada.
4. **Regra crítica do Tauri v2 (Windows):** comandos que criam ou inspecionam WebViews (`connect_embedded_slot`, `get_runtime_metrics`, `open_isolated_game_window`) são `async fn` para não causar deadlock na main thread/IPC do WebView2.

## Telemetria Real de Memória (`src-tauri/src/metrics.rs`)

No Windows, `metrics.rs` usa chamadas diretas à API do `kernel32` (`CreateToolhelp32Snapshot`, `Process32FirstW/NextW`, `OpenProcess`, `K32GetProcessMemoryInfo`):
- Calcula o **Working Set** do processo principal do Hub e de toda a árvore de processos filhos (`hub_ram_mb`, `games_ram_mb`, `total_ram_mb`).
- Mapeia cada `browser_pid` retornado pelo WebView2 para estimar a memória consumida por slot (`SlotRuntimeInfo.ramMb`).

## Referência dos Comandos IPC Tauri (`src-tauri/src/lib.rs`)

| Comando | Tipo | Papel |
| --- | --- | --- |
| `get_desktop_status` | sync | Retorna runtime ativo, suporte a perfis/slots embutidos, janelas abertas e slots conectados |
| `connect_embedded_slot` | **async** | Cria/recria uma child WebView2 no slot com perfil, URL, energia, áudio, zoom e bounds |
| `sync_embedded_slots` | sync | Atualiza posição, tamanho, visibilidade e aplica/reverte Auto-Eco em 2º plano |
| `hide_all_embedded_slots` | sync | Oculta todas as WebViews embutidas (usado ao sair da aba `deck`, abrir modais ou HUD) |
| `navigate_embedded_slot` | sync | Navega o slot para nova URL HTTP/HTTPS (e acorda o slot se estiver hibernado) |
| `slot_browser_action` | sync | Executa navegação do histórico (`back`, `forward`, `reload`) no slot |
| `set_slot_power_mode` | sync | Alterna o slot entre `normal`, `eco`, `ultra-eco` e `hibernated` |
| `set_slot_audio_mute` | sync | Controla o estado de mute nativo da WebView do slot |
| `set_slot_zoom` | sync | Ajusta o fator de zoom nativo da WebView (ex.: `0.9`, `1.0`) |
| `disconnect_embedded_slot` | sync | Fecha a child WebView e remove o registro do `SlotRegistry` |
| `get_runtime_metrics` | **async** | Retorna métricas de RAM total/Hub/jogos, contadores e snapshot de cada slot |
| `open_isolated_game_window` | **async** | Abre/foca janela destacada compartilhando o perfil do slot e encerra a instância embutida |
| `close_game_window` | sync | Fecha uma janela destacada pelo seu `label` |

## Referência de Benchmark Real (`pokeidle.io`)

Medições coletadas no executável release (`idle-hub.exe`, janelas de 5s, perfil `shared-main` com conta real logada em `https://pokeidle.io/app`, em 2026-12-11):

| Modo | CPU (1 núcleo) | Redução de CPU | RAM Windows (WS) | RAM Rust (`metrics.rs`) |
| --- | ---: | ---: | ---: | ---: |
| Normal (60 FPS, 1x1 visível) | 183,4% | baseline | 397,2 MB | 397,2 MB |
| Eco (~5 FPS, 1x1 visível) | 18,7% | -89,8% | 339,4 MB | 377,4 MB |
| Ultra Eco (~1 FPS, 1x1 visível) | 37,4% | -79,6% | 358,5 MB | 359,3 MB |
| Lista Eco (slot oculto) | 18,8% | -89,7% | 329,4 MB | 360,3 MB |
| Hibernado (`TrySuspend`) | 0,0% | -100,0% | 19,9 MB | 17,9 MB |
| Retomada (`Resume` → Eco) | 37,4% | -79,6% | 379,1 MB | 371,6 MB |

> **Observação:** em jogos com renderização pesada em canvas/DOM, a maior economia com o jogo ainda rodando ocorre já na passagem de `normal` para `eco` (~80–90% menos CPU); para zerar CPU e liberar ~95% da RAM de contas paradas, use **Hibernar**.
