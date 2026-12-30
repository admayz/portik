import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { Headphones, Monitor, Speaker } from "lucide-react";

export type OutDevice = { id: string; name: string; is_default: boolean };

export function useAudioOutputs() {
  const [devices, setDevices] = useState<OutDevice[]>([]);
  const load = useCallback(() => invoke<OutDevice[]>("get_audio_devices").then(setDevices).catch(() => { }), []);
  useEffect(() => { load(); }, [load]);
  const pick = (id: string) => {
    setDevices((d) => d.map((x) => ({ ...x, is_default: x.id === id })));
    return invoke("set_default_audio_device", { id }).then(load).catch(load);
  };
  return { devices, current: devices.find((d) => d.is_default), pick };
}

export const iconFor = (name: string) => {
  const n = name.toLowerCase();
  return /head|kulak|buds|airpods|steelseries|arctis|gaming/.test(n) ? Headphones : /monitor|hdmi|display|nvidia|tv/.test(n) ? Monitor : Speaker;
};
