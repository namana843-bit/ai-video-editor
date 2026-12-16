// Small inline icon set. No icon dependency: every icon is a stroked path, so
// the bundle stays tiny and the icons match the UI's line weight.

import type { ReactElement } from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

function Svg({ size = 16, className, children }: IconProps & { children: ReactElement | ReactElement[] }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconPlay = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M7 4.5 19 12 7 19.5z" fill="currentColor" stroke="none" /></Svg>
);
export const IconPause = (p: IconProps): ReactElement => (
  <Svg {...p}><rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none" /></Svg>
);
export const IconStart = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M18 5v14" /><path d="M14 12 5 5.5v13z" fill="currentColor" stroke="none" /></Svg>
);
export const IconScissors = (p: IconProps): ReactElement => (
  <Svg {...p}><circle cx="6" cy="18" r="2.6" /><circle cx="6" cy="6" r="2.6" /><path d="M8.2 7.6 19 17.5M8.2 16.4 19 6.5" /></Svg>
);
export const IconTrash = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M4 7h16M9 7V5h6v2M6 7l1 12.5h10L18 7" /><path d="M10 11v5M14 11v5" /></Svg>
);
export const IconCopy = (p: IconProps): ReactElement => (
  <Svg {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M15 5.5A2.5 2.5 0 0 0 12.5 3H6a2 2 0 0 0-2 2v7.5A2.5 2.5 0 0 0 6.5 15" /></Svg>
);
export const IconImport = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M12 3v11" /><path d="m8 10 4 4 4-4" /><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" /></Svg>
);
export const IconExport = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M12 21V9" /><path d="m8 12 4-4 4 4" /><path d="M4 6V4.5A1.5 1.5 0 0 1 5.5 3h13A1.5 1.5 0 0 1 20 4.5V6" /></Svg>
);
export const IconFolder = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h8.5A1.5 1.5 0 0 1 20.5 10v7.5A1.5 1.5 0 0 1 19 19H4.5A1.5 1.5 0 0 1 3 17.5z" /></Svg>
);
export const IconSave = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M5 3.5h11L20.5 8v12.5H5z" /><path d="M8.5 3.5v5h6v-5M8.5 20.5V14h7v6.5" /></Svg>
);
export const IconPlus = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>
);
export const IconUndo = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M9 8H5V4" /><path d="M5.5 8.5a8 8 0 1 1-1 7" /></Svg>
);
export const IconRedo = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M15 8h4V4" /><path d="M18.5 8.5a8 8 0 1 0 1 7" /></Svg>
);
export const IconSettings = (p: IconProps): ReactElement => (
  <Svg {...p}><circle cx="12" cy="12" r="3.2" /><path d="M12 3v2.2M12 18.8V21M4.2 7.5l1.9 1.1M17.9 15.4l1.9 1.1M4.2 16.5l1.9-1.1M17.9 8.6l1.9-1.1" /></Svg>
);
export const IconKeyboard = (p: IconProps): ReactElement => (
  <Svg {...p}><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" /></Svg>
);
export const IconCaptions = (p: IconProps): ReactElement => (
  <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M9.5 10.5a2.5 2.5 0 1 0 0 3M16.5 10.5a2.5 2.5 0 1 0 0 3" /></Svg>
);
export const IconWand = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M5 19 15.5 8.5" /><path d="m17.5 3 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" fill="currentColor" stroke="none" /><path d="M6 5.5 6.7 7l1.5.7-1.5.7L6 10l-.7-1.6L3.8 7.7 5.3 7z" fill="currentColor" stroke="none" /></Svg>
);
export const IconText = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M5 6.5V5h14v1.5M12 5v14M9 19h6" /></Svg>
);
export const IconLayers = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="m12 3 8.5 4.5L12 12 3.5 7.5z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5" /></Svg>
);
export const IconZoomIn = (p: IconProps): ReactElement => (
  <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5M11 8.5v5M8.5 11h5" /></Svg>
);
export const IconGap = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M4 5v14M20 5v14" /><path d="M8 12h2.5M13.5 12H16" /><path d="m10.5 9.5 2.5 2.5-2.5 2.5" /></Svg>
);
export const IconVolume = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M4 9.5h3L11 6v12L7 14.5H4z" /><path d="M15 9a4 4 0 0 1 0 6" /></Svg>
);
export const IconClose = (p: IconProps): ReactElement => (
  <Svg {...p}><path d="M6 6l12 12M18 6 6 18" /></Svg>
);
