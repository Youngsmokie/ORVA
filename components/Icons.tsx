import type { CSSProperties, SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };
function Svg({ size = 20, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const IconSearch = (p: P) => (<Svg {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></Svg>);
export const IconBag = (p: P) => (<Svg {...p}><path d="M6 8h12l1 12H5L6 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></Svg>);
export const IconUser = (p: P) => (<Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6" /></Svg>);
export const IconHeart = ({ filled, ...p }: P & { filled?: boolean }) => (<Svg {...p} fill={filled ? "currentColor" : "none"}><path d="M12 20s-7.5-4.6-9.3-9.2C1.5 7.4 3.8 4 7.2 4c2 0 3.6 1 4.8 2.6C13.2 5 14.8 4 16.8 4c3.4 0 5.7 3.4 4.5 6.8C19.5 15.4 12 20 12 20Z" /></Svg>);
export const IconMenu = (p: P) => (<Svg {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>);
export const IconClose = (p: P) => (<Svg {...p}><path d="M6 6l12 12M18 6 6 18" /></Svg>);
export const IconArrowRight = (p: P) => (<Svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>);
export const IconArrowLeft = (p: P) => (<Svg {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Svg>);
export const IconChat = (p: P) => (<Svg {...p}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></Svg>);
export const IconSend = (p: P) => (<Svg {...p}><path d="M20 4 9.5 14.5M20 4l-6.5 16-4-7.5L2 8.5 20 4Z" /></Svg>);
export const IconTrash = (p: P) => (<Svg {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>);
export const IconCheck = (p: P) => (<Svg {...p}><path d="m4 12.5 5 5L20 6.5" /></Svg>);
export const IconPlus = (p: P) => (<Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>);
export const IconMinus = (p: P) => (<Svg {...p}><path d="M5 12h14" /></Svg>);
export const IconTruck = (p: P) => (<Svg {...p}><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></Svg>);
export const IconShield = (p: P) => (<Svg {...p}><path d="M12 3 4.5 6v5.5c0 4.4 3 8 7.5 9.5 4.5-1.5 7.5-5.1 7.5-9.5V6L12 3Z" /><path d="m8.8 12.2 2.2 2.2 4.3-4.4" /></Svg>);
export const IconRefresh = (p: P) => (<Svg {...p}><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16m0 4v-4h-4" /></Svg>);
export const IconGift = (p: P) => (<Svg {...p}><path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3.5-5.5-3-5 0M12 7c1.5-3.5 5.5-3 5 0" /></Svg>);
export const IconSpark = (p: P) => (<Svg {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" /></Svg>);
export const IconDiamond = (p: P) => (<Svg {...p}><path d="m6 4-4 5 10 11L22 9l-4-5H6ZM2 9h20M9 4l-1 5 4 11 4-11-1-5" /></Svg>);
export const IconBolt = (p: P) => (<Svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></Svg>);
export const IconHome = (p: P) => (<Svg {...p}><path d="m3 11 9-8 9 8M5 9.5V20h5v-6h4v6h5V9.5" /></Svg>);
export const IconBox = (p: P) => (<Svg {...p}><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3ZM4 7.5l8 4.5 8-4.5M12 12v9" /></Svg>);
export const IconLayers = (p: P) => (<Svg {...p}><path d="m12 3 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17l9 5 9-5" /></Svg>);
export const IconStore = (p: P) => (<Svg {...p}><path d="M4 9 5.5 4h13L20 9M4 9v11h16V9M4 9c0 1.6 1.8 2.5 4 2.5S12 10.6 12 9c0 1.6 1.8 2.5 4 2.5S20 10.6 20 9M9 20v-6h6v6" /></Svg>);
export const IconTag = (p: P) => (<Svg {...p}><path d="M3 12V3h9l9 9-9 9-9-9Z" /><circle cx="8" cy="8" r="1.4" /></Svg>);
export const IconReceipt = (p: P) => (<Svg {...p}><path d="M5 3h14v18l-2.3-1.5L14.3 21 12 19.5 9.7 21l-2.4-1.5L5 21V3ZM9 8h6M9 12h6M9 16h4" /></Svg>);
export const IconStar = ({ filled, ...p }: P & { filled?: boolean }) => (<Svg {...p} fill={filled ? "currentColor" : "none"}><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.8 6.6 19.6l1.1-6L3.2 9.4l6.1-.8L12 3Z" /></Svg>);
export const IconSettings = (p: P) => (<Svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></Svg>);
export const IconLogout = (p: P) => (<Svg {...p}><path d="M9 21H5V3h4M16 17l5-5-5-5M21 12H9" /></Svg>);
export const IconBell = (p: P) => (<Svg {...p}><path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9ZM10 20a2.2 2.2 0 0 0 4 0" /></Svg>);
export const IconUsers = (p: P) => (<Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.9-3.5 3.4-5.5 6.5-5.5s5.6 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2 .7 3.2 2.5 3.8 5.4" /></Svg>);
export const IconChart = (p: P) => (<Svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Svg>);
export const IconUpload = (p: P) => (<Svg {...p}><path d="M12 16V4M7 9l5-5 5 5M4 17v3h16v-3" /></Svg>);
export const IconExternal = (p: P) => (<Svg {...p}><path d="M14 4h6v6M20 4l-9 9M19 14v5H5V5h5" /></Svg>);
export const IconDatabase = (p: P) => (<Svg {...p}><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></Svg>);
export const IconInstagram = (p: P) => (<Svg {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" /></Svg>);
export const IconTikTok = (p: P) => (<Svg {...p}><path d="M15 3c.4 2.6 2 4.3 4.7 4.6v3c-1.8.1-3.3-.4-4.7-1.4v6.3a6 6 0 1 1-6-6c.3 0 .7 0 1 .1v3.1a3 3 0 1 0 2 2.8V3h3Z" /></Svg>);
export const IconFacebook = (p: P) => (<Svg {...p}><path d="M14 8V6c0-1 .5-1.5 1.6-1.5H17V2h-2.4C12 2 10.5 3.4 10.5 6v2H8v3h2.5v11H14V11h2.5l.5-3h-3Z" /></Svg>);
export const IconX = (p: P) => (<Svg {...p}><path d="m4 4 16 16M20 4 4 20" /></Svg>);
export const IconSnap = (p: P) => (<Svg {...p}><path d="M12 3c2.8 0 4.5 2 4.5 5v2.6c.6.2 1.5-.7 2.2-.3.8.4.4 1.5-.6 2.3-1 .8-2.1 1.2-1.8 2.2.4 1.3 2.3 3 4 3.3.5.7-.9 1.6-2.6 1.7-.7.1-.6 1-1.2 1-.7 0-1.3-.5-2.5-.5s-1.9.5-2.5.5c-.6 0-.5-.9-1.2-1-1.7-.1-3.1-1-2.6-1.7 1.7-.3 3.6-2 4-3.3.3-1-.8-1.4-1.8-2.2-1-.8-1.4-1.9-.6-2.3.7-.4 1.6.5 2.2.3V8c0-3 1.7-5 4.5-5Z" /></Svg>);
export const IconWhatsApp = (p: P) => (<Svg {...p}><path d="M20.5 11.6a8.5 8.5 0 0 1-12.4 7.5L3.5 20.5l1.4-4.4A8.5 8.5 0 1 1 20.5 11.6Z" /><path d="M9 8.8c.2-.5.4-.5.6-.5h.5c.2 0 .4 0 .5.4l.7 1.6c.1.2 0 .4-.1.6l-.4.5c-.1.2-.2.3 0 .6.4.7 1.1 1.4 1.9 1.8.3.1.4.1.6-.1l.5-.6c.2-.2.4-.2.6-.1l1.6.7c.3.1.4.3.4.5v.6c0 .4-.3 1-.8 1.2-.5.3-1.3.4-2.1.2-1.1-.3-2.5-1-3.8-2.3-1-1-1.8-2.2-2.1-3.1-.2-.6-.2-1.2 0-1.8Z" /></Svg>);

export function Stars({ value, size = 14, style }: { value: number; size?: number; style?: CSSProperties }) {
  const r = Math.round(value);
  return (
    <span className="stars" style={style} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <IconStar key={i} size={size} filled={i <= r} />
      ))}
    </span>
  );
}
