/// Gera o script de inicialização do Eco Engine injetado em cada WebView de jogo.
/// Controla FPS via throttle de requestAnimationFrame, pausa animações/efeitos CSS pesados
/// e mantém o jogo ativo em segundo plano (Page Visibility) sem bloquear timers ou rede.
pub fn build_eco_init_script(initial_mode: &str) -> String {
    let safe_mode = match initial_mode {
        "eco" => "eco",
        "ultra-eco" => "ultra-eco",
        "hibernated" => "ultra-eco",
        _ => "normal",
    };

    format!(
        r#"(function() {{
  if (window.__IDLEHUB_ECO__) {{
    window.__IDLEHUB_ECO__.setMode('{safe_mode}');
    return;
  }}

  const origRAF = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
  const origCancelRAF = window.cancelAnimationFrame ? window.cancelAnimationFrame.bind(window) : null;

  let currentMode = '{safe_mode}';
  let targetIntervalMs = 0;
  let nextVirtualId = 1;
  const pendingTimers = new Map();
  const pendingRafs = new Map();

  function getIntervalForMode(mode) {{
    if (mode === 'ultra-eco') return 1000;
    if (mode === 'eco') return 200;
    return 0;
  }}

  function ensureStyleElement() {{
    const id = '__idlehub_eco_style';
    let el = document.getElementById(id);
    if (!el && (document.head || document.documentElement)) {{
      el = document.createElement('style');
      el.id = id;
      (document.head || document.documentElement).appendChild(el);
    }}
    return el;
  }}

  function applyEcoCss(mode) {{
    const el = ensureStyleElement();
    if (!el) return;
    if (mode === 'normal') {{
      el.textContent = '';
      if (document.documentElement) {{
        document.documentElement.removeAttribute('data-idlehub-power');
      }}
      return;
    }}

    if (document.documentElement) {{
      document.documentElement.setAttribute('data-idlehub-power', mode);
    }}

    if (mode === 'eco') {{
      el.textContent = `
        *, *::before, *::after {{
          animation-duration: 0.001ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.001ms !important;
          scroll-behavior: auto !important;
        }}
        * {{
          backdrop-filter: none !important;
        }}
      `;
    }} else if (mode === 'ultra-eco') {{
      el.textContent = `
        *, *::before, *::after {{
          animation-play-state: paused !important;
          animation-duration: 0.001ms !important;
          transition: none !important;
          scroll-behavior: auto !important;
          backdrop-filter: none !important;
          box-shadow: none !important;
          text-shadow: none !important;
        }}
        video {{
          opacity: 0.15 !important;
        }}
      `;
      try {{
        document.querySelectorAll('video').forEach(function(v) {{
          if (!v.paused) v.pause();
        }});
      }} catch (_e) {{}}
    }}
  }}

  // Mantém a aba reportada como visível para que jogos idle não pausem o auto-battle
  // quando o slot fica no Modo Lista ou em segundo plano.
  try {{
    Object.defineProperty(document, 'hidden', {{
      configurable: true,
      get: function() {{ return false; }}
    }});
    Object.defineProperty(document, 'visibilityState', {{
      configurable: true,
      get: function() {{ return 'visible'; }}
    }});
  }} catch (_e) {{}}

  if (origRAF && origCancelRAF) {{
    window.requestAnimationFrame = function(callback) {{
      if (targetIntervalMs <= 0) {{
        return origRAF(callback);
      }}
      const vid = nextVirtualId++;
      const timerId = window.setTimeout(function() {{
        pendingTimers.delete(vid);
        const realId = origRAF(function(ts) {{
          pendingRafs.delete(vid);
          callback(ts);
        }});
        pendingRafs.set(vid, realId);
      }}, targetIntervalMs);
      pendingTimers.set(vid, timerId);
      return vid;
    }};

    window.cancelAnimationFrame = function(id) {{
      if (pendingTimers.has(id)) {{
        window.clearTimeout(pendingTimers.get(id));
        pendingTimers.delete(id);
        return;
      }}
      if (pendingRafs.has(id)) {{
        origCancelRAF(pendingRafs.get(id));
        pendingRafs.delete(id);
        return;
      }}
      origCancelRAF(id);
    }};
  }}

  function setMode(mode) {{
    const normalized = (mode === 'eco' || mode === 'ultra-eco') ? mode : 'normal';
    currentMode = normalized;
    targetIntervalMs = getIntervalForMode(normalized);
    if (document.readyState === 'loading') {{
      document.addEventListener('DOMContentLoaded', function() {{
        applyEcoCss(currentMode);
      }}, {{ once: true }});
    }} else {{
      applyEcoCss(currentMode);
    }}
  }}

  window.__IDLEHUB_ECO__ = {{
    setMode: setMode,
    getMode: function() {{ return currentMode; }}
  }};

  setMode('{safe_mode}');
}})();"#,
    )
}

pub fn build_eco_mode_update_script(mode: &str) -> String {
    let safe_mode = match mode {
        "eco" => "eco",
        "ultra-eco" => "ultra-eco",
        "hibernated" => "ultra-eco",
        _ => "normal",
    };
    format!(
        "if (window.__IDLEHUB_ECO__) {{ window.__IDLEHUB_ECO__.setMode('{safe_mode}'); }}"
    )
}
