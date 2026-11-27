import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

const base = (props: P) => ({
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  ...props,
});

export const IconOrbit = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="2.4" />
    <ellipse cx="12" cy="12" rx="9.2" ry="4.4" transform="rotate(-27 12 12)" />
    <circle cx="19.2" cy="8.4" r="1.3" fill="currentColor" stroke="none" />
  </svg>
);

export const IconGrid = (p: P) => (
  <svg {...base(p)}>
    <rect x="3.5" y="3.5" width="7" height="7" />
    <rect x="13.5" y="3.5" width="7" height="7" />
    <rect x="3.5" y="13.5" width="7" height="7" />
    <rect x="13.5" y="13.5" width="7" height="7" />
  </svg>
);

export const IconAlert = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3.8 21 19.4H3L12 3.8Z" />
    <path d="M12 9.5v4.2" />
    <circle cx="12" cy="16.6" r="0.85" fill="currentColor" stroke="none" />
  </svg>
);

export const IconManeuver = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 17c4.2 0 6.4-2.2 8-6s3.6-5.6 8-5.6" />
    <path d="m16.4 3.4 3.9 2-.4 4" />
    <circle cx="4" cy="17" r="1.5" />
  </svg>
);

export const IconFlask = (p: P) => (
  <svg {...base(p)}>
    <path d="M9.5 3.5h5v4.2l4.2 10.1a1.9 1.9 0 0 1-1.7 2.7H7a1.9 1.9 0 0 1-1.7-2.7L9.5 7.7V3.5Z" />
    <path d="M7.2 13.8h9.6" />
  </svg>
);

export const IconDatabase = (p: P) => (
  <svg {...base(p)}>
    <ellipse cx="12" cy="5.6" rx="7.5" ry="2.8" />
    <path d="M4.5 5.6v12.8c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V5.6" />
    <path d="M4.5 12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8" />
  </svg>
);

export const IconGlobe = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.6" />
    <path d="M3.4 12h17.2" />
    <path d="M12 3.4c2.4 2.3 3.7 5.4 3.7 8.6s-1.3 6.3-3.7 8.6c-2.4-2.3-3.7-5.4-3.7-8.6S9.6 5.7 12 3.4Z" />
  </svg>
);

export const IconRefresh = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 11a8 8 0 0 0-13.7-5.3L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 13.7 5.3L20 16" />
    <path d="M20 20v-4h-4" />
  </svg>
);

export const IconArrowRight = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 12h13.5" />
    <path d="m13 6.5 5.5 5.5L13 17.5" />
  </svg>
);

export const IconChevron = (p: P) => (
  <svg {...base(p)}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);

export const IconChevronDown = (p: P) => (
  <svg {...base(p)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const IconSearch = (p: P) => (
  <svg {...base(p)}>
    <circle cx="11" cy="11" r="6.4" />
    <path d="m16 16 4 4" />
  </svg>
);

export const IconLayers = (p: P) => (
  <svg {...base(p)}>
    <path d="m12 3.6 8.4 4.4-8.4 4.4L3.6 8 12 3.6Z" />
    <path d="m4 12.2 8 4.2 8-4.2" />
    <path d="m4 16.2 8 4.2 8-4.2" />
  </svg>
);

export const IconBrain = (p: P) => (
  <svg {...base(p)}>
    <path d="M9.2 4.2a3 3 0 0 0-3 3v.4a2.8 2.8 0 0 0-1.2 4.5 3 3 0 0 0 1.4 4.4 2.9 2.9 0 0 0 5.4.6V5.9a2 2 0 0 0-2.6-1.7Z" />
    <path d="M14.8 4.2a3 3 0 0 1 3 3v.4a2.8 2.8 0 0 1 1.2 4.5 3 3 0 0 1-1.4 4.4 2.9 2.9 0 0 1-5.4.6" />
  </svg>
);

export const IconRadar = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.6" />
    <path d="M12 12 18 6.6" />
    <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);

export const IconCrosshair = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="7.5" />
    <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const IconX = (p: P) => (
  <svg {...base(p)}>
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
);

export const IconPlay = (p: P) => (
  <svg {...base(p)}>
    <path d="M8 5.5v13l10.5-6.5L8 5.5Z" />
  </svg>
);

export const IconPause = (p: P) => (
  <svg {...base(p)}>
    <path d="M9 5v14M15 5v14" strokeWidth={2} />
  </svg>
);

export const IconClock = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const IconActivity = (p: P) => (
  <svg {...base(p)}>
    <path d="M3 12h3.5l2.5-7 4 14 2.5-7H21" />
  </svg>
);

export const IconTarget = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
  </svg>
);

export const IconFilter = (p: P) => (
  <svg {...base(p)}>
    <path d="M3.5 5.5h17l-6.5 7.4v6.1l-4-2v-4.1L3.5 5.5Z" />
  </svg>
);

export const IconSatellite = (p: P) => (
  <svg {...base(p)}>
    <rect x="9" y="9" width="6" height="6" rx="0.6" />
    <path d="M9 12H4.5M15 12h4.5M12 9V4.5M12 15v4.5" />
    <path d="m5.5 6.5-2-2M18.5 6.5l2-2M18.5 17.5l2 2M5.5 17.5l-2 2" opacity="0.55" />
  </svg>
);

export const IconDebris = (p: P) => (
  <svg {...base(p)}>
    <path d="m6 7 3-3 4 1 4-1 3 4-1 4 1 4-3 3-4-1-4 1-3-3 1-4-1-4Z" />
    <path d="m9.5 10.5 5 3" opacity="0.5" />
  </svg>
);

export const IconSliders = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="8" cy="17" r="2" />
  </svg>
);

export const IconExternal = (p: P) => (
  <svg {...base(p)}>
    <path d="M14 4h6v6" />
    <path d="M20 4 11 13" />
    <path d="M18 14v5.5H4.5V6H10" />
  </svg>
);

export const IconCheck = (p: P) => (
  <svg {...base(p)}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </svg>
);

export const IconMenu = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

export const IconTerminal = (p: P) => (
  <svg {...base(p)}>
    <rect x="3" y="4.5" width="18" height="15" rx="1.5" />
    <path d="m7 10 2.5 2L7 14M12.5 14.5H17" />
  </svg>
);
