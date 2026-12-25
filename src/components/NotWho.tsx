/** Under the name of somebody who could be taken for the organizer or for ShowSwap: what they are at this show (notWho in src/lib/look-alike.ts). */
export const NotWho = ({ text, className = "" }: { text: string; className?: string }) => (
  <span className={`block rounded-md bg-reserved-bg px-2 py-1 text-sm leading-snug font-bold whitespace-normal text-reserved-fg wrap-anywhere ${className}`} data-not-who>{text}</span>
);
