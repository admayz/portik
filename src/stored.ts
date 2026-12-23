/** A list kept in localStorage; damaged or wrong-shaped data reads as empty instead of taking the window down. */
export function readArray<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((x) => x !== null && typeof x === "object") : [];
  } catch {
    return [];
  }
}
