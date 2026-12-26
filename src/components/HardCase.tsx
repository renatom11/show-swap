const LINE = { fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
/** A card in a hard plastic case with a printed label, inside an <svg>, 108 by 150. What it shows is also said in words beside it. */
export const HardCase = ({ label }: { label: string }) => (
  <g {...LINE}>
    <rect x="14" y="6" width="80" height="138" rx="7" className="fill-surface" /><rect x="22" y="13" width="64" height="24" rx="2" stroke="var(--primary)" strokeWidth="3.500" /><path d={`M29 21h${label.length > 2 ? 14 : 28}M29 29h${label.length > 2 ? 10 : 18}`} strokeWidth="2" />
    <text x={label.length > 2 ? 65 : 74} y="31" textAnchor="middle" fontSize={label.length > 2 ? 14 : 16} fontWeight="800" fill="currentColor" stroke="none">{label}</text>
    <rect x="24" y="46" width="60" height="88" rx="3" /><circle cx="54" cy="78" r="11" /><path d="M35 118c0-14 7-22 19-22s19 8 19 22" />
  </g>
);
