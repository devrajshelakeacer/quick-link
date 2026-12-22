import React from 'react';
import { Monitor, Smartphone, Tablet } from 'lucide-react';
import type { DeviceType } from '../../packages/shared/index.ts';

export const DeviceIcon: React.FC<{ type: DeviceType; className?: string }> = ({
  type,
  className = 'w-5 h-5',
}) => {
  if (type === 'mobile') return <Smartphone className={className} aria-hidden="true" />;
  if (type === 'tablet') return <Tablet className={className} aria-hidden="true" />;
  return <Monitor className={className} aria-hidden="true" />;
};
