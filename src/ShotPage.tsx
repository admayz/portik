import "./uiEnglish";
/** The screen overlay, opened for one job: a screenshot (drag a region, mark it up, copy, save, read its text, pin or
 *  share it), picking a colour, translating the text in a region, recording it or scrolling it into a long picture. The same page shows a pinned piece
 *  in its own window. Coordinates are screen pixels. */
import './platform';
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Captions, Copy, Download, Droplets, FolderOpen, GalleryVertical, GripVertical, Highlighter, Languages, Link2, MessageCircle, Minus, Mic, MicOff, MousePointer2, MoveUpRight, Pencil, Pin, Pipette, QrCode, ScanText, Square, SquareDashedMousePointer, Type, Undo2, Video, Volume2, VolumeX, X } from "lucide-react";
import { LongShot } from "./LongShot";
import { shrink } from "./picture";
import { isLite } from "./lite";
import "./lite.css";
import "./ShotPage.css";

type Tool = "move" | "pen" | "line" | "arrow" | "rect" | "mark" | "text" | "step" | "blur";
type P = { x: number; y: number };
type Shape = "circle" | "square" | "diamond" | "pin";
type Mark = { tool: Tool; color: string; size: number; points: P[]; text?: string; shape?: Shape };
type Box = { x: number; y: number; w: number; h: number };
/** The notch gives this card more room (see App.tsx). */
type Mode = "shot" | "color" | "translate" | "record" | "long";

/** A "1" in a ring says what the tool does better than any list symbol. */
const StepIcon = () => <b className="shot-num">1</b>;

const TOOLS: [Tool, string, React.ComponentType<{ size?: number }>][] = [["move", "Seç / taşı", MousePointer2], ["pen", "Kalem", Pencil], ["line", "Çizgi", Minus], ["arrow", "Ok", MoveUpRight], ["rect", "Kutu", Square], ["mark", "Vurgula", Highlighter], ["text", "Yazı", Type], ["step", "Numaralı adım: tıkladıkça 1, 2, 3 koyar", StepIcon], ["blur", "Bulanıklaştır", Droplets]];
const COLORS = ["#ff3b30", "#ffcc00", "#34c759", "#0a84ff", "#ffffff", "#000000"];
const SIZES = [3, 6, 12];
const SHAPES: [Shape, string, string][] = [["circle", "Daire", "M8 2a6 6 0 1 1 0 12a6 6 0 1 1 0-12z"], ["square", "Kare", "M5 2.5h6a2.5 2.5 0 0 1 2.5 2.5v6a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 11V5A2.5 2.5 0 0 1 5 2.5z"], ["diamond", "Baklava", "M8 1l7 7l-7 7l-7-7z"], ["pin", "İğne: ucu tıkladığın noktayı gösterir", "M8 15.5L4.4 9.3a5 5 0 1 1 7.2 0z"]];

const box = (a: P, b: P): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

function draw(ctx: CanvasRenderingContext2D, m: Mark, source: CanvasImageSource) {
  const [a] = m.points, b = m.points[m.points.length - 1];
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = m.color;
  ctx.lineWidth = m.size;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  if (m.tool === "pen" || m.tool === "mark") {
    if (m.tool === "mark") { ctx.globalAlpha = 0.35; ctx.lineWidth = m.size * 4; ctx.lineCap = "butt"; }
    m.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (m.points.length === 1) ctx.lineTo(a.x + 0.1, a.y);
    ctx.stroke();
  } else if (m.tool === "line" || m.tool === "arrow") {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (m.tool === "arrow") {
      const angle = Math.atan2(b.y - a.y, b.x - a.x), head = m.size * 4 + 6;
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(angle) * m.size, b.y + Math.sin(angle) * m.size);
      for (const side of [-0.45, 0.45]) ctx.lineTo(b.x - head * Math.cos(angle + side), b.y - head * Math.sin(angle + side));
      ctx.fill();
    }
  } else if (m.tool === "rect") {
    const r = box(a, b);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  } else if (m.tool === "blur") {
    // Big pixels taken from the untouched screen: what was there cannot be read back from the result.
    const r = box(a, b), block = Math.round(14 * Math.max(1, devicePixelRatio));
    if (r.w > 1 && r.h > 1) {
      const small = document.createElement("canvas");
      small.width = Math.max(1, Math.round(r.w / block));
      small.height = Math.max(1, Math.round(r.h / block));
      small.getContext("2d")!.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, small.width, small.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, small.width, small.height, r.x, r.y, r.w, r.h);
    }
  } else if (m.tool === "step") {
    const r = m.size * 2 + 9;
    let cy = a.y; // where the digit sits
    if (m.shape === "square") ctx.roundRect(a.x - r * 0.95, a.y - r * 0.95, r * 1.9, r * 1.9, r * 0.35);
    else if (m.shape === "diamond") { for (const [x, y] of [[0, -1.3], [1.3, 0], [0, 1.3], [-1.3, 0]]) ctx.lineTo(a.x + x * r, a.y + y * r); ctx.closePath(); }
    else if (m.shape === "pin") {
      // A drop whose tip is exactly where the user clicked.
      cy = a.y - r * 1.7;
      const half = Math.acos(1 / 1.7);
      ctx.arc(a.x, cy, r, Math.PI / 2 + half, Math.PI / 2 - half + Math.PI * 2);
      ctx.lineTo(a.x, a.y);
      ctx.closePath();
    } else ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    ctx.fillStyle = m.color === "#ffffff" || m.color === "#ffcc00" ? "#000" : "#fff";
    ctx.font = `700 ${Math.round(r * 1.15)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(m.text ?? "", a.x, cy + 1);
  } else if (m.tool === "text" && m.text) {
    ctx.font = `600 ${m.size * 3 + 12}px "Segoe UI", sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(m.text, a.x, a.y);
  }
  ctx.restore();
}

/** Which sounds a recording takes, remembered. The microphone is off until the user turns it on. */
const savedSounds = () => ({ sound: localStorage.getItem("portik-record-sound") !== "false", mic: localStorage.getItem("portik-record-mic") === "true" });
function useSounds() {
  const [on, setOn] = useState(savedSounds);
  const toggle = (key: "sound" | "mic") => {
    const next = { ...on, [key]: !on[key] };
    localStorage.setItem(`portik-record-${key}`, String(next[key]));
    invoke("save_setting", { key: `portik-record-${key}`, value: String(next[key]) }).catch(() => { });
    setOn(next);
    return next;
  };
  const read = useCallback(() => {
    setOn(savedSounds());
    // The settings file has the last word: it may have been edited or restored.
    invoke<Record<string, unknown> | null>("load_settings").then((s) => {
      for (const key of ["portik-record-sound", "portik-record-mic"]) if (s?.[key] !== undefined) localStorage.setItem(key, String(s[key]));
      setOn(savedSounds());
    }).catch(() => { });
  }, []);
  useEffect(read, [read]);
  return [on, toggle, read] as const;
}

/** What can be done before anything is selected. Out of the way at the bottom; only a button in it takes a click. */
function Hint({ Icon, title, keys, children }: { Icon: React.ComponentType<{ size?: number }>; title: string; keys: [string, string][]; children?: React.ReactNode }) {
  return (
    <div className="shot-hint">
      <span className="shot-hint-icon"><Icon size={18} /></span>
      <b>{title}</b>
      <i />
      {keys.map(([key, does]) => <span key={key} className="shot-hint-key"><kbd>{key}</kbd>{does}</span>)}
      {children}
    </div>
  );
}

/** Which edges of the selection are under the pointer ("nw", "e", "" inside), or null outside. */
function grip(s: Box, p: P, near: number): string | null {
  if (p.x < s.x - near || p.x > s.x + s.w + near || p.y < s.y - near || p.y > s.y + s.h + near) return null;
  const v = Math.abs(p.y - s.y) <= near ? "n" : Math.abs(p.y - s.y - s.h) <= near ? "s" : "";
  const h = Math.abs(p.x - s.x) <= near ? "w" : Math.abs(p.x - s.x - s.w) <= near ? "e" : "";
  return v + h;
}

function Shot() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const base = useRef<HTMLCanvasElement>(document.createElement("canvas"));
  const [frame, setFrame] = useState(0); // bumps when a new screen arrives
  const [sel, setSel] = useState<Box | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [live, setLive] = useState<Mark | null>(null);
  const [tool, setTool] = useState<Tool>("move");
  const [color, setColor] = useState(() => localStorage.getItem("shot-color") || COLORS[0]);
  const [shape, setShape] = useState<Shape>(() => (localStorage.getItem("shot-shape") as Shape) || "circle");
  useEffect(() => { localStorage.setItem("shot-color", color); localStorage.setItem("shot-shape", shape); }, [color, shape]);
  const [size, setSize] = useState(SIZES[0]);
  const [typing, setTyping] = useState<P | null>(null);
  const [dragging, setDragging] = useState(false); // the toolbar hides while the selection is being dragged
  const [mode, setMode] = useState<Mode>("shot");
  const picking = mode === "color";
  const [linking, setLinking] = useState(false); // asking how long a link should live
  const [translation, setTranslation] = useState<{ text?: string; error?: string } | null>(null); // {} while waiting
  const asked = useRef(0); // which translation request is current
  const [barAt, setBarAt] = useState<{ left: number; top: number } | null>(null); // where the user dragged the toolbar
  const barDrag = useRef<{ dx: number; dy: number } | null>(null);
  const [under, setUnder] = useState<{ x: number; y: number; hex: string } | null>(null); // the pixel being picked
  const [sounds, toggleSound, readSounds] = useSounds();
  const drag = useRef<{ from: P; sel: Box | null; grip: string | null } | null>(null);
  const scale = () => base.current.width / window.innerWidth;
  const screen = (): Box => ({ x: 0, y: 0, w: base.current.width, h: base.current.height });
  const whole = !!sel && sel.w === base.current.width && sel.h === base.current.height;

  const dropTranslation = () => { asked.current++; setTranslation(null); };
  const reset = () => { setSel(null); setMarks([]); setLive(null); setTool("move"); setTyping(null); setDragging(false); setLinking(false); setBarAt(null); setUnder(null); dropTranslation(); drag.current = null; };
  const load = useCallback(async () => {
    const bytes = await invoke<ArrayBuffer>("shot_frame");
    if (bytes.byteLength < 8) return;
    const head = new DataView(bytes);
    const w = head.getUint32(0, true), h = head.getUint32(4, true);
    base.current.width = w;
    base.current.height = h;
    base.current.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(bytes, 8), w, h), 0, 0);
    reset();
    // This window does not take the theme, so it reads the switch each time it is opened.
    document.documentElement.classList.toggle("lite", isLite());
    readSounds(); // the recording's own window may have changed them since
    setMode(await invoke<Mode>("shot_mode"));
    setFrame((f) => f + 1);
    // A hidden window draws no frames, so this cannot wait for requestAnimationFrame.
    setTimeout(() => invoke("on_demand_window_ready").catch(() => { }), 30);
  }, []);
  useEffect(() => {
    load();
    const un = listen("shot-new", () => load());
    return () => { un.then((f) => f()); };
  }, [load]);

  useEffect(() => {
    const c = canvas.current!;
    if (!base.current.width) return;
    if (c.width !== base.current.width || c.height !== base.current.height) { c.width = base.current.width; c.height = base.current.height; }
    const ctx = c.getContext("2d")!;
    ctx.drawImage(base.current, 0, 0);
    for (const m of live ? [...marks, live] : marks) draw(ctx, m, base.current);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    if (!sel) { ctx.fillRect(0, 0, c.width, c.height); return; }
    ctx.fillRect(0, 0, c.width, sel.y);
    ctx.fillRect(0, sel.y + sel.h, c.width, c.height - sel.y - sel.h);
    ctx.fillRect(0, sel.y, sel.x, sel.h);
    ctx.fillRect(sel.x + sel.w, sel.y, c.width - sel.x - sel.w, sel.h);
    const s = scale();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = s;
    ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
    ctx.fillStyle = "#fff";
    for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) if (x !== 0.5 || y !== 0.5) ctx.fillRect(sel.x + sel.w * x - 4 * s, sel.y + sel.h * y - 4 * s, 8 * s, 8 * s);
  }, [frame, sel, marks, live]);

  const close = useCallback(() => {
    reset();
    canvas.current!.getContext("2d")!.clearRect(0, 0, canvas.current!.width, canvas.current!.height);
    base.current.width = 0;
    invoke("popup_hide").catch(() => { });
  }, []);

  const hexAt = (p: P) => "#" + [...base.current.getContext("2d")!.getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();

  /** The chosen part with its marks, as PNG; nothing chosen means the whole screen. */
  const render = useCallback(async () => {
    const area = sel ?? { x: 0, y: 0, w: base.current.width, h: base.current.height };
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(area.w));
    out.height = Math.max(1, Math.round(area.h));
    const ctx = out.getContext("2d")!;
    ctx.translate(-area.x, -area.y);
    ctx.drawImage(base.current, 0, 0);
    for (const m of marks) draw(ctx, m, base.current);
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
    return blob && { area, bytes: new Uint8Array(await blob.arrayBuffer()) };
  }, [sel, marks]);

  const finish = useCallback(async (to: "copy" | "save" | "text" | "qr" | "pin" | "link", days = 1) => {
    const made = await render();
    if (!made) return;
    const { area, bytes } = made;
    close();
    await invoke("shot_done", bytes, { headers: { to, x: String(Math.round(area.x)), y: String(Math.round(area.y)), days: String(days) } }).catch((e) => emit("notification-toast", { app: "Ekran görüntüsü", title: "Alınamadı", body: String(e), icon: null, aumid: "" }));
  }, [render, close]);

  const askAbout = async () => {
    const made = await render();
    if (!made) return;
    const text = await shrink(new Blob([made.bytes], { type: "image/png" }));
    await invoke("notch_fill", { tab: "ask", kind: "picture", text }).catch(() => { });
    close();
  };

  const translate = async () => {
    const mine = ++asked.current;
    setLinking(false);
    setTranslation({});
    const made = await render();
    if (!made) return;
    const answer = await invoke<string>("shot_translate", made.bytes).then((text) => ({ text }), (e) => ({ error: String(e) }));
    if (asked.current !== mine) return; // the selection may have changed while waiting
    if ("text" in answer) {
      // The answer belongs in the notch, and on the clipboard.
      await invoke("copy_to_clipboard", { text: answer.text }).catch(() => { });
      await invoke("notch_fill", { tab: "translate", kind: "result", text: answer.text }).catch(() => { });
      return close();
    }
    setTranslation(answer);
  };

  const copyTranslation = useCallback(() => {
    const text = translation?.text;
    if (!text) return;
    close();
    invoke("copy_to_clipboard", { text }).catch(() => { });
  }, [translation, close]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing) return;
      const copy = e.key === "Enter" || (e.ctrlKey && e.key.toLowerCase() === "c");
      if (e.key === "Escape") close();
      else if (mode === "translate" && copy) copyTranslation();
      else if (mode === "record" && copy) record(screen());
      else if (mode === "long" && copy) scrollOver(screen());
      else if (mode !== "shot") return;
      else if (copy) finish("copy");
      else if (e.ctrlKey && e.key.toLowerCase() === "s") finish("save");
      else if (e.ctrlKey && e.key.toLowerCase() === "z") setMarks((m) => m.slice(0, -1));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [typing, mode, close, finish, copyTranslation, sounds]);

  /** Closes the overlay and records the chosen part until stopped. */
  const record = (area: Box) => {
    close();
    invoke("record_start", { x: Math.round(area.x), y: Math.round(area.y), w: Math.round(area.w), h: Math.round(area.h), ...sounds }).catch((e) => emit("notification-toast", { app: "Ekran kaydı", title: "Başlamadı", body: String(e), icon: null, aumid: "" }));
  };

  /** Closes the overlay, scrolls the chosen part and joins what it shows. */
  const scrollOver = (area: Box) => {
    close();
    invoke("long_start", { x: Math.round(area.x), y: Math.round(area.y), w: Math.round(area.w), h: Math.round(area.h) }).catch((e) => emit("notification-toast", { app: "Ekran görüntüsü", title: "Uzun görüntü alınamadı", body: String(e), icon: null, aumid: "" }));
  };

  // Translating, recording and scrolling need no button: they start when the selection is let go.
  useEffect(() => {
    if (mode === "long" && !dragging && sel && sel.w >= 5 && sel.h >= 5) scrollOver(sel);
    if (mode === "record" && !dragging && sel && sel.w >= 5 && sel.h >= 5) record(sel);
    if (mode === "translate" && !dragging && sel && sel.w >= 5 && sel.h >= 5) translate();
  }, [dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  const point = (e: React.PointerEvent): P => ({ x: e.clientX * scale(), y: e.clientY * scale() });
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || typing) return;
    const p = point(e);
    if (picking) {
      const hex = hexAt(p);
      close();
      invoke("shot_color", { hex }).catch(() => { });
      return;
    }
    canvas.current!.setPointerCapture(e.pointerId);
    let g = sel ? grip(sel, p, 8 * scale()) : null;
    if (g === "" && whole && tool === "move") g = null; // the whole screen cannot be moved, so dragging picks an area
    // Drawing tools work inside the selection; its edges and everything outside still select.
    if (tool !== "move" && sel && g === "") {
      // Without preventDefault the click itself takes the focus back from the text box, closing it at once.
      if (tool === "text") { e.preventDefault(); return setTyping(p); }
      // Numbers go up with each click; undoing one frees its number again.
      if (tool === "step") return setMarks((m) => [...m, { tool, color, shape, size: size * scale(), points: [p], text: String(m.filter((x) => x.tool === "step").length + 1) }]);
      setLive({ tool, color, size: size * scale(), points: [p] });
    } else {
      drag.current = { from: p, sel, grip: g };
      setDragging(true);
      setLinking(false);
      dropTranslation();
      if (g === null) { setSel({ x: p.x, y: p.y, w: 0, h: 0 }); if (!whole) setMarks([]); setTool("move"); setBarAt(null); }
    }
  };
  const move = (e: React.PointerEvent) => {
    const p = point(e);
    if (picking) { canvas.current!.style.cursor = "crosshair"; return setUnder({ x: e.clientX, y: e.clientY, hex: hexAt(p) }); }
    if (live) return setLive({ ...live, points: live.tool === "pen" || live.tool === "mark" ? [...live.points, p] : [live.points[0], p] });
    const d = drag.current;
    if (!d) {
      const g = sel ? grip(sel, p, 8 * scale()) : null;
      canvas.current!.style.cursor = g === null || (g === "" && whole && tool === "move") ? "crosshair" : g ? `${g}-resize` : tool === "move" ? "move" : tool === "text" ? "text" : "crosshair";
      return;
    }
    if (d.grip === null || !d.sel) return setSel(box(d.from, p));
    const dx = p.x - d.from.x, dy = p.y - d.from.y, s = d.sel;
    if (d.grip === "") {
      const x = Math.max(0, Math.min(base.current.width - s.w, s.x + dx)), y = Math.max(0, Math.min(base.current.height - s.h, s.y + dy));
      return setSel({ ...s, x, y });
    }
    const a = { x: s.x, y: s.y }, b = { x: s.x + s.w, y: s.y + s.h };
    if (d.grip.includes("w")) a.x = p.x;
    if (d.grip.includes("e")) b.x = p.x;
    if (d.grip.includes("n")) a.y = p.y;
    if (d.grip.includes("s")) b.y = p.y;
    setSel(box(a, b));
  };
  const up = () => {
    if (live) { setMarks((m) => [...m, live]); setLive(null); }
    drag.current = null;
    setDragging(false);
    setSel((s) => (s && (s.w < 5 || s.h < 5) ? (mode === "shot" && marks.length ? screen() : null) : s)); // a stray click must not strand the numbers
  };
  const commit = (value: string) => {
    if (typing && value.trim()) setMarks((m) => [...m, { tool: "text", color, size: size * scale(), points: [typing], text: value }]);
    setTyping(null);
  };

  // The translation goes beside the selection, on whichever side has room.
  const panel = sel && !dragging && translation && (() => {
    const s = scale(), w = 360, right = (sel.x + sel.w) / s + 12, left = sel.x / s - w - 12;
    return { left: right + w < window.innerWidth ? right : left > 0 ? left : window.innerWidth - w - 12, top: Math.max(12, Math.min(sel.y / s, window.innerHeight - 340)), width: w };
  })();

  // Dragging the toolbar by anything that is not a button moves it, kept on screen.
  const barDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, .shot-link, .shot-steps")) return;
    const r = e.currentTarget.getBoundingClientRect();
    barDrag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const barMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = barDrag.current, r = e.currentTarget.getBoundingClientRect();
    if (!d) return;
    setBarAt({ left: Math.max(0, Math.min(window.innerWidth - r.width, e.clientX - d.dx)), top: Math.max(0, Math.min(window.innerHeight - r.height, e.clientY - d.dy)) });
  };

  // The toolbar sits under the selection, else above it, else (the whole screen is chosen) well clear of the bottom edge.
  const bar = sel && !dragging && mode === "shot" && (() => {
    if (barAt) return barAt;
    const s = scale(), w = 820;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, (sel.x + sel.w) / s - w));
    const below = (sel.y + sel.h) / s + 8;
    const above = sel.y / s - 54;
    return { left, top: below + 46 < window.innerHeight - 8 ? below : above >= 8 ? above : window.innerHeight - 140 };
  })();

  return (
    <div className="shot">
      <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onDoubleClick={() => sel && mode === "shot" && tool === "move" && finish("copy")} />
      {!sel && mode === "shot" && frame > 0 && (
        <Hint Icon={SquareDashedMousePointer} title="Alanı sürükleyerek seç" keys={[["Enter", "Tüm ekran"], ["Esc", "Kapat"]]}>
          <button title="Tüm ekranı seçip numaralandır" onClick={() => { setSel(screen()); setTool("step"); }}><StepIcon />Numara</button>
          <button title="Sayfayı kaydırarak tek uzun görüntü al" onClick={() => setMode("long")}><GalleryVertical size={15} />Uzun görüntü</button>
        </Hint>
      )}
      {!sel && mode === "record" && <Hint Icon={Video} title="Kaydedilecek alanı seç" keys={[["Enter", "Tüm ekran"], ["Alt+Shift+V", "Kaydı durdurur"], ["Esc", "Kapat"]]}>
        <span className="shot-sounds">
          <button className={sounds.sound ? "on" : ""} aria-pressed={sounds.sound} title="Bilgisayarda çalan sesi kaydet" onClick={() => toggleSound("sound")}>{sounds.sound ? <Volume2 size={15} /> : <VolumeX size={15} />}Bilgisayar sesi</button>
          <button className={sounds.mic ? "on" : ""} aria-pressed={sounds.mic} title="Mikrofonu da kaydet" onClick={() => toggleSound("mic")}>{sounds.mic ? <Mic size={15} /> : <MicOff size={15} />}Mikrofon</button>
        </span>
      </Hint>}
      {!sel && mode === "long" && <Hint Icon={GalleryVertical} title="Kayan bölümü seç, sayfa kendisi kayar" keys={[["Enter", "Tüm ekran"], ["Esc", "Kapat"]]} />}
      {!sel && mode === "translate" && <Hint Icon={Languages} title="Çevirmek istediğin yazıyı seç" keys={[["Esc", "Kapat"]]} />}
      {sel && <div className="shot-size" style={{ left: sel.x / scale(), top: Math.max(0, sel.y / scale() - 24) }}>{Math.round(sel.w)} × {Math.round(sel.h)}</div>}
      {picking && !under && <Hint Icon={Pipette} title="Rengini almak istediğin noktaya tıkla" keys={[["Esc", "Kapat"]]} />}
      {picking && under && (
        <div className="shot-pick" style={{ left: Math.min(under.x + 16, window.innerWidth - 110), top: Math.min(under.y + 16, window.innerHeight - 36) }}><b style={{ background: under.hex }} />{under.hex}</div>
      )}
      {typing && (
        <input className="shot-text" autoFocus style={{ left: typing.x / scale(), top: typing.y / scale(), color, fontSize: (size * 3 + 12) }}
          onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commit(e.currentTarget.value); if (e.key === "Escape") setTyping(null); }} />
      )}
      {panel && (
        <div className="shot-tr" style={panel}>
          <header><Languages size={14} /><b>Çeviri</b><button aria-label="Çeviriyi kapat" onClick={mode === "translate" ? close : dropTranslation}><X size={14} /></button></header>
          <p className={translation!.text ? "" : "quiet"}>{translation!.text ?? translation!.error ?? "Çevriliyor…"}</p>
          {translation!.text && <button className="copy" onClick={copyTranslation}><Copy size={14} />Çeviriyi kopyala</button>}
        </div>
      )}
      {bar && (
        <div className="shot-bar" style={bar} onPointerDown={barDown} onPointerMove={barMove} onPointerUp={() => (barDrag.current = null)}>
          <span className="shot-grip" title="Sürükleyip taşı"><GripVertical size={16} /></span>
          {TOOLS.map(([id, name, Icon]) => <button key={id} className={tool === id ? "on" : ""} title={name} aria-label={name} onClick={() => setTool(id)}><Icon size={16} /></button>)}
          <i />
          {COLORS.map((c) => <button key={c} className={`dot${color === c ? " on" : ""}`} title={c} aria-label={`Renk ${c}`} onClick={() => setColor(c)}><b style={{ background: c }} /></button>)}
          <button title="Kalınlık" aria-label="Kalınlık" onClick={() => setSize(SIZES[(SIZES.indexOf(size) + 1) % SIZES.length])}><b className="shot-dot" style={{ width: size + 3, height: size + 3 }} /></button>
          <i />
          <button title="Yazıyı kopyala" aria-label="Yazıyı kopyala" onClick={() => finish("text")}><ScanText size={16} /></button>
          <button title="QR kodu oku" aria-label="QR kodu oku" onClick={() => finish("qr")}><QrCode size={16} /></button>
          <button title="Sor'da bu resmi sor" aria-label="Sor'da bu resmi sor" onClick={askAbout}><MessageCircle size={16} /></button>
          <button title="Bu alanı kaydırarak uzun görüntü al" aria-label="Uzun görüntü" onClick={() => scrollOver(sel!)}><GalleryVertical size={16} /></button>
          <button title="Bu alanı video kaydet" aria-label="Video kaydet" onClick={() => record(sel!)}><Video size={16} /></button>
          <button title="Ekrana iğnele" aria-label="Ekrana iğnele" onClick={() => finish("pin")}><Pin size={16} /></button>
          <button className={linking ? "on" : ""} title="Bağlantı al (internete yükler)" aria-label="Bağlantı al" onClick={() => setLinking((l) => !l)}><Link2 size={16} /></button>
          {tool === "step" && !linking && (
            <div className={`shot-steps${bar.top > 120 ? " up" : ""}`}>
              {SHAPES.map(([id, name, path]) => <button key={id} className={shape === id ? "on" : ""} title={name} aria-label={name} onClick={() => setShape(id)}><svg width="18" height="18" viewBox="0 0 16 16"><path d={path} fill={color} stroke="#fff" strokeWidth="1" /></svg></button>)}
              <span>Tıkla: 1, 2, 3… Renk ve boyut yukarıdan</span>
            </div>
          )}
          {linking && (
            <div className={`shot-link${bar.top > 120 ? " up" : ""}`}>
              <span>Görüntü internete yüklenir. Bağlantıyı bilen görebilir.</span>
              <div>{([[1, "1 gün"], [7, "7 gün"], [0, "Silene kadar"]] as const).map(([d, label]) => <button key={d} onClick={() => finish("link", d)}>{label}</button>)}</div>
            </div>
          )}
          <button title="Geri al (Ctrl+Z)" aria-label="Geri al" disabled={!marks.length} onClick={() => setMarks((m) => m.slice(0, -1))}><Undo2 size={16} /></button>
          <button title="Kaydet (Ctrl+S)" aria-label="Kaydet" onClick={() => finish("save")}><Download size={16} /></button>
          <button className="go" title="Kopyala (Enter)" aria-label="Kopyala" onClick={() => finish("copy")}><Copy size={16} /></button>
          <button title="Kapat (Esc)" aria-label="Kapat" onClick={close}><X size={16} /></button>
        </div>
      )}
    </div>
  );
}

/** A pinned piece: drag to move; double click or Esc closes, Ctrl+C copies. */
function Pinned() {
  const [picture, setPicture] = useState<{ url: string; bytes: Uint8Array } | null>(null);
  useEffect(() => {
    invoke<ArrayBuffer>("shot_pin_image").then((b) => setPicture({ url: URL.createObjectURL(new Blob([b], { type: "image/png" })), bytes: new Uint8Array(b) })).catch(() => { });
  }, []);
  const close = () => invoke("shot_unpin").catch(() => { });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.ctrlKey && e.key.toLowerCase() === "c" && picture) invoke("shot_done", picture.bytes, { headers: { to: "copy" } }).catch(() => { });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [picture]);
  return (
    <div className="pin" title="Sürükle · çift tıkla kapat" onMouseMove={(e) => { if (e.buttons === 1) appWindow.startDragging(); }} onDoubleClick={close}>
      {picture && <img src={picture.url} alt="İğnelenen ekran görüntüsü" draggable={false} />}
      <button aria-label="Kapat" onClick={close}><X size={14} /></button>
    </div>
  );
}

/** The small window of a screen recording: time and stop while it runs, then what to do with the file. */
function Recording() {
  const [s, setS] = useState<{ seconds: number; file: string | null; error: string | null; size: number; soundFailed: boolean; micFailed: boolean }>({ seconds: 0, file: null, error: null, size: 0, soundFailed: false, micFailed: false });
  const [sounds, toggleSound] = useSounds();
  const change = (key: "sound" | "mic") => { const next = toggleSound(key); invoke("record_sound", next).catch(() => { }); };
  const [sent, setSent] = useState(false);
  const done = !!(s.file || s.error);
  useEffect(() => {
    if (done) return;
    const id = setInterval(() => invoke<typeof s>("record_status").then(setS).catch(() => { }), 500);
    return () => clearInterval(id);
  }, [done]);
  const close = () => invoke("record_close").catch(() => { });
  const time = `${Math.floor(s.seconds / 60)}:${String(s.seconds % 60).padStart(2, "0")}`;
  const soundName = !sounds.sound ? "Bilgisayar sesi kapalı" : s.soundFailed ? "Bilgisayar sesi alınamıyor" : "Bilgisayar sesi kaydediliyor";
  const micName = !sounds.mic ? "Mikrofon kapalı" : s.micFailed ? "Mikrofona ulaşılamıyor" : "Mikrofon kaydediliyor";
  const big = s.size > 100_000_000; // what the share server takes
  const link = (time: string) => (big ? "Video 100 MB'tan büyük, bağlantı alınamaz" : `Videoyu yükler, bağlantıyı kopyalar (${time})`);
  return (
    <div className="rec">
      {!done && <><i /><b>{time}</b><span>Kaydediliyor</span>
        <button className={`sound${sounds.sound ? s.soundFailed ? " bad" : " on" : ""}`} aria-pressed={sounds.sound} title={soundName} aria-label={soundName} onClick={() => change("sound")}>{sounds.sound && !s.soundFailed ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
        <button className={`sound${sounds.mic ? s.micFailed ? " bad" : " on" : ""}`} aria-pressed={sounds.mic} title={micName} aria-label={micName} onClick={() => change("mic")}>{sounds.mic && !s.micFailed ? <Mic size={15} /> : <MicOff size={15} />}</button>
        <button className="stop" onClick={() => invoke("record_stop")}><Square size={13} fill="currentColor" />Durdur</button></>}
      {s.error && <><span title={s.error}>Kayıt yapılamadı</span><button aria-label="Kapat" onClick={close}><X size={14} /></button></>}
      {s.file && <>
        <b title={s.file}>{time}</b><span>{s.size >= 1048576 ? `${(s.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(s.size / 1024))} KB`}</span>
        <button disabled={sent || big} title={link("1 gün")} onClick={() => { setSent(true); invoke("record_share", { days: 1 }).catch(() => setSent(false)); }}><Link2 size={14} />1 gün</button>
        <button disabled={sent || big} title={link("7 gün")} onClick={() => { setSent(true); invoke("record_share", { days: 7 }).catch(() => setSent(false)); }}><Link2 size={14} />7 gün</button>
        <button title="Klasörde göster" onClick={() => invoke("record_reveal")}><FolderOpen size={14} />Klasör</button>
        <button title="Kaydın sesini yazıya dök" onClick={() => invoke("record_transcript")}><Captions size={14} />Yazıya dök</button>
        <button aria-label="Kapat" onClick={close}><X size={14} /></button>
      </>}
    </div>
  );
}

const appWindow = getCurrentWebviewWindow();
document.addEventListener("contextmenu", (e) => e.preventDefault());
createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary>{appWindow.label === "rec" ? <Recording /> : appWindow.label === "long" ? <LongShot /> : appWindow.label.startsWith("pin-") ? <Pinned /> : <Shot />}</Boundary></StrictMode>);
