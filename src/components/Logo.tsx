import React from 'react';

interface LogoMarkProps {
  className?: string;
}

export const QuickSyncLogoMark: React.FC<LogoMarkProps> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="32" height="32" className="fill-[#111110] dark:fill-[#F2F1EC]" />
    <path d="M7 11.5H23.5L19.5 7.5" stroke="#FF4F17" strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter" />
    <path
      d="M25 20.5H8.5L12.5 24.5"
      className="stroke-[#F2F1EC] dark:stroke-[#111110]"
      strokeWidth="2.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
  </svg>
);
