import VolumeHighSvg from './svg/volume-high.svg?react';

interface VolumeHighIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function VolumeHighIcon({ size = 12, className, style }: VolumeHighIconProps) {
  return <VolumeHighSvg width={size} height={size} className={className} style={style} />;
}
