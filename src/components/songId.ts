/** "Which song is this?" shared by the notch button and the widget. The history lives in localStorage, which every
 * Portik window shares, so a song found from the notch also shows up in the widget. */
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { readArray } from "../stored";

export type Song = { title: string; artist: string; cover: string | null; url: string | null; at: number };
export type SongState = { listening: boolean; message: string };

const KEY = "portik-song-history";
const read = () => readArray<Song>(KEY);
export const SONG_APP = "Şarkı tanı";
export const LISTENING = "Dinliyorum…";
// The notch shows these: "listening" stays up until the answer replaces it.
const toast = (title: string, body: string, icon: string | null = null, url?: string) => emit("notification-toast", { app: SONG_APP, title, body, icon, aumid: "", url });
const tell = (s: SongState) => emit("song-state", s);

export function removeSong(at: number) {
  localStorage.setItem(KEY, JSON.stringify(read().filter((s) => s.at !== at)));
  emit("song-history"); // the storage event only reaches the other windows
}

export async function identifySong() {
  tell({ listening: true, message: LISTENING });
  toast(LISTENING, "Yaklaşık 10 saniye sürer");
  try {
    const found = await invoke<Omit<Song, "at"> | null>("recognize_song");
    if (!found) {
      tell({ listening: false, message: "Şarkı tanınamadı" });
      toast("Şarkı tanınamadı", "Sözlerin ya da nakaratın çaldığı bir yerde tekrar dene");
      return;
    }
    const rest = read().filter((s) => s.title !== found.title || s.artist !== found.artist);
    localStorage.setItem(KEY, JSON.stringify([{ ...found, at: Date.now() }, ...rest].slice(0, 20)));
    tell({ listening: false, message: "" });
    toast(found.title, found.artist, found.cover, `https://music.youtube.com/search?q=${encodeURIComponent(`${found.artist} ${found.title}`)}`);
  } catch (e) {
    tell({ listening: false, message: String(e) });
    toast(String(e), "");
  }
}

export function useSongs() {
  const [songs, setSongs] = useState(read);
  const [state, setState] = useState<SongState>({ listening: false, message: "" });
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setSongs(read()); };
    window.addEventListener("storage", onStorage);
    let idle: ReturnType<typeof setTimeout> | undefined;
    const un = listen<SongState>("song-state", (e) => {
      setState(e.payload);
      setSongs(read());
      // An error or "not found" stays for a few seconds, then the labels go back to normal, unless a new search began.
      clearTimeout(idle);
      if (!e.payload.listening && e.payload.message) idle = setTimeout(() => setState({ listening: false, message: "" }), 8000);
    });
    const unHistory = listen("song-history", () => setSongs(read()));
    return () => { clearTimeout(idle); window.removeEventListener("storage", onStorage); un.then((f) => f()); unHistory.then((f) => f()); };
  }, []);
  return { songs, ...state };
}
