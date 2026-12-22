import React from 'react';

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

const baseProps = (className?: string, size?: number) => ({
  viewBox: '0 0 24 24',
  width: size,
  height: size,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'square' as const,
  strokeLinejoin: 'miter' as const,
  className: className ?? 'w-5 h-5',
  'aria-hidden': true as const,
});

export const HomeIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M3 10.5L12 3l9 7.5" />
    <path d="M5.5 9v11.5h13V9" />
    <path d="M10 20.5v-5.5h4v5.5" />
  </svg>
);

export const PairQrIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <path d="M14 14h3v3h-3zM21 14v3M14 21h3M18 18h3v3" />
    <rect x="5.75" y="5.75" width="1.5" height="1.5" fill="currentColor" stroke="none" />
    <rect x="16.75" y="5.75" width="1.5" height="1.5" fill="currentColor" stroke="none" />
    <rect x="5.75" y="16.75" width="1.5" height="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export const SendArrowIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M6 18L18 6" />
    <path d="M9 6h9v9" />
  </svg>
);

export const ReceiveArrowIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M18 6L6 18" />
    <path d="M15 18H6V9" />
  </svg>
);

export const HistoryClockIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="3.5" y="3.5" width="17" height="17" />
    <path d="M12 7.5v5l3.5 2.5" />
  </svg>
);

export const ArrowRightIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M4 12h15" />
    <path d="M13 6l6 6-6 6" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M12 4.5v15M4.5 12h15" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M4.5 12.5l5 5 10-11" />
  </svg>
);

export const CopyIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="8.5" y="8.5" width="11.5" height="11.5" />
    <path d="M15.5 8.5V4H4v11.5h4.5" />
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
  </svg>
);

export const RefreshIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9" />
    <path d="M19.5 4.5V9H15" />
  </svg>
);

export const RetryIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
    <path d="M4.5 4.5V9H9" />
  </svg>
);

export const DisconnectIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M10 14L4 20M20 4l-6 6" />
    <path d="M8.5 10.5l5 5M13.5 8.5l2-2M6.5 17.5l2-2" />
    <path d="M4 4l16 16" strokeWidth="1.5" />
  </svg>
);

export const UploadIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M12 15.5V4M7 9l5-5 5 5" />
    <path d="M4 15.5v4.5h16v-4.5" />
  </svg>
);

export const DownloadIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M12 4v11.5M7 10.5l5 5 5-5" />
    <path d="M4 15.5v4.5h16v-4.5" />
  </svg>
);

export const ExternalLinkIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M14 4h6v6M20 4l-9 9" />
    <path d="M10 6H4v14h14v-6" />
  </svg>
);

export const FileClipIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M5 3.5h9l5 5v12H5z" />
    <path d="M14 3.5v5h5" />
  </svg>
);

export const TextDocIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="4" y="3.5" width="16" height="17" />
    <path d="M8 8.5h8M8 12h8M8 15.5h5" />
  </svg>
);

export const LinkChainIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M9.5 14.5l5-5" />
    <path d="M13 6.5l1.5-1.5a4 4 0 0 1 5.5 5.5L18.5 12" />
    <path d="M11 17.5L9.5 19A4 4 0 0 1 4 13.5L5.5 12" />
  </svg>
);

export const DesktopIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="3" y="4.5" width="18" height="12" />
    <path d="M8.5 19.5h7M12 16.5v3" />
  </svg>
);

export const MobileIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="6.5" y="2.5" width="11" height="19" />
    <path d="M11 18h2" />
  </svg>
);

export const TabletIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="4.5" y="2.5" width="15" height="19" />
    <path d="M11 18.5h2" />
  </svg>
);

export const ShieldVerifiedIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6l8-3z" />
    <path d="M8.5 12l2.5 2.5 4.5-5" />
  </svg>
);

export const ShieldAlertIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6l8-3z" />
    <path d="M12 8.5v4.5M12 16h.01" />
  </svg>
);

export const LockNodeIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="4.5" y="10.5" width="15" height="10" />
    <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    <rect x="11" y="14.5" width="2" height="2.5" fill="currentColor" stroke="none" />
  </svg>
);

export const DirectBoltIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="3" y="3" width="6" height="6" />
    <rect x="15" y="15" width="6" height="6" />
    <path d="M9 6h6v6M15 18H9v-6" />
    <rect x="10.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none" />
  </svg>
);

export const InfoIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <rect x="3.5" y="3.5" width="17" height="17" />
    <path d="M12 11v5M12 8h.01" />
  </svg>
);

export const WarningIcon: React.FC<IconProps> = ({ className, size, ...rest }) => (
  <svg {...baseProps(className, size)} {...rest}>
    <path d="M12 3.5l9 16.5H3L12 3.5z" />
    <path d="M12 10v4M12 17h.01" />
  </svg>
);
