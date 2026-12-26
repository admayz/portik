import MixerSvg from "./svg/mixer.svg?react";

interface MixerIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function MixerIcon({ size = 16, className, style }: MixerIconProps) {
  return <MixerSvg width={size} height={size} className={className} style={style} />;
}
