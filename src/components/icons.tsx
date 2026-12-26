import type { SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const ShowsIcon = (p: IconProps) => (
  <Icon {...p}><path d="M3 9 5 4h14l2 5M4 9v11h16V9M3 9h18M9 20v-6h6v6" /></Icon>
);
export const SearchIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4.5 4.5" /></Icon>
);
export const CardsIcon = (p: IconProps) => (
  <Icon {...p}><rect x="9" y="6" width="11" height="15" rx="1.5" /><path d="M6 17.5 4 5l10-2" /></Icon>
);
export const BoothIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 10h16v10H4zM4 14h16M8 10V4h8v6" /></Icon>
);
export const InboxIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 5h16v11H10l-5 4v-4H4z" /></Icon>
);
export const UserIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></Icon>
);
export const BellIcon = (p: IconProps) => (
  <Icon {...p}><path d="M6 17V11a6 6 0 0 1 12 0v6l2 1H4zM10 21h4M12 5V3" /></Icon>
);
export const MapIcon = (p: IconProps) => (
  <Icon {...p}><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14M15 6v14" /></Icon>
);
export const RouteIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7" /></Icon>
);
export const LoopIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5" /></Icon>
);
export const BinderIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 4h16v16H4ZM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16" /></Icon>
);
export const StampIcon = (p: IconProps) => (
  <Icon {...p}><path d="M5 20h14M5 16h14v-2a2 2 0 0 0-2-2h-3c0-3 1.5-3.5 1.5-6a3.5 3.5 0 0 0-7 0c0 2.5 1.5 3 1.5 6H7a2 2 0 0 0-2 2Z" /></Icon>
);
export const AcrossIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 14h16v6H4ZM4 4h16v6H4ZM8 17h5M16 7h-5" /></Icon>
);
export const BoxIcon = (p: IconProps) => (
  <Icon {...p}><path d="M3 8h18v12H3zM3 8l2.5-4h13L21 8M9 12h6" /></Icon>
);
export const SignIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 3h16v13H4zM12 16v5M8 21h8M8 7h3v3H8zM14 7h2M14 10h2M8 13h8" /></Icon>
);
/** A picture that goes out. */
export const PostIcon = (p: IconProps) => (
  <Icon {...p}><path d="M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="m4 16 4.5-4 4 4 2.5-2 5 4.5" /><path d="m16.5 6.5 3-3 3 3M19.5 3.5V10" /></Icon>
);
export const EyeIcon = (p: IconProps) => (
  <Icon {...p}><path d="M2 12c2.5-4.5 6-7 10-7s7.5 2.5 10 7c-2.5 4.5-6 7-10 7S4.5 16.5 2 12Z" /><circle cx="12" cy="12" r="3" /></Icon>
);
export const AskIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 4h16v13h-7l-5 4v-4H4zM9.5 8.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .7-1 1.2M12 14.2v.1" /></Icon>
);
export const HoldIcon = (p: IconProps) => (
  <Icon {...p}><path d="M6 3h12v18l-6-4-6 4zM9.5 9.5l2 2 3.5-3.5" /></Icon>
);
export const TableIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="7" cy="5.5" r="2.5" /><circle cx="17" cy="5.5" r="2.5" /><path d="M3 13c0-2 1.5-3 4-3s4 1 4 3M13 13c0-2 1.5-3 4-3s4 1 4 3M2 13h20M5 13v8M19 13v8" /></Icon>
);
/** Three steps up, and an arrow. */
export const TradeUpIcon = (p: IconProps) => (
  <Icon {...p}><path d="M3 20h5v-5h5v-5h5V5M14.5 8 18 4.5 21.5 8" /></Icon>
);
export const PeopleIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="9" cy="7.5" r="3" /><circle cx="17" cy="9" r="2.3" /><path d="M3 20c0-3.6 2.4-6 6-6s6 2.4 6 6M16.5 14.2c2.8-.2 4.5 1.8 4.5 4.8" /></Icon>
);
export const CartIcon = (p: IconProps) => (
  <Icon {...p}><path d="M5 8h14l-1 13H6zM9 8V6.5a3 3 0 0 1 6 0V8M9 14.5l2 2 4-4" /></Icon>
);
export const ClockIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></Icon>
);
export const PurseIcon = (p: IconProps) => (
  <Icon {...p}><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 14.5h2" /></Icon>
);
/** The warm-up: a card on its way to one side. */
export const WarmUpIcon = (p: IconProps) => (
  <Icon {...p}><path d="m9.5 5.5 8 2.1a1.5 1.5 0 0 1 1 1.9l-2.4 9a1.5 1.5 0 0 1-1.9 1l-6.4-1.7" /><rect x="4" y="4" width="8.5" height="13" rx="1.5" /></Icon>
);
/** Several cards that go together: a stack with a band around it. */
export const ScanIcon = (p: IconProps) => (
  <Icon {...p}><path d="M3 8V5a1 1 0 0 1 1-1h3M17 4h3a1 1 0 0 1 1 1v3M21 16v3a1 1 0 0 1-1 1h-3M7 20H4a1 1 0 0 1-1-1v-3M7.5 8.5v7M11 8.5v7M13.5 8.5v7M16.5 8.5v7" /></Icon>
);
export const TorchIcon = (p: IconProps) => (
  <Icon {...p}><path d="M7 3h10v4l-2.5 4v10h-5V11L7 7ZM7 7h10M12 14v2" /></Icon>
);
/** A framed picture with a line walked through it: a day at a show. */
export const PictureIcon = (p: IconProps) => (
  <Icon {...p}><rect x="4.5" y="3" width="15" height="18" rx="1.5" /><path d="M8 17v-4h8V9h-4V6.5" /></Icon>
);

/** Yes and no, each a shape of its own: they read without color, and on paper. What went wrong has "!" (globals.css). */
const mark = (shape: string, inside: string) => function Mark(p: IconProps) {
  return <Icon width="1.25em" height="1.25em" {...p}><path d={shape} fill="currentColor" /><path d={inside} stroke="var(--surface)" strokeWidth="2.5" /></Icon>;
};
const YesMark = mark("M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20Z", "m7.5 12.5 3 3 6-7");
const NoMark = mark("M3 3h18v18H3Z", "m8 8 8 8M16 8l-8 8");
/** Nothing while it is neither. */
export const YesNo = ({ yes, ...p }: IconProps & { yes: boolean | undefined }) => (yes === undefined ? null : yes ? <YesMark {...p} /> : <NoMark {...p} />);
