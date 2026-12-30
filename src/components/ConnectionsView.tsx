import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronLeft, Lock, X, Check, Speaker, LogIn, Plus } from "lucide-react";
import { percent, useT } from "../i18n";
import { setVisibleInterval } from "../hooks/visibleInterval";
import { SpeakerIcon } from "../icons";
import { BatteryIcon } from "./BatteryIcon";
import { BluetoothDeviceIcon, type BluetoothDeviceInfo } from "./BluetoothBattery";
import { isLinux } from "../platform";
import { takeKeyboard } from "../keyboardHold";
import "./ConnectionsView.css";

interface WifiNetwork {
  ssid: string;
  signal: number;
  secured: boolean;
  connected: boolean;
  known: boolean;
}

interface OutputDevice {
  id: string;
  name: string;
  is_default: boolean;
}

interface Props {
  kind: "wifi" | "bluetooth" | "audio";
  onBack: () => void;
  onOpenWindowsSettings: () => void;
  onBluetoothOn?: () => void;
  lowBattery?: number;
  tip?: (text: string | undefined) => Record<string, unknown>;
}

const REFRESH_MS = 6000;
const CONFIRM_MS = 4000;

/** Rows stay where they are while the list is open, so a click never lands on another device. */
const inPlace = (next: BluetoothDeviceInfo[], prev: BluetoothDeviceInfo[] | null) => {
  const at = new Map((prev ?? []).map((d, i) => [d.id, i]));
  return [...next].sort((a, b) => (at.get(a.id) ?? at.size) - (at.get(b.id) ?? at.size));
};

function SignalBars({ signal }: { signal: number }) {
  const t = useT();
  const level = signal >= 75 ? 4 : signal >= 50 ? 3 : signal >= 25 ? 2 : 1;
  return (
    <span className="cv-signal" aria-label={t("connections.signal", { percent: signal })}>
      {[1, 2, 3, 4].map((bar) => (
        <i key={bar} className={bar <= level ? "on" : ""} style={{ height: 3 + bar * 2.5 }} />
      ))}
    </span>
  );
}

interface AudioSession {
  pid: number;
  name: string;
  volume: number;
  is_muted: boolean;
}

type AppSound = AudioSession & { pids: number[] };

/** One row per app: Discord and browsers run several audio processes. */
const byApp = (sessions: AudioSession[]) => {
  const apps = new Map<string, AppSound>();
  for (const s of sessions) {
    const app = apps.get(s.name);
    if (!app) { apps.set(s.name, { ...s, pids: [s.pid] }); continue; }
    app.pids.push(s.pid);
    app.volume = Math.max(app.volume, s.volume);
    app.is_muted &&= s.is_muted;
  }
  return [...apps.values()];
};

function AppVolumes() {
  const t = useT();
  const [sessions, setSessions] = useState<AppSound[] | null>(null);
  const dragging = useRef(false);

  useEffect(() => {
    const load = () => {
      if (dragging.current) return;
      invoke<AudioSession[]>("get_audio_sessions").then((all) => setSessions(byApp(all))).catch(() => setSessions((prev) => prev ?? []));
    };
    load();
    const timer = setVisibleInterval(load, 2000);
    return () => clearInterval(timer);
  }, []);

  const setVolume = (app: AppSound, volume: number) => {
    setSessions((prev) => prev?.map((s) => (s.name === app.name ? { ...s, volume, is_muted: volume === 0 } : s)) ?? prev);
    app.pids.forEach((pid) => invoke("set_app_volume", { pid, volume }).catch(() => {}));
  };

  const toggleMute = (app: AppSound, muted: boolean) => {
    setSessions((prev) => prev?.map((s) => (s.name === app.name ? { ...s, is_muted: muted } : s)) ?? prev);
    app.pids.forEach((pid) => invoke("set_app_mute", { pid, muted }).catch(() => {}));
  };

  return (
    <>
      <div className="cv-section">{t("connections.audio.apps")}</div>
      {sessions?.length === 0 && <div className="cv-hint">{t("overlay.mixer.empty")}</div>}
      {sessions?.map((s) => (
        <div key={s.name} className="cv-row cv-app-row">
          <span className="cv-name">{s.name}</span>
          <button
            type="button"
            className={`cv-mute${s.is_muted ? " muted" : ""}`}
            title={s.is_muted ? t("overlay.unmute") : t("overlay.mute")}
            aria-label={s.is_muted ? t("overlay.unmute") : t("overlay.mute")}
            aria-pressed={s.is_muted}
            onClick={(e) => { e.stopPropagation(); toggleMute(s, !s.is_muted); }}
          >
            <SpeakerIcon size={14} muted={s.is_muted} />
          </button>
          <div className="cc-classic-slider-track">
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={s.is_muted ? 0 : s.volume}
              className="cc-classic-input"
              onChange={(e) => setVolume(s, parseFloat(e.target.value))}
              onPointerDown={(e) => { e.stopPropagation(); dragging.current = true; }}
              onPointerUp={() => { dragging.current = false; }}
              onPointerCancel={() => { dragging.current = false; }}
              onClick={(e) => e.stopPropagation()}
            />
            <div className="cc-classic-fill" style={{ width: `${(s.is_muted ? 0 : s.volume) * 100}%` }} />
          </div>
        </div>
      ))}
    </>
  );
}

export function ConnectionsView({ kind, onBack, onOpenWindowsSettings, onBluetoothOn, lowBattery = 20, tip = () => ({}) }: Props) {
  const [networks, setNetworks] = useState<WifiNetwork[] | null>(null);
  const [devices, setDevices] = useState<BluetoothDeviceInfo[] | null>(null);
  const [outputs, setOutputs] = useState<OutputDevice[] | null>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  const [busyText, setBusyText] = useState("");
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    if (confirmRemove === null) return;
    const timer = setTimeout(() => setConfirmRemove(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirmRemove]);

  useEffect(() => {
    if (passwordFor === null) return;
    return takeKeyboard();
  }, [passwordFor]);

  const loadDevices = useCallback(async () => {
    const next = await invoke<BluetoothDeviceInfo[]>("bluetooth_devices");
    setDevices((prev) => inPlace(next, prev));
    return next;
  }, []);

  const refresh = useCallback(async () => {
    try {
      if (kind === "wifi") {
        invoke<boolean>("wifi_needs_sign_in").then(setNeedsSignIn).catch(() => {});
        setNetworks(await invoke<WifiNetwork[]>("wifi_scan"));
      }
      else if (kind === "audio") setOutputs(await invoke<OutputDevice[]>("get_audio_devices"));
      else await loadDevices();
      setError("");
    } catch (e) {
      setError(String(e));
      if (kind === "wifi") setNetworks((prev) => prev ?? []);
      else if (kind === "audio") setOutputs((prev) => prev ?? []);
      else setDevices((prev) => prev ?? []);
    }
  }, [kind, loadDevices]);

  useEffect(() => {
    void refresh();
    const timer = setVisibleInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const t = useT();
  const run = async (label: string, action: () => Promise<unknown>, text = t("connections.connecting")) => {
    setBusy(label);
    setBusyText(text);
    setActionError("");
    try {
      await action();
    } catch (e) {
      setActionError(String(e));
    } finally {
      setBusy("");
      setTimeout(() => void refresh(), 1200);
    }
  };

  const connectDevice = (device: BluetoothDeviceInfo, connected: boolean) => {
    if (device.low_energy) {
      setActionError(t("connections.selfConnects"));
      return;
    }
    void run(device.id, async () => {
      const send = () => invoke<boolean>("bluetooth_set_connected", { id: device.id, name: device.name, connected });
      if (connected && !(await invoke<boolean>("get_bluetooth_state"))) {
        await invoke("set_bluetooth_state", { enabled: true });
        onBluetoothOn?.();
      }
      let handled = false;
      // A disconnect has already waited for the link to end when it returns.
      for (let attempt = 0; attempt < (connected ? 5 : 3); attempt++) {
        handled = (await send()) || handled;
        await new Promise((resolve) => setTimeout(resolve, connected ? 2000 : 500));
        const now = (await loadDevices()).find((d) => d.id === device.id);
        if (!now && !connected) return;
        if (now?.connected === connected) return;
      }
      throw t(!handled ? "connections.selfConnects" : connected ? "connections.connectFailed" : "connections.disconnectFailed");
    }, t(connected ? "connections.connecting" : "connections.disconnecting"));
  };

  const joinNetwork = (network: WifiNetwork) => {
    if (network.connected) return;
    if (network.secured && !network.known) {
      setPasswordFor(network.ssid);
      setPassword("");
      return;
    }
    void run(network.ssid, () => invoke("wifi_connect", { ssid: network.ssid, password: null }));
  };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordFor || !password) return;
    const ssid = passwordFor;
    const key = password;
    setPasswordFor(null);
    setPassword("");
    void run(ssid, () => invoke("wifi_connect", { ssid, password: key }));
  };

  const list = kind === "wifi" ? networks : kind === "audio" ? outputs : devices;
  const loading = list === null;
  const empty = list?.length === 0;
  const title = t(kind === "wifi" ? "connections.wifi.title" : kind === "audio" ? "connections.audio.title" : "connections.bluetooth.title");
  const emptyText = t(kind === "wifi" ? "connections.wifi.empty" : kind === "audio" ? "connections.audio.empty" : "connections.bluetooth.empty");

  return (
    <div className="cv-root" onClick={(e) => e.stopPropagation()}>
      <div className="cv-header">
        <button className="cv-back" onClick={onBack} aria-label={t("common.back")}>
          <ChevronLeft size={16} />
        </button>
        <span className="cv-title">{title}</span>
        <button className="cv-link" onClick={onOpenWindowsSettings}>{t("connections.windowsSettings")}</button>
      </div>

      <div className="cv-list">
        {loading && <div className="cv-hint">{kind === "wifi" ? t("connections.scanning") : t("connections.loading")}</div>}
        {!loading && empty && !error && <div className="cv-hint">{emptyText}</div>}

        {kind === "audio" && outputs?.map((o) => (
          <div
            key={o.id}
            className={`cv-row${o.is_default ? " connected" : ""}${busy === o.id ? " busy" : ""}`}
            onClick={() => { if (!o.is_default) void run(o.id, () => invoke("set_default_audio_device", { id: o.id })); }}
          >
            <Speaker size={13} className="cv-bt-icon" />
            <span className="cv-name">{o.name}</span>
            {o.is_default ? <Check size={14} /> : <span className="cv-status">{busy === o.id ? t("connections.switching") : ""}</span>}
          </div>
        ))}

        {kind === "audio" && <AppVolumes />}

        {kind === "wifi" && needsSignIn && (
          <div className="cv-row" onClick={() => void run("sign-in", () => invoke("wifi_open_sign_in"))}>
            <LogIn size={13} className="cv-bt-icon" />
            <span className="cv-name">{t("connections.signIn")}</span>
          </div>
        )}

        {kind === "wifi" && networks?.map((n) => (
          <div key={n.ssid}>
            <div
              className={`cv-row${n.connected ? " connected" : ""}${busy === n.ssid ? " busy" : ""}`}
              onClick={() => joinNetwork(n)}
            >
              <SignalBars signal={n.signal} />
              <span className="cv-name">{n.ssid}</span>
              {n.secured && <Lock size={11} className="cv-lock" />}
              <span className="cv-status">{busy === n.ssid ? busyText : n.connected ? t("connections.connected") : n.known ? t("connections.saved") : ""}</span>
              {n.connected && (
                <button className="cv-action" onClick={(e) => { e.stopPropagation(); void run(n.ssid, () => invoke("wifi_disconnect"), t("connections.disconnecting")); }}>
                  {t("connections.disconnect")}
                </button>
              )}
              {n.known && !n.connected && (
                <button
                  className="cv-icon-btn"
                  aria-label={t("connections.forget")}
                  {...tip(t("connections.forget"))}
                  onClick={(e) => { e.stopPropagation(); void run(n.ssid, () => invoke("wifi_forget", { ssid: n.ssid }), "…"); }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
            {passwordFor === n.ssid && (
              <form className="cv-password" onSubmit={submitPassword}>
                <input
                  type="password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("connections.password")}
                  spellCheck={false}
                />
                <button type="submit" disabled={!password}>{t("connections.join")}</button>
              </form>
            )}
          </div>
        ))}

        {kind === "bluetooth" && !isLinux && (
          <div className="cv-row" onClick={() => void run("add-device", () => invoke("bluetooth_add_device"))}>
            <Plus size={13} className="cv-bt-icon" />
            <span className="cv-name">{t("connections.addDevice")}</span>
          </div>
        )}

        {kind === "bluetooth" && devices?.map((d) => (
          <div
            key={d.id}
            className={`cv-row${d.connected ? " connected" : ""}${busy === d.id ? " busy" : ""}`}
            onClick={() => { if (!d.connected && !isLinux && !busy && confirmRemove !== d.id) connectDevice(d, true); }}
          >
            <BluetoothDeviceIcon kind={d.kind} size={13} className="cv-bt-icon" />
            <span className="cv-name">{d.name}</span>
            {d.connected && d.battery != null && (
              <span className={`cv-battery${d.battery <= lowBattery ? " low" : ""}`}>
                <BatteryIcon charging={false} level={d.battery} threshold={lowBattery} />
                {percent(d.battery)}
              </span>
            )}
            <span className="cv-status">{busy === d.id ? busyText : d.connected ? t("connections.connected") : t("connections.paired")}</span>
            {d.connected && !isLinux && !d.low_energy && !busy && confirmRemove !== d.id && (
              <button className="cv-action" onClick={(e) => { e.stopPropagation(); connectDevice(d, false); }}>
                {t("connections.disconnect")}
              </button>
            )}
            {confirmRemove === d.id && (
              <button
                className="cv-action danger"
                onClick={(e) => { e.stopPropagation(); setConfirmRemove(null); void run(d.id, () => invoke("bluetooth_unpair", { id: d.id }), "…"); }}
              >
                {t("connections.removeConfirm")}
              </button>
            )}
            {!busy && (
              <button className="cv-icon-btn" aria-label={t("connections.removeDevice")} {...tip(t("connections.removeDevice"))} onClick={(e) => { e.stopPropagation(); setConfirmRemove(confirmRemove === d.id ? null : d.id); }}>
                <X size={12} />
              </button>
            )}
          </div>
        ))}
      </div>

      {(actionError || error) && <div className="cv-error">{actionError || error}</div>}
    </div>
  );
}

