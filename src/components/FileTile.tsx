/** A file's kind as a coloured tile, told from its extension. */
import { Archive, AppWindow, Disc, File, FileText, Film, Image, Music } from "lucide-react";

const KINDS = [
  [/\.(mp4|m4v|mkv|webm|avi|mov|wmv|asf|flv|ts|3gp)$/i, Film, "#f87171"],
  [/\.(mp3|m4a|aac|flac|wav|ogg|opus|wma|ac3)$/i, Music, "#f472b6"],
  [/\.(png|jpe?g|gif|webp|svg|bmp|ico|tiff?|hei[cf]|avif)$/i, Image, "#34d399"],
  [/\.(zip|rar|7z|gz|tar|xz)$/i, Archive, "#fbbf24"],
  [/\.(iso|img)$/i, Disc, "#a78bfa"],
  [/\.(exe|msi|msix)$/i, AppWindow, "#22d3ee"],
  [/\.(pdf|docx?|pptx?|xlsx?|od[tsp]|rtf|csv|txt|md|html?)$/i, FileText, "#fb923c"],
] as const;

export function FileTile({ name }: { name: string }) {
  const [, Icon, color] = KINDS.find(([re]) => re.test(name)) ?? [null, File, "#38bdf8"];
  return <span className="ui-tile" style={{ ["--tool" as string]: color }}><Icon size={17} strokeWidth={1.75} /></span>;
}
