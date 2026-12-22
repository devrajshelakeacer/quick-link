import React from 'react';
import type { DeviceType } from '../../packages/shared/index.ts';
import { DesktopIcon, MobileIcon, TabletIcon } from './Icons.tsx';

export const DeviceIcon: React.FC<{ type: DeviceType; className?: string }> = ({ type, className = 'w-5 h-5' }) => {
  if (type === 'mobile') return <MobileIcon className={className} />;
  if (type === 'tablet') return <TabletIcon className={className} />;
  return <DesktopIcon className={className} />;
};
