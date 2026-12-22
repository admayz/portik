import { matches } from "./textTools";

onmessage = (e: MessageEvent<{ pattern: string; flags: string; text: string }>) => {
  try {
    postMessage({ found: matches(e.data.pattern, e.data.flags, e.data.text) });
  } catch (error) {
    postMessage({ error: (error as Error).message });
  }
};
