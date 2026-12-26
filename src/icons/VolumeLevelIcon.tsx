import VolumeMutedSvg from './svg/volume-muted.svg?react';
import VolumeLowSvg from './svg/volume-low.svg?react';
import VolumeMediumSvg from './svg/volume-medium.svg?react';
import VolumeHighSvg from './svg/volume-high.svg?react';

interface VolumeLevelIconProps {
  level: number;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function VolumeLevelIcon({ level, size = 12, className, style }: VolumeLevelIconProps) {
  const Icon = level <= 0 ? VolumeMutedSvg : level < 0.34 ? VolumeLowSvg : level < 0.67 ? VolumeMediumSvg : VolumeHighSvg;
  return <Icon width={size} height={size} className={className} style={style} />;
}
