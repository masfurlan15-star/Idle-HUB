mod eco;
mod metrics;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{
    webview::NewWindowResponse, AppHandle, LogicalPosition, LogicalSize, Manager, Rect, State,
    Webview, WebviewBuilder, WebviewUrl, WebviewWindowBuilder,
};

const EMBEDDED_BROWSER_ARGS: &str = "--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --js-flags=--max-old-space-size=256";

#[derive(Clone, Debug)]
struct EmbeddedSlotRecord {
    slot_id: String,
    label: String,
    profile_key: String,
    url: String,
    power_mode: String,
    effective_power_mode: String,
    muted: bool,
    zoom: f64,
    visible: bool,
    hibernated: bool,
    browser_pid: u32,
}

#[derive(Default)]
struct SlotRegistry {
    slots: Mutex<HashMap<String, EmbeddedSlotRecord>>,
    next_gen: Mutex<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopStatus {
    runtime: String,
    isolated_profiles_supported: bool,
    embedded_slots_supported: bool,
    open_game_windows: Vec<String>,
    connected_slots: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConnectSlotPayload {
    slot_id: String,
    game_id: String,
    account_id: String,
    url: String,
    isolation_mode: String,
    power_mode: String,
    muted: bool,
    zoom: f64,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    visible: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SlotBoundsSync {
    slot_id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    visible: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SlotRuntimeInfo {
    slot_id: String,
    label: String,
    profile_key: String,
    current_url: String,
    power_mode: String,
    effective_power_mode: String,
    muted: bool,
    zoom: f64,
    visible: bool,
    hibernated: bool,
    browser_pid: u32,
    ram_mb: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeMetricsResponse {
    total_ram_mb: f64,
    hub_ram_mb: f64,
    games_ram_mb: f64,
    active_count: usize,
    eco_count: usize,
    hibernated_count: usize,
    slots: Vec<SlotRuntimeInfo>,
}

fn sanitize_segment(input: &str) -> String {
    let cleaned: String = input
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "default".to_string()
    } else {
        cleaned
    }
}

fn parse_http_url(raw: &str) -> Result<tauri::Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("URL vazia.".to_string());
    }
    let normalized = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    let parsed = normalized
        .parse::<tauri::Url>()
        .map_err(|e| format!("URL inválida: {e}"))?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("Apenas URLs http/https são permitidas.".to_string());
    }
    Ok(parsed)
}

fn resolve_profile_dir(
    app: &AppHandle,
    isolation_mode: &str,
    game_id: &str,
    account_id: &str,
) -> Result<(String, PathBuf), String> {
    let base_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Falha ao localizar diretório de perfis: {e}"))?;

    let (profile_key, profile_dir) = if isolation_mode == "isolated" {
        let safe_game = sanitize_segment(game_id);
        let safe_account = sanitize_segment(account_id);
        let key = format!("isolated-{safe_game}-{safe_account}");
        let dir = base_dir.join("profiles").join("isolated").join(&key);
        (key, dir)
    } else {
        let key = "shared-main".to_string();
        let dir = base_dir.join("profiles").join("shared-main");
        (key, dir)
    };

    std::fs::create_dir_all(&profile_dir)
        .map_err(|e| format!("Falha ao criar diretório de perfil: {e}"))?;

    Ok((profile_key, profile_dir))
}

fn normalize_power_mode(mode: &str) -> String {
    match mode {
        "eco" | "ultra-eco" | "hibernated" => mode.to_string(),
        _ => "normal".to_string(),
    }
}

fn clamp_zoom(zoom: f64) -> f64 {
    if !zoom.is_finite() {
        return 1.0;
    }
    zoom.clamp(0.45, 1.5)
}

#[cfg(windows)]
fn apply_native_webview_controls(
    webview: &Webview,
    low_memory: bool,
    muted: bool,
    suspend: Option<bool>,
) {
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, ICoreWebView2_3, ICoreWebView2_8,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        },
        TrySuspendCompletedHandler,
    };
    use windows_core::Interface;

    let _ = webview.with_webview(move |platform| unsafe {
        let controller = platform.controller();
        let Ok(core) = controller.CoreWebView2() else {
            return;
        };

        if let Ok(wv8) = core.cast::<ICoreWebView2_8>() {
            let _ = wv8.SetIsMuted(muted);
        }

        if let Ok(wv19) = core.cast::<ICoreWebView2_19>() {
            let level = if low_memory {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            };
            let _ = wv19.SetMemoryUsageTargetLevel(level);
        }

        if let Some(should_suspend) = suspend {
            if let Ok(wv3) = core.cast::<ICoreWebView2_3>() {
                if should_suspend {
                    let handler = TrySuspendCompletedHandler::create(Box::new(|_hr, _ok| Ok(())));
                    let _ = wv3.TrySuspend(&handler);
                } else {
                    let _ = wv3.Resume();
                }
            }
        }
    });
}

#[cfg(not(windows))]
fn apply_native_webview_controls(
    _webview: &Webview,
    _low_memory: bool,
    _muted: bool,
    _suspend: Option<bool>,
) {
}

#[cfg(windows)]
fn read_browser_pid(webview: &Webview) -> u32 {
    use std::sync::mpsc::channel;
    let (tx, rx) = channel();
    let res = webview.with_webview(move |platform| unsafe {
        let mut pid: u32 = 0;
        if let Ok(core) = platform.controller().CoreWebView2() {
            let _ = core.BrowserProcessId(&mut pid);
        }
        let _ = tx.send(pid);
    });
    if res.is_err() {
        return 0;
    }
    rx.recv_timeout(std::time::Duration::from_millis(250))
        .unwrap_or(0)
}

#[cfg(not(windows))]
fn read_browser_pid(_webview: &Webview) -> u32 {
    0
}

fn apply_power_to_webview(
    webview: &Webview,
    effective_mode: &str,
    user_muted: bool,
    should_be_visible: bool,
    was_hibernated: bool,
) {
    let low_memory = effective_mode != "normal";
    let effective_muted = user_muted || effective_mode == "hibernated";

    if effective_mode == "hibernated" {
        let _ = webview.hide();
        let _ = webview.eval(eco::build_eco_mode_update_script("ultra-eco"));
        apply_native_webview_controls(webview, true, true, Some(true));
        return;
    }

    if was_hibernated {
        apply_native_webview_controls(webview, low_memory, effective_muted, Some(false));
    } else {
        apply_native_webview_controls(webview, low_memory, effective_muted, None);
    }

    let _ = webview.eval(eco::build_eco_mode_update_script(effective_mode));
    if should_be_visible {
        let _ = webview.show();
    } else {
        let _ = webview.hide();
    }
}

#[tauri::command]
fn get_desktop_status(app: AppHandle, registry: State<'_, SlotRegistry>) -> DesktopStatus {
    let open_game_windows = app
        .webview_windows()
        .keys()
        .filter(|label| label.starts_with("game-"))
        .cloned()
        .collect();

    let connected_slots = registry
        .slots
        .lock()
        .map(|map| map.keys().cloned().collect())
        .unwrap_or_default();

    DesktopStatus {
        runtime: "tauri-v2-webview2".to_string(),
        isolated_profiles_supported: true,
        embedded_slots_supported: true,
        open_game_windows,
        connected_slots,
    }
}

#[tauri::command]
async fn connect_embedded_slot(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    payload: ConnectSlotPayload,
) -> Result<SlotRuntimeInfo, String> {
    let parsed_url = parse_http_url(&payload.url)?;
    let (profile_key, profile_dir) = resolve_profile_dir(
        &app,
        &payload.isolation_mode,
        &payload.game_id,
        &payload.account_id,
    )?;

    let safe_slot = sanitize_segment(&payload.slot_id);
    let power_mode = normalize_power_mode(&payload.power_mode);
    let zoom = clamp_zoom(payload.zoom);
    let safe_w = payload.width.max(120.0);
    let safe_h = payload.height.max(120.0);

    // Verifica se já existe registro para este slot e se precisa trocar de perfil
    let (existing_label, need_recreate, was_hibernated) = {
        let guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
        match guard.get(&payload.slot_id) {
            Some(existing) => (
                Some(existing.label.clone()),
                existing.profile_key != profile_key,
                existing.hibernated,
            ),
            None => (None, false, false),
        }
    };

    if need_recreate {
        if let Some(old_label) = existing_label.as_deref() {
            if let Some(old_wv) = app.get_webview(old_label) {
                let _ = old_wv.close();
            }
        }
        if let Ok(mut guard) = registry.slots.lock() {
            guard.remove(&payload.slot_id);
        }
    }

    let existing_wv = if !need_recreate {
        existing_label
            .as_deref()
            .and_then(|lbl| app.get_webview(lbl))
    } else {
        None
    };

    let (label, webview) = if let Some(wv) = existing_wv {
        let lbl = existing_label.unwrap_or_else(|| format!("slot-{safe_slot}"));
        let current_url = wv.url().map(|u| u.to_string()).unwrap_or_default();
        if current_url != parsed_url.as_str() {
            let _ = wv.navigate(parsed_url.clone());
        }
        let _ = wv.set_bounds(Rect {
            position: LogicalPosition::new(payload.x, payload.y).into(),
            size: LogicalSize::new(safe_w, safe_h).into(),
        });
        (lbl, wv)
    } else {
        let gen = {
            let mut gen_guard = registry
                .next_gen
                .lock()
                .map_err(|_| "Falha no lock de geração de slots")?;
            *gen_guard += 1;
            *gen_guard
        };
        let fresh_label = format!("slot-{safe_slot}-g{gen}");
        let main_window = app
            .get_window("main")
            .ok_or_else(|| "Janela principal não encontrada.".to_string())?;

        let builder = WebviewBuilder::new(&fresh_label, WebviewUrl::External(parsed_url.clone()))
            .data_directory(profile_dir)
            .additional_browser_args(EMBEDDED_BROWSER_ARGS)
            .initialization_script(eco::build_eco_init_script(&power_mode))
            .on_new_window(|_url, _features| NewWindowResponse::Allow);

        let wv = main_window
            .add_child(
                builder,
                LogicalPosition::new(payload.x, payload.y),
                LogicalSize::new(safe_w, safe_h),
            )
            .map_err(|e| format!("Falha ao embutir navegador no slot: {e}"))?;
        (fresh_label, wv)
    };

    let _ = webview.set_zoom(zoom);
    let should_show = payload.visible && power_mode != "hibernated";
    let resume_from_hibernation = !need_recreate && was_hibernated && power_mode != "hibernated";
    apply_power_to_webview(
        &webview,
        &power_mode,
        payload.muted,
        should_show,
        resume_from_hibernation,
    );

    let browser_pid = read_browser_pid(&webview);
    let record = EmbeddedSlotRecord {
        slot_id: payload.slot_id.clone(),
        label: label.clone(),
        profile_key: profile_key.clone(),
        url: parsed_url.to_string(),
        power_mode: power_mode.clone(),
        effective_power_mode: power_mode.clone(),
        muted: payload.muted,
        zoom,
        visible: should_show,
        hibernated: power_mode == "hibernated",
        browser_pid,
    };

    if let Ok(mut guard) = registry.slots.lock() {
        guard.insert(payload.slot_id.clone(), record.clone());
    }

    Ok(SlotRuntimeInfo {
        slot_id: record.slot_id,
        label: record.label,
        profile_key: record.profile_key,
        current_url: record.url,
        power_mode: record.power_mode,
        effective_power_mode: record.effective_power_mode,
        muted: record.muted,
        zoom: record.zoom,
        visible: record.visible,
        hibernated: record.hibernated,
        browser_pid: record.browser_pid,
        ram_mb: 0.0,
    })
}

#[tauri::command]
fn sync_embedded_slots(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    items: Vec<SlotBoundsSync>,
    auto_eco_hidden: bool,
) -> Result<(), String> {
    let items_map: HashMap<String, SlotBoundsSync> = items
        .into_iter()
        .map(|item| (item.slot_id.clone(), item))
        .collect();

    let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;

    for (slot_id, rec) in guard.iter_mut() {
        let Some(wv) = app.get_webview(&rec.label) else {
            continue;
        };

        if let Some(sync) = items_map.get(slot_id) {
            let can_show = sync.visible
                && !rec.hibernated
                && sync.width >= 60.0
                && sync.height >= 60.0;

            if can_show {
                let _ = wv.set_bounds(Rect {
                    position: LogicalPosition::new(sync.x, sync.y).into(),
                    size: LogicalSize::new(sync.width, sync.height).into(),
                });
                if !rec.visible {
                    let _ = wv.show();
                    rec.visible = true;
                }
                if rec.effective_power_mode != rec.power_mode {
                    apply_power_to_webview(&wv, &rec.power_mode, rec.muted, true, false);
                    rec.effective_power_mode = rec.power_mode.clone();
                }
            } else {
                if rec.visible {
                    let _ = wv.hide();
                    rec.visible = false;
                }
                if auto_eco_hidden && !rec.hibernated && rec.effective_power_mode == "normal" {
                    apply_power_to_webview(&wv, "eco", rec.muted, false, false);
                    rec.effective_power_mode = "eco".to_string();
                } else if !auto_eco_hidden
                    && !rec.hibernated
                    && rec.effective_power_mode != rec.power_mode
                {
                    apply_power_to_webview(&wv, &rec.power_mode, rec.muted, false, false);
                    rec.effective_power_mode = rec.power_mode.clone();
                }
            }
        } else {
            if rec.visible {
                let _ = wv.hide();
                rec.visible = false;
            }
            if auto_eco_hidden && !rec.hibernated && rec.effective_power_mode == "normal" {
                apply_power_to_webview(&wv, "eco", rec.muted, false, false);
                rec.effective_power_mode = "eco".to_string();
            } else if !auto_eco_hidden
                && !rec.hibernated
                && rec.effective_power_mode != rec.power_mode
            {
                apply_power_to_webview(&wv, &rec.power_mode, rec.muted, false, false);
                rec.effective_power_mode = rec.power_mode.clone();
            }
        }
    }

    Ok(())
}

#[tauri::command]
fn hide_all_embedded_slots(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    auto_eco_hidden: bool,
) -> Result<(), String> {
    let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
    for rec in guard.values_mut() {
        if let Some(wv) = app.get_webview(&rec.label) {
            if rec.visible {
                let _ = wv.hide();
                rec.visible = false;
            }
            if auto_eco_hidden && !rec.hibernated && rec.effective_power_mode == "normal" {
                apply_power_to_webview(&wv, "eco", rec.muted, false, false);
                rec.effective_power_mode = "eco".to_string();
            } else if !auto_eco_hidden
                && !rec.hibernated
                && rec.effective_power_mode != rec.power_mode
            {
                apply_power_to_webview(&wv, &rec.power_mode, rec.muted, false, false);
                rec.effective_power_mode = rec.power_mode.clone();
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn navigate_embedded_slot(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    slot_id: String,
    url: String,
) -> Result<String, String> {
    let parsed = parse_http_url(&url)?;
    let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
    let rec = guard
        .get_mut(&slot_id)
        .ok_or_else(|| "Slot não está conectado.".to_string())?;
    let wv = app
        .get_webview(&rec.label)
        .ok_or_else(|| "Instância do navegador não encontrada.".to_string())?;

    if rec.hibernated {
        apply_power_to_webview(&wv, "eco", rec.muted, rec.visible, true);
        rec.hibernated = false;
        rec.power_mode = "eco".to_string();
        rec.effective_power_mode = "eco".to_string();
    }

    wv.navigate(parsed.clone())
        .map_err(|e| format!("Erro ao navegar: {e}"))?;
    rec.url = parsed.to_string();
    Ok(rec.url.clone())
}

#[tauri::command]
fn slot_browser_action(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    slot_id: String,
    action: String,
) -> Result<(), String> {
    let guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
    let rec = guard
        .get(&slot_id)
        .ok_or_else(|| "Slot não está conectado.".to_string())?;
    let wv = app
        .get_webview(&rec.label)
        .ok_or_else(|| "Instância do navegador não encontrada.".to_string())?;

    match action.as_str() {
        "back" => wv.eval("window.history.back();").map_err(|e| e.to_string())?,
        "forward" => wv.eval("window.history.forward();").map_err(|e| e.to_string())?,
        "reload" => wv.reload().map_err(|e| e.to_string())?,
        "stop" => wv.eval("window.stop();").map_err(|e| e.to_string())?,
        _ => return Err("Ação de navegador desconhecida.".to_string()),
    }
    Ok(())
}

#[tauri::command]
fn set_slot_power_mode(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    slot_id: String,
    power_mode: String,
    should_show: bool,
    muted: Option<bool>,
) -> Result<(), String> {
    let normalized = normalize_power_mode(&power_mode);
    let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
    let Some(rec) = guard.get_mut(&slot_id) else {
        return Ok(());
    };
    let Some(wv) = app.get_webview(&rec.label) else {
        return Ok(());
    };

    if let Some(next_muted) = muted {
        rec.muted = next_muted;
    }

    let was_hibernated = rec.hibernated;
    let next_visible = should_show && normalized != "hibernated";
    apply_power_to_webview(&wv, &normalized, rec.muted, next_visible, was_hibernated);

    rec.power_mode = normalized.clone();
    rec.effective_power_mode = normalized.clone();
    rec.hibernated = normalized == "hibernated";
    rec.visible = next_visible;
    Ok(())
}

#[tauri::command]
fn set_slot_audio_mute(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    slot_id: String,
    muted: bool,
) -> Result<(), String> {
    let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
    let Some(rec) = guard.get_mut(&slot_id) else {
        return Ok(());
    };
    rec.muted = muted;
    if let Some(wv) = app.get_webview(&rec.label) {
        let low_mem = rec.effective_power_mode != "normal";
        let effective_muted = muted || rec.hibernated;
        apply_native_webview_controls(&wv, low_mem, effective_muted, None);
    }
    Ok(())
}

#[tauri::command]
fn set_slot_zoom(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    slot_id: String,
    zoom: f64,
) -> Result<(), String> {
    let clamped = clamp_zoom(zoom);
    let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
    let Some(rec) = guard.get_mut(&slot_id) else {
        return Ok(());
    };
    rec.zoom = clamped;
    if let Some(wv) = app.get_webview(&rec.label) {
        wv.set_zoom(clamped)
            .map_err(|e| format!("Falha ao ajustar zoom: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn disconnect_embedded_slot(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    slot_id: String,
) -> Result<bool, String> {
    let removed = {
        let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
        guard.remove(&slot_id)
    };

    if let Some(rec) = removed {
        if let Some(wv) = app.get_webview(&rec.label) {
            let _ = wv.close();
        }
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
async fn get_runtime_metrics(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
) -> Result<RuntimeMetricsResponse, String> {
    // Coleta labels sem segurar mutex durante leitura de PID / medição de memória
    let tracked: Vec<(String, String, u32)> = {
        let guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
        guard
            .iter()
            .map(|(slot_id, rec)| (slot_id.clone(), rec.label.clone(), rec.browser_pid))
            .collect()
    };

    let mut refreshed_urls: HashMap<String, String> = HashMap::new();
    let mut refreshed_pids: HashMap<String, u32> = HashMap::new();
    let mut stale_ids: Vec<String> = Vec::new();
    let mut pids: Vec<u32> = Vec::new();

    for (slot_id, label, cached_pid) in tracked {
        if let Some(wv) = app.get_webview(&label) {
            if let Ok(live_url) = wv.url() {
                refreshed_urls.insert(slot_id.clone(), live_url.to_string());
            }
            let pid = if cached_pid == 0 {
                read_browser_pid(&wv)
            } else {
                cached_pid
            };
            if pid > 0 {
                refreshed_pids.insert(slot_id, pid);
                pids.push(pid);
            }
        } else {
            stale_ids.push(slot_id);
        }
    }

    let snapshot = metrics::measure_memory(&pids);

    let mut guard = registry.slots.lock().map_err(|_| "Falha no lock de slots")?;
    for stale in stale_ids {
        guard.remove(&stale);
    }
    for (slot_id, rec) in guard.iter_mut() {
        if let Some(url) = refreshed_urls.get(slot_id) {
            rec.url = url.clone();
        }
        if let Some(&pid) = refreshed_pids.get(slot_id) {
            rec.browser_pid = pid;
        }
    }

    // Divide a RAM do processo compartilhado proporcionalmente só para exibição por slot
    let mut pid_counts: HashMap<u32, usize> = HashMap::new();
    for rec in guard.values() {
        if rec.browser_pid > 0 {
            *pid_counts.entry(rec.browser_pid).or_insert(0) += 1;
        }
    }

    let mut slots = Vec::with_capacity(guard.len());
    let mut eco_count = 0usize;
    let mut hibernated_count = 0usize;

    for rec in guard.values() {
        if rec.hibernated {
            hibernated_count += 1;
        } else if rec.effective_power_mode == "eco" || rec.effective_power_mode == "ultra-eco" {
            eco_count += 1;
        }
        let shared_div = pid_counts.get(&rec.browser_pid).copied().unwrap_or(1).max(1) as f64;
        let raw_ram = snapshot
            .ram_by_browser_pid
            .get(&rec.browser_pid)
            .copied()
            .unwrap_or(0.0);
        let slot_ram = ((raw_ram / shared_div) * 10.0).round() / 10.0;

        slots.push(SlotRuntimeInfo {
            slot_id: rec.slot_id.clone(),
            label: rec.label.clone(),
            profile_key: rec.profile_key.clone(),
            current_url: rec.url.clone(),
            power_mode: rec.power_mode.clone(),
            effective_power_mode: rec.effective_power_mode.clone(),
            muted: rec.muted,
            zoom: rec.zoom,
            visible: rec.visible,
            hibernated: rec.hibernated,
            browser_pid: rec.browser_pid,
            ram_mb: slot_ram,
        });
    }

    Ok(RuntimeMetricsResponse {
        total_ram_mb: snapshot.total_ram_mb,
        hub_ram_mb: snapshot.hub_ram_mb,
        games_ram_mb: snapshot.games_ram_mb,
        active_count: slots.len(),
        eco_count,
        hibernated_count,
        slots,
    })
}

#[tauri::command]
async fn open_isolated_game_window(
    app: AppHandle,
    registry: State<'_, SlotRegistry>,
    game_id: String,
    account_id: String,
    title: String,
    url: String,
    isolation_mode: Option<String>,
    slot_id: Option<String>,
) -> Result<String, String> {
    let parsed = parse_http_url(&url)?;
    let mode = isolation_mode.unwrap_or_else(|| "isolated".to_string());
    let (_, profile_dir) = resolve_profile_dir(&app, &mode, &game_id, &account_id)?;

    // Se veio de um slot embutido, fecha a instância embutida para evitar conflito de sessão
    if let Some(sid) = slot_id {
        if let Ok(mut guard) = registry.slots.lock() {
            if let Some(rec) = guard.remove(&sid) {
                if let Some(wv) = app.get_webview(&rec.label) {
                    let _ = wv.close();
                }
            }
        }
    }

    let safe_game = sanitize_segment(&game_id);
    let safe_account = sanitize_segment(&account_id);
    let label = format!("game-{safe_game}-{safe_account}");

    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(label);
    }

    WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(parsed))
        .title(&title)
        .inner_size(1220.0, 800.0)
        .data_directory(profile_dir)
        .additional_browser_args(EMBEDDED_BROWSER_ARGS)
        .on_new_window(|_url, _features| NewWindowResponse::Allow)
        .build()
        .map_err(|e| format!("Erro ao abrir janela isolada do jogo: {e}"))?;

    Ok(label)
}

#[tauri::command]
fn close_game_window(app: AppHandle, label: String) -> Result<bool, String> {
    if let Some(window) = app.get_webview_window(&label) {
        window
            .close()
            .map_err(|e| format!("Erro ao fechar janela: {e}"))?;
        return Ok(true);
    }
    Ok(false)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(SlotRegistry::default())
        .invoke_handler(tauri::generate_handler![
            get_desktop_status,
            connect_embedded_slot,
            sync_embedded_slots,
            hide_all_embedded_slots,
            navigate_embedded_slot,
            slot_browser_action,
            set_slot_power_mode,
            set_slot_audio_mute,
            set_slot_zoom,
            disconnect_embedded_slot,
            get_runtime_metrics,
            open_isolated_game_window,
            close_game_window
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao iniciar o shell desktop do Idle HUB");
}
