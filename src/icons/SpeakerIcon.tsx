import VolumeMediumSvg from './svg/volume-medium.svg?react';
import VolumeMutedSvg from './svg/volume-muted.svg?react';

interface SpeakerIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
  muted?: boolean;
}

export function SpeakerIcon({ size = 24, className, style, muted }: SpeakerIconProps) {
  return muted
    ? <VolumeMutedSvg width={size} height={size} className={className} style={style} />
    : <VolumeMediumSvg width={size} height={size} className={className} style={style} />;
}
