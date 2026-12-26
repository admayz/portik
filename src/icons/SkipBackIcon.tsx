import BackwardSvg from './svg/skip-back.svg?react';

interface SkipBackIconProps {
  size?: number;
  className?: string;
}

export function SkipBackIcon({ size = 28, className }: SkipBackIconProps) {
  return <BackwardSvg width={size} height={size / 2} className={className} />;
}
