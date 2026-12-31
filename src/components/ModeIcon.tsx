import { Briefcase, Clapperboard, Gamepad2, GraduationCap, House, Users, type LucideIcon } from "lucide-react";
import type { ModeIconName } from "../modes";

export const MODE_LOOKS: Record<ModeIconName, [LucideIcon, string]> = {
  work: [Briefcase, "İş"], game: [Gamepad2, "Oyun"], study: [GraduationCap, "Ders"], film: [Clapperboard, "Film"], meeting: [Users, "Toplantı"], home: [House, "Ev"],
};

export function ModeIcon({ name, size = 16 }: { name: ModeIconName; size?: number }) {
  const [Icon] = MODE_LOOKS[name];
  return <Icon size={size} strokeWidth={1.75} />;
}
