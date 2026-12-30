import { useState, useEffect, useCallback } from "react";
import { dockGap, fillDefaultLook } from "../defaultLook";
import { parseCcLayout, parseHiddenPanels, parsePanelOrder, type CcLayout, type PanelId } from "../panelOrder";
import { invoke } from "@tauri-apps/api/core";
import { listen, emit } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import type { UpdateCheckResult } from "../updater";
import { readArray } from "../stored";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { hexToHsl, DEFAULT_ACCENT_COLOR, STYLE_OPACITY, type ThemePreset } from "../theme";
import { DEFAULT_DUAL_CLOCK_ZONE } from "../dualClock";
import { parseNotchDateFormat, parseNotchDatePosition, type NotchDateFormat, type NotchDatePosition } from "../notchDate";
import type { WidgetConfig, MonitorInfo, MonitorMode } from "./types";

const waiting = new Map<string, ReturnType<typeof setTimeout>>();

function saveSetting(key: string, value: string) {
  clearTimeout(waiting.get(key));
  waiting.delete(key);
  localStorage.setItem(key, value);
  invoke("save_setting", { key, value }).catch(console.error);
}

/** For sliders and colour pickers: each save rewrites the whole settings file, so five times a second is enough. */
function saveDragged(key: string, value: string) {
  localStorage.setItem(key, value);
  if (!waiting.has(key)) waiting.set(key, setTimeout(() => saveSetting(key, localStorage.getItem(key) ?? value), 200));
}

function readBool(val: string | null): boolean {
  return val === "true";
}

export const DOCK_MENU_IDS = ["calendar", "settings", "taskmgr", "restart", "clearicons", "quit"];

function parseMenuItems(val: unknown): string[] {
  try {
    const parsed = typeof val === "string" ? JSON.parse(val) : val;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => DOCK_MENU_IDS.includes(id)) : DOCK_MENU_IDS;
  } catch {
    return DOCK_MENU_IDS;
  }
}

export interface HiddenDockApp { id: string; name: string }

function parseHiddenApps(val: unknown): HiddenDockApp[] {
  try {
    const parsed = typeof val === "string" ? JSON.parse(val) : val;
    return Array.isArray(parsed)
      ? parsed.filter((h): h is HiddenDockApp => !!h && typeof h.id === "string" && typeof h.name === "string")
      : [];
  } catch {
    return [];
  }
}

function parseDrives(val: string | null): string[] {
  try {
    const parsed = JSON.parse(val ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === "string") : [];
  } catch {
    return [];
  }
}

export function useSettings() {
  const [autostart, setAutostart] = useState(false);
  const [weatherEnabled, setWeatherEnabled] = useState(true);
  const [calendarEnabled, setCalendarEnabled] = useState(true);
  const [timerEnabled, setTimerEnabled] = useState(true);
  const [timerSoundEnabled, setTimerSoundEnabled] = useState(true);
  const [notchTimerProgress, setNotchTimerProgress] = useState(
    () => localStorage.getItem("portik-notch-timer-progress") !== "false"
  );
  const [stopwatchEnabled, setStopwatchEnabled] = useState(true);
  const [dualClockEnabled, setDualClockEnabled] = useState(
    () => localStorage.getItem("portik-dual-clock-enabled") === "true"
  );
  const [dateEnabled, setDateEnabled] = useState(
    () => localStorage.getItem("portik-notch-date-enabled") === "true"
  );
  const [dateFormat, setDateFormat] = useState<NotchDateFormat>(
    () => parseNotchDateFormat(localStorage.getItem("portik-notch-date-format"))
  );
  const [datePosition, setDatePosition] = useState<NotchDatePosition>(
    () => parseNotchDatePosition(localStorage.getItem("portik-notch-date-position"))
  );
  const [dualClockZone, setDualClockZone] = useState(
    () => localStorage.getItem("portik-dual-clock-zone") || DEFAULT_DUAL_CLOCK_ZONE
  );
  const [dualClockLabel, setDualClockLabel] = useState(
    () => localStorage.getItem("portik-dual-clock-label") || DEFAULT_DUAL_CLOCK_ZONE
  );
  const [musicModeEnabled, setMusicModeEnabled] = useState(true);
  const [musicCompactNotch, setMusicCompactNotch] = useState(true);
  const [agentApi, setAgentApi] = useState(() => localStorage.getItem("portik-agent-api") === "true");
  const [notchScrollVolume, setNotchScrollVolume] = useState(
    () => localStorage.getItem("portik-notch-scroll-volume") === "true"
  );
  const [rememberMode, setRememberMode] = useState(
    () => localStorage.getItem("portik-notch-remember-mode") === "true"
  );
  const [shelfPersist, setShelfPersist] = useState(
    () => localStorage.getItem("portik-shelf-persist") === "true"
  );
  const [volumeOverlayEnabled, setVolumeOverlayEnabled] = useState(true);
  const [volumeEdgeEnabled, setVolumeEdgeEnabled] = useState(
    () => localStorage.getItem("portik-volume-edge-enabled") !== "false"
  );
  const [brightnessOverlayEnabled, setBrightnessOverlayEnabled] = useState(
    () => localStorage.getItem("portik-brightness-overlay-enabled") !== "false"
  );
  const [brightnessEdgeEnabled, setBrightnessEdgeEnabled] = useState(
    () => localStorage.getItem("portik-brightness-edge-enabled") !== "false"
  );
  const [mediaAmbienceEnabled, setMediaAmbienceEnabled] = useState(false);
  const [mediaCompactGlowEnabled, setMediaCompactGlowEnabled] = useState(true);
  const [mediaArtworkThemeEnabled, setMediaArtworkThemeEnabled] = useState(
    () => localStorage.getItem("portik-media-artwork-theme") === "true"
  );
  const [mediaLayout, setMediaLayout] = useState<"classic" | "compact">(
    () => (localStorage.getItem("portik-media-layout") as "classic" | "compact") || "classic"
  );
  const [cornersEnabled, setCornersEnabled] = useState(
    () => localStorage.getItem("portik-corners-enabled") === "true"
  );
  const [showUpdateIndicator, setShowUpdateIndicator] = useState(
    () => localStorage.getItem("portik-show-update-indicator") !== "false"
  );
  const [timeFormat24h, setTimeFormat24h] = useState(
    () => localStorage.getItem("portik-time-format-24h") === "true"
  );
  const [legacyMode, setLegacyMode] = useState(
    () => localStorage.getItem("portik-legacy-mode") === "true"
  );
  const [ramSaver, setRamSaver] = useState(
    () => localStorage.getItem("portik-ram-saver") === "true"
  );
  const [ramUltra, setRamUltra] = useState(
    () => localStorage.getItem("portik-ram-ultra") === "true"
  );
  const [tempUnitFahrenheit, setTempUnitFahrenheit] = useState(false);
  const [cityName, setCityName] = useState("");
  const [cityQuery, setCityQuery] = useState("");
  const [citySearchResults, setCitySearchResults] = useState<
    Array<{ name: string; country: string; latitude: number; longitude: number }>
  >([]);
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [statusWidgets, setStatusWidgets] = useState<WidgetConfig>({
    left: ["weather"],
    right: ["battery"],
  });
  const [dockEnabled, setDockEnabled] = useState(true);
  const [dockPreviewEnabled, setDockPreviewEnabled] = useState(true);
  const [dockAttentionEnabled, setDockAttentionEnabled] = useState(true);
  const [dockConsoleWindows, setDockConsoleWindows] = useState(() => localStorage.getItem("portik-dock-console-windows") === "true");
  const [dockSearchEnabled, setDockSearchEnabled] = useState(true);
  const [dockSearchProvider, setDockSearchProvider] = useState(
    () => localStorage.getItem("portik-dock-search-provider") || "windows"
  );
  const [dockSearchShortcut, setDockSearchShortcut] = useState(
    () => localStorage.getItem("portik-dock-search-shortcut") || ""
  );
  const [dockCalendarEnabled, setDockCalendarEnabled] = useState(true);
  const [dockTray, setDockTray] = useState(
    () => localStorage.getItem("portik-dock-tray-enabled") !== "false"
  );
  const [dockShowDesktop, setDockShowDesktop] = useState(
    () => localStorage.getItem("portik-dock-show-desktop-corner") === "true"
  );
  const [panelControlCenter, setPanelControlCenter] = useState(
    () => localStorage.getItem("portik-panel-control-center-enabled") !== "false"
  );
  const [hiddenPanels, setHiddenPanels] = useState<PanelId[]>(() => parseHiddenPanels(localStorage.getItem("portik-panels-hidden")));
  const [panelOrder, setPanelOrder] = useState<PanelId[] | null>(
    () => parsePanelOrder(localStorage.getItem("portik-panel-order"))
  );
  const [ccLayout, setCcLayout] = useState<CcLayout>(
    () => parseCcLayout(localStorage.getItem("portik-cc-layout"))
  );
  const [panelStatus, setPanelStatus] = useState(
    () => localStorage.getItem("portik-panel-status-enabled") !== "false"
  );
  const [panelShelf, setPanelShelf] = useState(
    () => localStorage.getItem("portik-panel-shelf-enabled") !== "false"
  );
  const [dockTaskView, setDockTaskView] = useState(
    () => localStorage.getItem("portik-dock-taskview-enabled") === "true"
  );
  const [dockRecycle, setDockRecycle] = useState(
    () => localStorage.getItem("portik-dock-recycle-enabled") === "true"
  );
  const [dockMenuItems, setDockMenuItems] = useState<string[]>(() => parseMenuItems(localStorage.getItem("portik-dock-menu-items")));
  const [dockIndicator, setDockIndicator] = useState(() => localStorage.getItem("portik-dock-indicator") ?? "bar");
  const [panelScrollDirection, setPanelScrollDirection] = useState(() => localStorage.getItem("portik-notch-scroll-direction") ?? "down");
  const [weekStart, setWeekStart] = useState(() => localStorage.getItem("portik-week-start") ?? "auto");
  const [dockDrives, setDockDrives] = useState<string[]>(() => parseDrives(localStorage.getItem("portik-dock-drives")));
  const [hiddenDockApps, setHiddenDockApps] = useState<HiddenDockApp[]>(() => parseHiddenApps(localStorage.getItem("portik-dock-hidden-apps")));
  const [dockIconOnly, setDockIconOnly] = useState(
    () => localStorage.getItem("portik-dock-icons-bare") === "true"
  );
  const [startIcon, setStartIcon] = useState(
    () => localStorage.getItem("portik-start-icon") || "default"
  );
  const [notchEnabled, setNotchEnabled] = useState(
    () => localStorage.getItem("portik-notch-enabled") !== "false"
  );
  const [dockAdaptive, setDockAdaptive] = useState(
    () => localStorage.getItem("portik-dock-adaptive") === "true"
  );
  const [dockFloatGap, setDockFloatGap] = useState(
    () => String(dockGap(localStorage.getItem("portik-dock-float-gap")))
  );
  const [dockWinNumberEnabled, setDockWinNumberEnabled] = useState(
    () => localStorage.getItem("portik-dock-win-number-enabled") !== "false"
  );
  const [dockMixedReorder, setDockMixedReorder] = useState(
    () => localStorage.getItem("portik-dock-mixed-reorder") === "true"
  );
  const [dockMode, setDockMode] = useState(() => {
    const raw = localStorage.getItem("portik-dock-mode") || "smart";
    return raw === "auto-hide" ? "smart" : raw;
  });
  const [notchMode, setNotchMode] = useState("fixed");
  const [dockMonitorMode, setDockMonitorMode] = useState<MonitorMode>(
    () => (localStorage.getItem("portik-dock-monitor-mode") as MonitorMode) || "primary"
  );
  const [dockMonitorId, setDockMonitorId] = useState(
    () => localStorage.getItem("portik-dock-monitor-id") || ""
  );
  const [notchMonitorMode, setNotchMonitorMode] = useState<MonitorMode>(
    () => (localStorage.getItem("portik-notch-monitor-mode") as MonitorMode) || "primary"
  );
  const [notchMonitorId, setNotchMonitorId] = useState(
    () => localStorage.getItem("portik-notch-monitor-id") || ""
  );
  const [dockModeByMonitor, setDockModeByMonitor] = useState<Record<string, string>>({});
  const [notchModeByMonitor, setNotchModeByMonitor] = useState<Record<string, string>>({});
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [lowBatteryThreshold, setLowBatteryThreshold] = useState(20);
  const [hasBattery, setHasBattery] = useState(() => localStorage.getItem("portik-has-battery") !== "false");
  const [updateStatus, setUpdateStatus] = useState<
    "idle" | "checking" | "available" | "uptodate" | "error" | "installerror" | "downloading" | "installing"
  >("idle");
  const [updateVersion, setUpdateVersion] = useState("");
  const [appVersion, setAppVersion] = useState("");
  const [autoUpdate, setAutoUpdate] = useState(
    () => localStorage.getItem("portik-auto-update") === "true"
  );
  const [prereleaseChannel, setPrereleaseChannel] = useState(
    () => localStorage.getItem("portik-update-channel") === "prerelease"
  );
  const [scale, setScale] = useState(
    () => parseFloat(localStorage.getItem("portik-scale") || "1.0")
  );
  const [themeMode, setThemeMode] = useState(
    () => localStorage.getItem("portik-theme-mode") || "dark"
  );
  const [themeColor, setThemeColor] = useState(
    () => localStorage.getItem("portik-theme-color") || "#007aff"
  );
  const [themeOpacity, setThemeOpacity] = useState(() => {
    const val = localStorage.getItem("portik-theme-opacity");
    return val !== null ? parseFloat(val) : 0.8;
  });
  const [themeSaturation, setThemeSaturation] = useState(() => {
    const val = localStorage.getItem("portik-theme-saturation");
    return val !== null ? parseFloat(val) : 0.5;
  });
  const [themeBrightness, setThemeBrightness] = useState(() => {
    const val = localStorage.getItem("portik-theme-brightness");
    return val !== null ? parseFloat(val) : 0.15;
  });
  const [themeStyle, setThemeStyle] = useState(() => localStorage.getItem("portik-theme-style") || "solid");
  const [themeAccent, setThemeAccent] = useState(() => localStorage.getItem("portik-theme-accent") || "mono");
  const [themeAccentColor, setThemeAccentColor] = useState(
    () => localStorage.getItem("portik-theme-accent-color") || DEFAULT_ACCENT_COLOR
  );
  const [exportStatus, setExportStatus] = useState<"idle" | "exporting" | "success" | "error">("idle");
  const [importStatus, setImportStatus] = useState<"idle" | "importing" | "success" | "error">("idle");
  const [resetStatus, setResetStatus] = useState<"idle" | "confirm" | "resetting">("idle");
  const [uninstallStatus, setUninstallStatus] = useState<"idle" | "confirm" | "uninstalling" | "error">("idle");
  const [uninstallError, setUninstallError] = useState("");

  // ── Load all settings from backend + localStorage ──
  const loadAllSettings = useCallback(async () => {
    try {
      const settings: Record<string, string> = await invoke("load_settings");
      const getVal = (key: string) => {
        const val = settings[key];
        if (val !== undefined && val !== null) return String(val);
        return localStorage.getItem(key);
      };

      const apply = <T>(val: string | null, setter: (v: T) => void, transform: (v: string) => T) => {
        if (val !== null) setter(transform(val));
      };

      apply(getVal("portik-weather-enabled"), setWeatherEnabled, readBool);
      apply(getVal("portik-calendar-enabled"), setCalendarEnabled, readBool);
      apply(getVal("portik-timer-enabled") ?? getVal("portik-calendar-enabled"), setTimerEnabled, readBool);
      apply(getVal("portik-timer-sound-enabled"), setTimerSoundEnabled, readBool);
      apply(getVal("portik-notch-timer-progress"), setNotchTimerProgress, readBool);
      apply(getVal("portik-stopwatch-enabled") ?? getVal("portik-calendar-enabled"), setStopwatchEnabled, readBool);
      apply(getVal("portik-dual-clock-enabled"), setDualClockEnabled, readBool);
      apply(getVal("portik-dual-clock-zone"), setDualClockZone, (v) => v);
      apply(getVal("portik-dual-clock-label"), setDualClockLabel, (v) => v);
      apply(getVal("portik-notch-date-enabled"), setDateEnabled, readBool);
      apply(getVal("portik-notch-date-format"), setDateFormat, parseNotchDateFormat);
      apply(getVal("portik-notch-date-position"), setDatePosition, parseNotchDatePosition);
      apply(getVal("portik-music-mode-enabled"), setMusicModeEnabled, readBool);
      apply(getVal("portik-music-compact-notch"), setMusicCompactNotch, readBool);
      apply(getVal("portik-notch-scroll-volume"), setNotchScrollVolume, (v) => v === "true");
      apply(getVal("portik-agent-api"), setAgentApi, (v) => v === "true");
      apply(getVal("portik-shelf-persist"), setShelfPersist, (v) => v === "true");
      apply(getVal("portik-notch-remember-mode"), setRememberMode, (v) => v === "true");
      apply(getVal("portik-volume-overlay-enabled"), setVolumeOverlayEnabled, readBool);
      apply(getVal("portik-brightness-overlay-enabled"), setBrightnessOverlayEnabled, readBool);
      apply(getVal("portik-media-ambience-enabled"), setMediaAmbienceEnabled, readBool);
      apply(getVal("portik-media-compact-glow-enabled"), setMediaCompactGlowEnabled, readBool);
      apply(getVal("portik-media-artwork-theme"), setMediaArtworkThemeEnabled, (v) => v === "true");
      apply(getVal("portik-corners-enabled"), setCornersEnabled, readBool);
      apply(getVal("portik-time-format-24h"), setTimeFormat24h, readBool);
      apply(getVal("portik-legacy-mode"), setLegacyMode, readBool);
      apply(getVal("portik-show-update-indicator"), setShowUpdateIndicator, readBool);
      apply(getVal("portik-ram-saver"), setRamSaver, (v) => v === "true");
      apply(getVal("portik-ram-ultra"), setRamUltra, readBool);
      apply(getVal("portik-auto-update"), setAutoUpdate, readBool);
      apply(getVal("portik-update-channel"), setPrereleaseChannel, (v) => v === "prerelease");
      apply(getVal("portik-volume-edge-enabled"), setVolumeEdgeEnabled, readBool);
      apply(getVal("portik-brightness-edge-enabled"), setBrightnessEdgeEnabled, readBool);
      apply(getVal("portik-dock-enabled"), setDockEnabled, readBool);
      apply(getVal("portik-dock-preview-enabled"), setDockPreviewEnabled, readBool);
      apply(getVal("portik-dock-attention-enabled"), setDockAttentionEnabled, (v) => v !== "false");
      apply(getVal("portik-dock-console-windows"), setDockConsoleWindows, readBool);
      apply(getVal("portik-dock-search-enabled"), setDockSearchEnabled, readBool);
      apply(getVal("portik-dock-search-provider"), setDockSearchProvider, (v) => v);
      apply(getVal("portik-dock-search-shortcut"), setDockSearchShortcut, (v) => v);
      apply(getVal("portik-dock-calendar-enabled"), setDockCalendarEnabled, readBool);
      apply(getVal("portik-dock-tray-enabled"), setDockTray, (v) => v !== "false");
      apply(getVal("portik-dock-taskview-enabled"), setDockTaskView, readBool);
      apply(getVal("portik-dock-show-desktop-corner"), setDockShowDesktop, readBool);
      apply(getVal("portik-panel-control-center-enabled"), setPanelControlCenter, (v) => v !== "false");
      apply(getVal("portik-panel-shelf-enabled"), setPanelShelf, (v) => v !== "false");
      apply(getVal("portik-panel-status-enabled"), setPanelStatus, (v) => v !== "false");
      apply(getVal("portik-panel-order"), setPanelOrder, (v) => parsePanelOrder(v));
      apply(getVal("portik-panels-hidden"), setHiddenPanels, parseHiddenPanels);
      apply(getVal("portik-cc-layout"), setCcLayout, (v) => parseCcLayout(v));
      apply(getVal("portik-dock-recycle-enabled"), setDockRecycle, readBool);
      apply(getVal("portik-week-start"), setWeekStart, (v) => v ?? "auto");
      apply(getVal("portik-notch-scroll-direction"), setPanelScrollDirection, (v) => v);
      apply(getVal("portik-dock-indicator"), setDockIndicator, (v) => v);
      apply(getVal("portik-dock-menu-items"), setDockMenuItems, parseMenuItems);
      apply(getVal("portik-dock-drives"), setDockDrives, parseDrives);
      apply(getVal("portik-dock-hidden-apps"), setHiddenDockApps, parseHiddenApps);
      apply(getVal("portik-dock-icons-bare"), setDockIconOnly, readBool);
      apply(getVal("portik-start-icon"), setStartIcon, (v) => v);
      apply(getVal("portik-dock-adaptive"), setDockAdaptive, readBool);
      apply(getVal("portik-notch-enabled"), setNotchEnabled, (v) => String(v) !== "false");
      apply(getVal("portik-dock-float-gap"), setDockFloatGap, (v) => String(dockGap(v)));
      apply(getVal("portik-dock-win-number-enabled"), setDockWinNumberEnabled, readBool);
      apply(getVal("portik-dock-mixed-reorder"), setDockMixedReorder, readBool);

      apply(getVal("portik-temp-unit"), setTempUnitFahrenheit, (v) => v === "fahrenheit");
      apply(getVal("portik-scale"), setScale, parseFloat);
      apply(getVal("portik-low-battery-threshold"), setLowBatteryThreshold, parseInt);

      apply(getVal("portik-notch-mode"), setNotchMode, (v) => (v === "auto-hide" ? "smart" : v));
      apply(getVal("portik-dock-mode"), setDockMode, (v) => (v === "auto-hide" ? "smart" : v));

      apply(getVal("portik-dock-monitor-mode"), setDockMonitorMode, (v) => v as MonitorMode);
      apply(getVal("portik-dock-monitor-id"), setDockMonitorId, (v) => v);
      apply(getVal("portik-notch-monitor-mode"), setNotchMonitorMode, (v) => v as MonitorMode);
      apply(getVal("portik-notch-monitor-id"), setNotchMonitorId, (v) => v);

      const dockByMonVal = getVal("portik-dock-mode-by-monitor");
      if (dockByMonVal) {
        try { setDockModeByMonitor(JSON.parse(dockByMonVal) ?? {}); } catch {}
      }
      const notchByMonVal = getVal("portik-notch-mode-by-monitor");
      if (notchByMonVal) {
        try { setNotchModeByMonitor(JSON.parse(notchByMonVal) ?? {}); } catch {}
      }

      const savedCity = getVal("portik-weather-city");
      if (savedCity) {
        setCityName(savedCity);
        setCityQuery(savedCity);
      }

      apply(getVal("portik-theme-mode"), setThemeMode, (v) => v);
      apply(getVal("portik-theme-color"), setThemeColor, (v) => v);
      apply(getVal("portik-theme-opacity"), setThemeOpacity, parseFloat);
      apply(getVal("portik-theme-saturation"), setThemeSaturation, parseFloat);
      apply(getVal("portik-theme-brightness"), setThemeBrightness, parseFloat);
      apply(getVal("portik-theme-style"), setThemeStyle, (v) => v);
      apply(getVal("portik-theme-accent"), setThemeAccent, (v) => v);
      apply(getVal("portik-theme-accent-color"), setThemeAccentColor, (v) => v);

      const widgetsVal = getVal("portik-status-widgets");
      if (widgetsVal) {
        try {
          const parsed = JSON.parse(widgetsVal);
          if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
            setStatusWidgets({ ...parsed, left: parsed.left.slice(0, 2), right: parsed.right.slice(0, 2) });
          }
        } catch {}
      }
    } catch (e) {
      console.error("Failed to load settings:", e);
    }
  }, []);

  // ── Initialize on mount ──
  useEffect(() => {
    loadAllSettings();

    invoke<boolean>("get_autostart")
      .then(setAutostart)
      .catch(() => {});

    getVersion()
      .then((ver) => setAppVersion(ver))
      .catch(() => setAppVersion(""));

    invoke<boolean>("has_battery").then((present) => {
      setHasBattery(present);
      localStorage.setItem("portik-has-battery", String(present));
    }).catch(() => {});

    checkForUpdates(false);
  }, []);

  useEffect(() => {
    const refreshMonitors = () => {
      invoke<MonitorInfo[]>("get_monitors").then(setMonitors).catch(() => {});
    };
    refreshMonitors();
    const unlisten = listen("monitors-changed", refreshMonitors);
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // ── Sync settings from other windows ──
  useSettingsSync({
    "portik-dock-mode": setDockMode,
    "portik-notch-mode": setNotchMode,
    "portik-dock-monitor-mode": (v) => setDockMonitorMode(v as MonitorMode),
    "portik-dock-monitor-id": setDockMonitorId,
    "portik-notch-monitor-mode": (v) => setNotchMonitorMode(v as MonitorMode),
    "portik-notch-monitor-id": setNotchMonitorId,
    "portik-dock-mode-by-monitor": (v) => { try { setDockModeByMonitor(JSON.parse(v) ?? {}); } catch {} },
    "portik-notch-mode-by-monitor": (v) => { try { setNotchModeByMonitor(JSON.parse(v) ?? {}); } catch {} },
    "portik-dock-enabled": setDockEnabled,
    "portik-dock-tray-enabled": (v) => setDockTray(v !== false && v !== "false"),
    "portik-dock-taskview-enabled": setDockTaskView,
    "portik-dock-show-desktop-corner": setDockShowDesktop,
    "portik-panel-control-center-enabled": (v) => setPanelControlCenter(v !== false && v !== "false"),
    "portik-panel-shelf-enabled": (v) => setPanelShelf(v !== false && v !== "false"),
    "portik-panel-status-enabled": (v) => setPanelStatus(v !== false && v !== "false"),
    "portik-panels-hidden": (v) => setHiddenPanels(parseHiddenPanels(v)),
    "portik-panel-order": (v) => setPanelOrder(parsePanelOrder(v === null ? null : String(v))),
    "portik-cc-layout": (v) => setCcLayout(parseCcLayout(v === null ? null : String(v))),
    "portik-dock-recycle-enabled": setDockRecycle,
    "portik-week-start": (v) => setWeekStart(String(v)),
    "portik-notch-scroll-direction": (v) => setPanelScrollDirection(String(v)),
    "portik-dock-indicator": (v) => setDockIndicator(String(v)),
    "portik-dock-menu-items": (v) => setDockMenuItems(parseMenuItems(v)),
    "portik-dock-drives": (v) => setDockDrives(parseDrives(v)),
    "portik-dock-hidden-apps": (v) => setHiddenDockApps(parseHiddenApps(v)),
    "portik-dock-icons-bare": setDockIconOnly,
    "portik-start-icon": setStartIcon,
    "portik-dock-adaptive": setDockAdaptive,
    "portik-notch-enabled": (v) => setNotchEnabled(String(v) !== "false"),
    "portik-dock-float-gap": (v) => setDockFloatGap(String(dockGap(v))),
    "portik-dock-win-number-enabled": setDockWinNumberEnabled,
    "portik-dock-preview-enabled": setDockPreviewEnabled,
    "portik-dock-attention-enabled": (v) => setDockAttentionEnabled(v !== false && v !== "false"),
    "portik-dock-console-windows": setDockConsoleWindows,
    "portik-dock-search-enabled": setDockSearchEnabled,
    "portik-dock-search-provider": (v) => setDockSearchProvider(String(v)),
    "portik-dock-search-shortcut": (v) => setDockSearchShortcut(String(v)),
    "portik-dock-calendar-enabled": setDockCalendarEnabled,
    "portik-dock-mixed-reorder": setDockMixedReorder,
    "portik-weather-enabled": setWeatherEnabled,
    "portik-calendar-enabled": setCalendarEnabled,
    "portik-timer-enabled": setTimerEnabled,
    "portik-timer-sound-enabled": setTimerSoundEnabled,
    "portik-notch-timer-progress": setNotchTimerProgress,
    "portik-stopwatch-enabled": setStopwatchEnabled,
    "portik-dual-clock-enabled": setDualClockEnabled,
    "portik-dual-clock-zone": (v) => setDualClockZone(String(v)),
    "portik-dual-clock-label": (v) => setDualClockLabel(String(v)),
    "portik-notch-date-enabled": (v) => setDateEnabled(v === true || v === "true"),
    "portik-notch-date-format": (v) => setDateFormat(parseNotchDateFormat(v)),
    "portik-notch-date-position": (v) => setDatePosition(parseNotchDatePosition(v)),
    "portik-music-mode-enabled": setMusicModeEnabled,
    "portik-music-compact-notch": setMusicCompactNotch,
    "portik-notch-scroll-volume": setNotchScrollVolume,
    "portik-agent-api": setAgentApi,
    "portik-shelf-persist": setShelfPersist,
    "portik-notch-remember-mode": setRememberMode,
    "portik-media-ambience-enabled": setMediaAmbienceEnabled,
    "portik-media-compact-glow-enabled": setMediaCompactGlowEnabled,
    "portik-media-artwork-theme": setMediaArtworkThemeEnabled,
    "portik-media-layout": setMediaLayout,
    "portik-corners-enabled": setCornersEnabled,
    "portik-show-update-indicator": setShowUpdateIndicator,
    "portik-time-format-24h": setTimeFormat24h,
    "portik-legacy-mode": setLegacyMode,
    "portik-ram-saver": (v) => setRamSaver(v === true || v === "true"),
    "portik-ram-ultra": (v) => setRamUltra(v === true || v === "true"),
    "portik-low-battery-threshold": setLowBatteryThreshold,
    "portik-scale": setScale,
    "portik-temp-unit": (v) => setTempUnitFahrenheit(v === "fahrenheit"),
    "portik-auto-update": setAutoUpdate,
    "portik-update-channel": (v) => setPrereleaseChannel(v === "prerelease"),
    "portik-volume-overlay-enabled": setVolumeOverlayEnabled,
    "portik-volume-edge-enabled": setVolumeEdgeEnabled,
    "portik-brightness-overlay-enabled": setBrightnessOverlayEnabled,
    "portik-brightness-edge-enabled": setBrightnessEdgeEnabled,
    "portik-theme-mode": setThemeMode,
    "portik-theme-color": setThemeColor,
    "portik-theme-opacity": setThemeOpacity,
    "portik-theme-saturation": setThemeSaturation,
    "portik-theme-brightness": setThemeBrightness,
    "portik-theme-style": (v) => setThemeStyle(String(v)),
    "portik-theme-accent": (v) => setThemeAccent(String(v)),
    "portik-theme-accent-color": (v) => setThemeAccentColor(String(v)),
    "portik-weather-city": (v) => {
      setCityName(v || "");
      setCityQuery(v || "");
    },
  });

  // ── Listen for system accent changes (adaptive theme) ──
  useEffect(() => {
    const unlisten = listen<string>("system-accent-changed", (event) => {
      const mode = localStorage.getItem("portik-theme-mode") || "dark";
      if (mode === "adaptive") {
        try {
          const hsl = hexToHsl(event.payload);
          setThemeSaturation(hsl.s / 100);
          setThemeBrightness(hsl.l / 100);
        } catch (e) {
          console.error("Failed to parse system accent color change HSL:", e);
        }
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // ── City search debounce ──
  useEffect(() => {
    if (cityQuery.trim().length < 2 || cityQuery === cityName) {
      setCitySearchResults([]);
      setShowCityDropdown(false);
      return;
    }

    let live = true; // an older answer must not replace a newer one, or reopen the list after a pick
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityQuery)}&count=5&language=en&format=json`
        );
        const data = await res.json();
        if (!live) return;
        if (data.results && data.results.length > 0) {
          setCitySearchResults(
            data.results.map((r: any) => ({
              name: r.name,
              country: r.country || "",
              latitude: r.latitude,
              longitude: r.longitude,
            }))
          );
          setShowCityDropdown(true);
        } else {
          setCitySearchResults([]);
        }
      } catch {
        if (live) setCitySearchResults([]);
      }
    }, 300);

    return () => { live = false; clearTimeout(timeout); };
  }, [cityQuery, cityName]);

  // ── Update checker ──
  const checkForUpdates = async (manual = true) => {
    setUpdateStatus("checking");
    try {
      const result = await invoke<UpdateCheckResult>("check_for_updates", { force: manual });
      if (result.available) {
        setUpdateStatus("available");
        setUpdateVersion(result.version ?? "");
      } else {
        setUpdateStatus("uptodate");
      }
    } catch (e) {
      console.error("Updater error:", e);
      setUpdateStatus("error");
    }
  };

  const installUpdate = async () => {
    try {
      setUpdateStatus("downloading");
      await invoke("install_update");
      setUpdateStatus("idle");
    } catch (e) {
      console.error(e);
      setUpdateStatus("installerror");
    }
  };

  // Reflect install progress triggered from any window (including auto-update).
  useEffect(() => {
    const unlisten = listen<{ status: string; progress?: number }>("auto-update-status", (event) => {
      switch (event.payload.status) {
        case "downloading":
          setUpdateStatus("downloading");
          break;
        case "installing":
          setUpdateStatus("installing");
          break;
        case "done":
          setUpdateStatus((prev) => (prev === "downloading" || prev === "installing" ? "idle" : prev));
          break;
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // ── Autostart ──
  const toggleAutostart = async () => {
    try {
      const next = !(await invoke<boolean>("get_autostart"));
      await invoke("set_autostart", { enabled: next });
      setAutostart(next);
    } catch (err) {}
  };

  // ── Simple boolean toggles ──
  const toggleWeather = () => {
    const next = !weatherEnabled;
    setWeatherEnabled(next);
    saveSetting("portik-weather-enabled", String(next));
  };

  const toggleCalendar = () => {
    const next = !calendarEnabled;
    setCalendarEnabled(next);
    saveSetting("portik-calendar-enabled", String(next));
  };

  const toggleTimerEnabled = () => {
    const next = !timerEnabled;
    setTimerEnabled(next);
    saveSetting("portik-timer-enabled", String(next));
  };

  const toggleTimerSound = () => {
    const next = !timerSoundEnabled;
    setTimerSoundEnabled(next);
    saveSetting("portik-timer-sound-enabled", String(next));
  };

  const toggleNotchTimerProgress = () => {
    const next = !notchTimerProgress;
    setNotchTimerProgress(next);
    saveSetting("portik-notch-timer-progress", String(next));
  };

  const toggleStopwatchEnabled = () => {
    const next = !stopwatchEnabled;
    setStopwatchEnabled(next);
    saveSetting("portik-stopwatch-enabled", String(next));
  };

  const toggleDualClock = () => {
    const next = !dualClockEnabled;
    setDualClockEnabled(next);
    saveSetting("portik-dual-clock-enabled", String(next));
  };

  const toggleDate = () => {
    const next = !dateEnabled;
    setDateEnabled(next);
    saveSetting("portik-notch-date-enabled", String(next));
  };

  const selectDateFormat = (format: NotchDateFormat) => {
    setDateFormat(format);
    saveSetting("portik-notch-date-format", format);
  };

  const selectDatePosition = (position: NotchDatePosition) => {
    setDatePosition(position);
    saveSetting("portik-notch-date-position", position);
  };

  const selectDualClockZone = ({ label, zone }: { label: string; zone: string }) => {
    setDualClockZone(zone);
    setDualClockLabel(label);
    saveSetting("portik-dual-clock-zone", zone);
    saveSetting("portik-dual-clock-label", label);
  };

  const toggleMusicMode = () => {
    const next = !musicModeEnabled;
    setMusicModeEnabled(next);
    saveSetting("portik-music-mode-enabled", String(next));
  };

  const toggleMusicCompactNotch = () => {
    const next = !musicCompactNotch;
    setMusicCompactNotch(next);
    saveSetting("portik-music-compact-notch", String(next));
  };

  const toggleAgentApi = () => {
    const next = !agentApi;
    setAgentApi(next);
    saveSetting("portik-agent-api", String(next));
  };

  const toggleNotchScrollVolume = () => {
    const next = !notchScrollVolume;
    setNotchScrollVolume(next);
    saveSetting("portik-notch-scroll-volume", String(next));
  };

  const toggleRememberMode = () => {
    const next = !rememberMode;
    setRememberMode(next);
    saveSetting("portik-notch-remember-mode", String(next));
  };

  const toggleShelfPersist = () => {
    const next = !shelfPersist;
    setShelfPersist(next);
    saveSetting("portik-shelf-persist", String(next));
  };

  const toggleMediaLayout = (layout: "classic" | "compact") => {
    setMediaLayout(layout);
    saveSetting("portik-media-layout", layout);
  };

  const toggleVolumeOverlay = () => {
    const next = !volumeOverlayEnabled;
    setVolumeOverlayEnabled(next);
    saveSetting("portik-volume-overlay-enabled", String(next));
  };

  const toggleVolumeEdge = () => {
    const next = !volumeEdgeEnabled;
    setVolumeEdgeEnabled(next);
    saveSetting("portik-volume-edge-enabled", String(next));
  };

  const toggleBrightnessOverlay = () => {
    const next = !brightnessOverlayEnabled;
    setBrightnessOverlayEnabled(next);
    saveSetting("portik-brightness-overlay-enabled", String(next));
  };

  const toggleBrightnessEdge = () => {
    const next = !brightnessEdgeEnabled;
    setBrightnessEdgeEnabled(next);
    saveSetting("portik-brightness-edge-enabled", String(next));
  };

  const toggleAmbience = () => {
    const next = !mediaAmbienceEnabled;
    setMediaAmbienceEnabled(next);
    saveSetting("portik-media-ambience-enabled", String(next));
  };

  const toggleCompactGlow = () => {
    const next = !mediaCompactGlowEnabled;
    setMediaCompactGlowEnabled(next);
    saveSetting("portik-media-compact-glow-enabled", String(next));
  };

  const toggleArtworkTheme = () => {
    const next = !mediaArtworkThemeEnabled;
    setMediaArtworkThemeEnabled(next);
    saveSetting("portik-media-artwork-theme", String(next));
  };

  const toggleCorners = () => {
    const next = !cornersEnabled;
    setCornersEnabled(next);
    saveSetting("portik-corners-enabled", String(next));
  };

  const toggleUpdateIndicator = () => {
    const next = !showUpdateIndicator;
    setShowUpdateIndicator(next);
    saveSetting("portik-show-update-indicator", String(next));
  };

  const toggleTimeFormat24h = () => {
    const next = !timeFormat24h;
    setTimeFormat24h(next);
    saveSetting("portik-time-format-24h", String(next));
  };

  const toggleLegacyMode = () => {
    const next = !legacyMode;
    setLegacyMode(next);
    saveSetting("portik-legacy-mode", String(next));
  };

  const toggleRamSaver = () => {
    const next = !ramSaver;
    setRamSaver(next);
    saveSetting("portik-ram-saver", String(next));
  };

  const toggleRamUltra = () => {
    const next = !ramUltra;
    setRamUltra(next);
    saveSetting("portik-ram-ultra", String(next));
  };

  const toggleTempUnit = () => {
    const next = !tempUnitFahrenheit;
    setTempUnitFahrenheit(next);
    saveSetting("portik-temp-unit", next ? "fahrenheit" : "celsius");
  };

  const toggleDock = () => {
    const next = !dockEnabled;
    setDockEnabled(next);
    saveSetting("portik-dock-enabled", String(next));
  };

  const toggleDockPreview = () => {
    const next = !dockPreviewEnabled;
    setDockPreviewEnabled(next);
    saveSetting("portik-dock-preview-enabled", String(next));
  };

  const toggleDockConsoleWindows = () => {
    const next = !dockConsoleWindows;
    setDockConsoleWindows(next);
    saveSetting("portik-dock-console-windows", String(next));
  };

  const toggleDockAttention = () => {
    const next = !dockAttentionEnabled;
    setDockAttentionEnabled(next);
    saveSetting("portik-dock-attention-enabled", String(next));
  };

  const handleDockSearchProviderChange = (provider: string) => {
    setDockSearchProvider(provider);
    saveSetting("portik-dock-search-provider", provider);
  };

  const handleDockSearchShortcutChange = (shortcut: string) => {
    setDockSearchShortcut(shortcut);
    saveSetting("portik-dock-search-shortcut", shortcut);
  };

  const toggleDockSearch = () => {
    const next = !dockSearchEnabled;
    setDockSearchEnabled(next);
    saveSetting("portik-dock-search-enabled", String(next));
  };

  const toggleDockTray = () => {
    const next = !dockTray;
    setDockTray(next);
    saveSetting("portik-dock-tray-enabled", String(next));
  };

  const toggleDockShowDesktop = () => {
    const next = !dockShowDesktop;
    setDockShowDesktop(next);
    saveSetting("portik-dock-show-desktop-corner", String(next));
  };

  const togglePanelControlCenter = () => {
    const next = !panelControlCenter;
    setPanelControlCenter(next);
    saveSetting("portik-panel-control-center-enabled", String(next));
  };

  const reorderPanels = (order: PanelId[]) => {
    setPanelOrder(order);
    saveSetting("portik-panel-order", JSON.stringify(order));
  };

  const changeCcLayout = (next: CcLayout) => {
    setCcLayout(next);
    saveSetting("portik-cc-layout", JSON.stringify(next));
  };

  const resetCcLayout = () => {
    setCcLayout({});
    saveSetting("portik-cc-layout", "{}");
  };

  const resetPanelOrder = () => {
    setPanelOrder(null);
    saveSetting("portik-panel-order", ""); // empty is the usual order; a removed setting would not reach the open notch
  };

  const toggleHiddenPanel = (id: PanelId) => {
    const next = hiddenPanels.includes(id) ? hiddenPanels.filter((x) => x !== id) : [...hiddenPanels, id];
    setHiddenPanels(next);
    saveSetting("portik-panels-hidden", JSON.stringify(next));
  };

  const togglePanelStatus = () => {
    const next = !panelStatus;
    setPanelStatus(next);
    saveSetting("portik-panel-status-enabled", String(next));
  };

  const togglePanelShelf = () => {
    const next = !panelShelf;
    setPanelShelf(next);
    saveSetting("portik-panel-shelf-enabled", String(next));
  };

  const toggleDockTaskView = () => {
    const next = !dockTaskView;
    setDockTaskView(next);
    saveSetting("portik-dock-taskview-enabled", String(next));
  };

  const toggleDockRecycle = () => {
    const next = !dockRecycle;
    setDockRecycle(next);
    saveSetting("portik-dock-recycle-enabled", String(next));
  };

  const toggleDockDrive = (letter: string) => {
    const next = dockDrives.includes(letter) ? dockDrives.filter((d) => d !== letter) : [...dockDrives, letter].sort();
    setDockDrives(next);
    saveSetting("portik-dock-drives", JSON.stringify(next));
  };

  const toggleDockMenuItem = (id: string) => {
    const next = dockMenuItems.includes(id) ? dockMenuItems.filter((x) => x !== id) : DOCK_MENU_IDS.filter((x) => x === id || dockMenuItems.includes(x));
    setDockMenuItems(next);
    saveSetting("portik-dock-menu-items", JSON.stringify(next));
  };

  const changeDockIndicator = (value: string) => {
    setDockIndicator(value);
    saveSetting("portik-dock-indicator", value);
  };

  const changePanelScrollDirection = (value: string) => {
    setPanelScrollDirection(value);
    saveSetting("portik-notch-scroll-direction", value);
  };

  const changeWeekStart = (value: string) => {
    setWeekStart(value);
    saveSetting("portik-week-start", value);
  };

  const restoreHiddenDockApp = (id: string) => {
    const next = hiddenDockApps.filter((h) => h.id !== id);
    setHiddenDockApps(next);
    saveSetting("portik-dock-hidden-apps", JSON.stringify(next));
  };

  const toggleDockCalendar = () => {
    const next = !dockCalendarEnabled;
    setDockCalendarEnabled(next);
    saveSetting("portik-dock-calendar-enabled", String(next));
  };

  const toggleDockMixedReorder = () => {
    const next = !dockMixedReorder;
    setDockMixedReorder(next);
    saveSetting("portik-dock-mixed-reorder", String(next));
  };

  const toggleDockIconOnly = () => {
    const next = !dockIconOnly;
    setDockIconOnly(next);
    saveSetting("portik-dock-icons-bare", String(next));
  };

  const handleStartIconChange = (icon: string) => {
    setStartIcon(icon);
    saveSetting("portik-start-icon", icon);
  };

  const changeDockFloatGap = (value: string) => {
    setDockFloatGap(value);
    saveSetting("portik-dock-float-gap", value);
  };

  const toggleNotchEnabled = () => {
    const next = !notchEnabled;
    setNotchEnabled(next);
    saveSetting("portik-notch-enabled", String(next));
  };

  const toggleDockAdaptive = () => {
    const next = !dockAdaptive;
    setDockAdaptive(next);
    saveSetting("portik-dock-adaptive", String(next));
  };

  const toggleDockWinNumber = () => {
    const next = !dockWinNumberEnabled;
    setDockWinNumberEnabled(next);
    saveSetting("portik-dock-win-number-enabled", String(next));
  };

  const toggleAutoUpdate = () => {
    const next = !autoUpdate;
    setAutoUpdate(next);
    saveSetting("portik-auto-update", String(next));
  };

  const togglePrereleaseChannel = async () => {
    const next = !prereleaseChannel;
    const value = next ? "prerelease" : "stable";
    setPrereleaseChannel(next);
    localStorage.setItem("portik-update-channel", value);
    await invoke("save_setting", { key: "portik-update-channel", value }).catch(console.error);
    checkForUpdates();
  };

  // ── Value setters ──
  const setDockModeValue = (newMode: string) => {
    setDockMode(newMode);
    saveSetting("portik-dock-mode", newMode);
  };

  const setNotchModeValue = (newMode: string) => {
    setNotchMode(newMode);
    saveSetting("portik-notch-mode", newMode);
  };

  const setDockMonitorModeValue = (mode: MonitorMode) => {
    setDockMonitorMode(mode);
    saveSetting("portik-dock-monitor-mode", mode);
  };

  const setDockMonitorIdValue = (id: string) => {
    setDockMonitorId(id);
    saveSetting("portik-dock-monitor-id", id);
  };

  const setNotchMonitorModeValue = (mode: MonitorMode) => {
    setNotchMonitorMode(mode);
    saveSetting("portik-notch-monitor-mode", mode);
  };

  const setNotchMonitorIdValue = (id: string) => {
    setNotchMonitorId(id);
    saveSetting("portik-notch-monitor-id", id);
  };

  const setDockModeForMonitor = (monitorId: string, mode: string | null) => {
    setDockModeByMonitor((prev) => {
      const next = { ...prev };
      if (mode === null) delete next[monitorId]; else next[monitorId] = mode;
      saveSetting("portik-dock-mode-by-monitor", JSON.stringify(next));
      return next;
    });
  };

  const replaceDockModesByMonitor = (next: Record<string, string>) => {
    setDockModeByMonitor(next);
    saveSetting("portik-dock-mode-by-monitor", JSON.stringify(next));
  };

  const replaceNotchModesByMonitor = (next: Record<string, string>) => {
    setNotchModeByMonitor(next);
    saveSetting("portik-notch-mode-by-monitor", JSON.stringify(next));
  };

  const setNotchModeForMonitor = (monitorId: string, mode: string | null) => {
    setNotchModeByMonitor((prev) => {
      const next = { ...prev };
      if (mode === null) delete next[monitorId]; else next[monitorId] = mode;
      saveSetting("portik-notch-mode-by-monitor", JSON.stringify(next));
      return next;
    });
  };

  const handleThresholdChange = (val: number) => {
    setLowBatteryThreshold(val);
    saveDragged("portik-low-battery-threshold", val.toString());
  };

  const handleScaleChange = (val: number) => {
    setScale(val);
    saveSetting("portik-scale", val.toString());
  };

  const handleWidgetsChange = (config: WidgetConfig) => {
    setStatusWidgets(config);
    saveSetting("portik-status-widgets", JSON.stringify(config));
  };

  // ── Theme handlers ──
  const handleThemeModeChange = async (mode: string) => {
    setThemeMode(mode);
    saveSetting("portik-theme-mode", mode);

    // Portik's colours bring their own accent.
    if (mode === "coast") handleAccentChange("mono");

    if (mode === "adaptive") {
      try {
        const accentHex = await invoke<string>("get_system_accent_color");
        const hsl = hexToHsl(accentHex);
        setThemeSaturation(hsl.s / 100);
        saveSetting("portik-theme-saturation", String(hsl.s / 100));
        setThemeBrightness(hsl.l / 100);
        saveSetting("portik-theme-brightness", String(hsl.l / 100));
      } catch (e) {
        console.error("Failed to parse adaptive accent HSL:", e);
      }
    }
  };

  const handleThemeColorChange = (color: string) => {
    setThemeColor(color);
    saveDragged("portik-theme-color", color);

    try {
      const hsl = hexToHsl(color);
      setThemeSaturation(hsl.s / 100);
      saveDragged("portik-theme-saturation", String(hsl.s / 100));
      setThemeBrightness(hsl.l / 100);
      saveDragged("portik-theme-brightness", String(hsl.l / 100));
    } catch (e) {
      console.error("Failed to parse custom color HSL:", e);
    }
  };

  const handleOpacityChange = (value: number) => {
    setThemeOpacity(value);
    saveDragged("portik-theme-opacity", String(value));
  };

  const handleSaturationChange = (value: number) => {
    setThemeSaturation(value);
    saveDragged("portik-theme-saturation", String(value));
  };

  const handleBrightnessChange = (value: number) => {
    setThemeBrightness(value);
    saveDragged("portik-theme-brightness", String(value));
  };

  const handleThemeStyleChange = (style: string) => {
    setThemeStyle(style);
    saveSetting("portik-theme-style", style);
    // Each style is tuned for an opacity; the slider can still change it afterwards.
    const opacity = STYLE_OPACITY[style];
    if (opacity !== undefined) {
      setThemeOpacity(opacity);
      saveSetting("portik-theme-opacity", String(opacity));
    }
  };

  const handleAccentChange = (accent: string) => {
    setThemeAccent(accent);
    saveSetting("portik-theme-accent", accent);
  };

  const handleAccentColorChange = (color: string) => {
    setThemeAccentColor(color);
    saveDragged("portik-theme-accent-color", color);
  };

  const applyThemePreset = (preset: ThemePreset) => {
    setThemeMode("custom");
    setThemeColor(preset.color);
    setThemeSaturation(preset.saturation);
    setThemeBrightness(preset.brightness);
    setThemeAccent("custom");
    setThemeAccentColor(preset.accent);
    saveSetting("portik-theme-mode", "custom");
    saveSetting("portik-theme-color", preset.color);
    saveSetting("portik-theme-saturation", String(preset.saturation));
    saveSetting("portik-theme-brightness", String(preset.brightness));
    saveSetting("portik-theme-accent", "custom");
    saveSetting("portik-theme-accent-color", preset.accent);
  };

  // ── City search ──
  const selectCity = async (city: {
    name: string;
    country: string;
    latitude: number;
    longitude: number;
  }) => {
    setCityName(city.name);
    setCityQuery(city.name);
    setShowCityDropdown(false);
    setCitySearchResults([]);
    localStorage.setItem("portik-weather-city", city.name);
    localStorage.setItem("portik-weather-lat", city.latitude.toString());
    localStorage.setItem("portik-weather-lon", city.longitude.toString());
    await invoke("save_setting", { key: "portik-weather-lat", value: city.latitude.toString() }).catch(() => {});
    await invoke("save_setting", { key: "portik-weather-lon", value: city.longitude.toString() }).catch(() => {});
    await invoke("save_setting", { key: "portik-weather-city", value: city.name }).catch(() => {});
    emit("weather-refresh", { lat: city.latitude, lon: city.longitude, city: city.name });
  };

  const handleCityClear = async () => {
    setCityName("");
    setCityQuery("");
    setShowCityDropdown(false);
    setCitySearchResults([]);
    localStorage.removeItem("portik-weather-city");
    localStorage.removeItem("portik-weather-lat");
    localStorage.removeItem("portik-weather-lon");
    await invoke("save_setting", { key: "portik-weather-lat", value: null }).catch(() => {});
    await invoke("save_setting", { key: "portik-weather-lon", value: null }).catch(() => {});
    await invoke("save_setting", { key: "portik-weather-city", value: null }).catch(() => {});
    emit("weather-refresh", true);
  };

  // ── Export / Import ──
  const handleExportSettings = async () => {
    setExportStatus("exporting");
    try {
      // Written by versions that kept them in this browser store only, or left out of the file by a reset.
      for (const key of ["portik-snippets", "portik-ask-model"]) {
        const value = localStorage.getItem(key);
        if (value !== null) await invoke("save_setting", { key, value });
      }
      const saved = await invoke<boolean>("export_settings_dialog");
      if (saved) {
        setExportStatus("success");
        setTimeout(() => setExportStatus("idle"), 2000);
      } else {
        setExportStatus("idle");
      }
    } catch (e) {
      console.error("Export failed:", e);
      setExportStatus("error");
      setTimeout(() => setExportStatus("idle"), 3000);
    }
  };

  const handleImportSettings = async () => {
    setImportStatus("importing");
    try {
      const imported = await invoke<boolean>("import_settings_dialog");
      if (imported) {
        // Some controls and the theme read only localStorage. Snippets already here are kept next to the imported ones.
        const snippets = readArray<{ name: string }>("portik-snippets");
        for (const [key, value] of Object.entries(await invoke<Record<string, unknown>>("load_settings"))) {
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, typeof value === "object" ? JSON.stringify(value) : String(value));
        }
        fillDefaultLook(localStorage);
        const added = readArray<{ name: string }>("portik-snippets");
        const all = [...added, ...snippets.filter((s) => !added.some((a) => a.name === s.name))];
        if (all.length) saveSetting("portik-snippets", JSON.stringify(all));
        emit("settings-changed", { key: "portik-theme-mode", value: localStorage.getItem("portik-theme-mode") });
        window.dispatchEvent(new StorageEvent("storage")); // the language, in this window
        await loadAllSettings();
        setImportStatus("success");
        setTimeout(() => setImportStatus("idle"), 2000);
      } else {
        setImportStatus("idle");
      }
    } catch (e) {
      console.error("Import failed:", e);
      setImportStatus("error");
      setTimeout(() => setImportStatus("idle"), 3000);
    }
  };

  const handleResetSettings = async () => {
    if (resetStatus === "idle") {
      setResetStatus("confirm");
      setTimeout(() => setResetStatus((s) => (s === "confirm" ? "idle" : s)), 4000);
      return;
    }
    if (resetStatus !== "confirm") return;

    setResetStatus("resetting");
    try {
      await invoke("reset_settings");
      // Focus mode switched Windows' notifications off; forgetting it must switch them back on.
      if (localStorage.getItem("portik-focus") === "1") await invoke("set_toasts_enabled", { enabled: true });
      // Notes, to-dos, folders and snippets are the user's own content, not settings.
      const content = /^portik-(widget-(note|todo)-|quick-note$|dock-folders$|song-history$|snippets$)/;
      Object.keys(localStorage).filter((key) => !content.test(key)).forEach((key) => localStorage.removeItem(key));
      await invoke("restart_portik");
    } catch (e) {
      console.error("Reset failed:", e);
      setResetStatus("idle");
    }
  };

  const handleUninstallPortik = async () => {
    if (uninstallStatus === "idle" || uninstallStatus === "error") {
      setUninstallStatus("confirm");
      setTimeout(() => setUninstallStatus((s) => (s === "confirm" ? "idle" : s)), 4000);
      return;
    }
    if (uninstallStatus !== "confirm") return;

    setUninstallStatus("uninstalling");
    try {
      await invoke("uninstall_portik");
    } catch (e) {
      console.error("Uninstall failed:", e);
      setUninstallError(typeof e === "string" ? e : String((e as Error)?.message ?? e));
      setUninstallStatus("error");
      setTimeout(() => setUninstallStatus((s) => (s === "error" ? "idle" : s)), 12000);
    }
  };

  return {
    // System
    autostart,
    toggleAutostart,
    autoUpdate,
    toggleAutoUpdate,
    prereleaseChannel,
    togglePrereleaseChannel,
    lowBatteryThreshold,
    handleThresholdChange,
    timeFormat24h,
    toggleTimeFormat24h,
    legacyMode,
    toggleLegacyMode,
    showUpdateIndicator,
    toggleUpdateIndicator,
    ramSaver,
    toggleRamSaver,
    ramUltra,
    toggleRamUltra,
    scale,
    handleScaleChange,
    cornersEnabled,
    toggleCorners,

    // Theme
    themeMode,
    handleThemeModeChange,
    themeColor,
    handleThemeColorChange,
    themeOpacity,
    handleOpacityChange,
    themeSaturation,
    handleSaturationChange,
    themeBrightness,
    handleBrightnessChange,
    themeStyle,
    handleThemeStyleChange,
    themeAccent,
    handleAccentChange,
    themeAccentColor,
    handleAccentColorChange,
    applyThemePreset,

    // Notch
    notchMode,
    setNotchModeValue,
    calendarEnabled,
    toggleCalendar,
    timerEnabled,
    toggleTimerEnabled,
    timerSoundEnabled,
    toggleTimerSound,
    notchTimerProgress,
    toggleNotchTimerProgress,
    stopwatchEnabled,
    toggleStopwatchEnabled,
    dualClockEnabled,
    toggleDualClock,
    dualClockZone,
    dualClockLabel,
    selectDualClockZone,
    dateEnabled,
    toggleDate,
    dateFormat,
    selectDateFormat,
    datePosition,
    selectDatePosition,
    musicModeEnabled,
    toggleMusicMode,
    musicCompactNotch,
    toggleMusicCompactNotch,
    agentApi,
    toggleAgentApi,
    notchScrollVolume,
    toggleNotchScrollVolume,
    shelfPersist,
    toggleShelfPersist,
    rememberMode,
    toggleRememberMode,
    mediaLayout,
    toggleMediaLayout,
    mediaAmbienceEnabled,
    toggleAmbience,
    mediaCompactGlowEnabled,
    toggleCompactGlow,
    mediaArtworkThemeEnabled,
    toggleArtworkTheme,

    // Weather
    weatherEnabled,
    toggleWeather,
    tempUnitFahrenheit,
    toggleTempUnit,
    cityName,
    cityQuery,
    setCityQuery,
    citySearchResults,
    showCityDropdown,
    setShowCityDropdown,
    selectCity,
    handleCityClear,

    // Widgets
    statusWidgets,
    handleWidgetsChange,
    hasBattery,

    // Dock
    dockEnabled,
    toggleDock,
    dockMode,
    setDockModeValue,
    dockPreviewEnabled,
    toggleDockPreview,
    dockAttentionEnabled,
    toggleDockAttention,
    dockConsoleWindows,
    toggleDockConsoleWindows,
    dockSearchEnabled,
    toggleDockSearch,
    dockSearchProvider,
    handleDockSearchProviderChange,
    dockSearchShortcut,
    handleDockSearchShortcutChange,
    dockCalendarEnabled,
    toggleDockCalendar,
    dockTray,
    toggleDockTray,
    dockTaskView,
    toggleDockTaskView,
    dockShowDesktop,
    toggleDockShowDesktop,
    panelControlCenter,
    togglePanelControlCenter,
    panelShelf,
    togglePanelShelf,
    panelStatus,
    togglePanelStatus,
    panelOrder,
    reorderPanels,
    resetPanelOrder,
    hiddenPanels,
    toggleHiddenPanel,
    ccLayout,
    changeCcLayout,
    resetCcLayout,
    dockRecycle,
    toggleDockRecycle,
    dockDrives,
    toggleDockDrive,
    weekStart,
    changeWeekStart,
    panelScrollDirection,
    changePanelScrollDirection,
    dockIndicator,
    changeDockIndicator,
    dockMenuItems,
    toggleDockMenuItem,
    hiddenDockApps,
    restoreHiddenDockApp,
    dockIconOnly,
    toggleDockIconOnly,
    startIcon,
    handleStartIconChange,
    dockAdaptive,
    toggleDockAdaptive,
    notchEnabled,
    toggleNotchEnabled,
    dockFloatGap,
    changeDockFloatGap,
    dockWinNumberEnabled,
    toggleDockWinNumber,
    dockMixedReorder,
    toggleDockMixedReorder,

    monitors,
    dockMonitorMode,
    setDockMonitorModeValue,
    dockMonitorId,
    setDockMonitorIdValue,
    notchMonitorMode,
    setNotchMonitorModeValue,
    notchMonitorId,
    setNotchMonitorIdValue,
    dockModeByMonitor,
    setDockModeForMonitor,
    replaceDockModesByMonitor,
    notchModeByMonitor,
    setNotchModeForMonitor,
    replaceNotchModesByMonitor,

    // Overlays
    volumeOverlayEnabled,
    toggleVolumeOverlay,
    volumeEdgeEnabled,
    toggleVolumeEdge,
    brightnessOverlayEnabled,
    toggleBrightnessOverlay,
    brightnessEdgeEnabled,
    toggleBrightnessEdge,

    // Updates
    updateStatus,
    updateVersion,
    appVersion,
    checkForUpdates,
    installUpdate,

    exportStatus,
    importStatus,
    handleExportSettings,
    handleImportSettings,
    resetStatus,
    handleResetSettings,
    uninstallStatus,
    uninstallError,
    handleUninstallPortik,

    // Utilities
    restartPortik: () => invoke("restart_portik"),
    quitPortik: () => invoke("quit_portik"),
  };
}
