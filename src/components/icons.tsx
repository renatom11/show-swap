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
