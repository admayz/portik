import VolumeLowSvg from './svg/volume-low.svg?react';

interface VolumeLowIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function VolumeLowIcon({ size = 12, className, style }: VolumeLowIconProps) {
  return <VolumeLowSvg width={size} height={size} className={className} style={style} />;
}
