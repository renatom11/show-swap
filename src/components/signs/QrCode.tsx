import { QUIET_ZONE, encodeQr, qrPath } from "@/lib/qr";

/** A QR code as SVG: always black on white, in both themes, with the quiet zone scanners need. */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const matrix = encodeQr(value);
  const size = matrix.length + QUIET_ZONE * 2;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={label} data-qr={value} className={className}>
      <rect width={size} height={size} fill="#fff" />
      <path d={qrPath(matrix)} fill="#000" />
    </svg>
  );
}
