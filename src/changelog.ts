import entries from "./changelog.json";
import { uiLanguage } from "./i18n";

export interface ReleaseNotes {
  added: string[];
  fixed: string[];
}

/** Newest first. The same file becomes the text of the GitHub release (scripts/release-notes.mjs). */
export const CHANGELOG: { version: string; date: string; tr: ReleaseNotes; en: ReleaseNotes; prerelease?: boolean }[] = entries;

export const notesOf = (entry: (typeof CHANGELOG)[number]) => (uiLanguage() === "tr" ? entry.tr : entry.en);
