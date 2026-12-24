import type { MapPreview } from '../data/maps/previews';

interface MiniRegionMapProps {
  preview: MapPreview;
  accentHex: string;
  regionId?: string;
}

interface LocatorMarker {
  cx: number;
  cy: number;
  r: number;
}

// Micro-archipelagos, scattered enclaves, and combined UT overlays whose SVG
// polygons are only 1–2px wide in a thumbnail card without explicit locators.
const PREVIEW_LOCATORS: Record<string, LocatorMarker[]> = {
  'union-territories': [
    { cx: 173, cy: 61, r: 17 },  // Jammu & Kashmir / Ladakh
    { cx: 180, cy: 160, r: 14 }, // Chandigarh
    { cx: 186, cy: 210, r: 14 }, // Delhi (NCT)
    { cx: 54, cy: 391, r: 14 },  // Daman & Diu
    { cx: 102, cy: 405, r: 14 }, // Dadra & Nagar Haveli
    { cx: 268, cy: 546, r: 15 }, // Puducherry
    { cx: 99, cy: 627, r: 15 },  // Lakshadweep
    { cx: 521, cy: 609, r: 18 }, // Andaman & Nicobar
  ],
  lakshadweep: [
    { cx: 174, cy: 613, r: 14 },
    { cx: 274, cy: 304, r: 12 },
    { cx: 104, cy: 221, r: 12 },
    { cx: 280, cy: 178, r: 12 },
  ],
  puducherry: [
    { cx: 397, cy: 547, r: 22 }, // Karaikal
    { cx: 394, cy: 460, r: 24 }, // Puducherry
    { cx: 611, cy: 27, r: 20 },  // Yanam
  ],
  'dnh-and-dd': [
    { cx: 40, cy: 36, r: 20 },   // Diu
    { cx: 525, cy: 118, r: 18 }, // Daman
    { cx: 579, cy: 177, r: 28 }, // Dadra & Nagar Haveli
  ],
};

export function MiniRegionMap({ preview, accentHex, regionId }: MiniRegionMapProps) {
  const locators = regionId ? PREVIEW_LOCATORS[regionId] : undefined;
  const isMicroMap =
    regionId === 'lakshadweep' ||
    regionId === 'puducherry' ||
    regionId === 'dnh-and-dd' ||
    regionId === 'andaman-and-nicobar-islands';
  const isCombinedUt = regionId === 'union-territories';

  return (
    <div
      className="relative w-full h-44 atlas-card-preview border-b border-slate-200/70 flex items-center justify-center p-5 overflow-hidden"
      aria-hidden="true"
    >
      {/* Soft radial color wash behind silhouette, brightens delicately on card hover */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45 group-hover:opacity-85 transition-opacity duration-300"
        style={{
          background: `radial-gradient(circle at 50% 52%, ${accentHex}24 0%, transparent 66%)`,
        }}
      />

      {/* Minimal cartographic corner registration ticks */}
      <span className="absolute top-2.5 left-2.5 w-2.5 h-2.5 border-t border-l border-slate-300/80 group-hover:border-sky-600/50 transition-colors duration-200" />
      <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 border-t border-r border-slate-300/80 group-hover:border-sky-600/50 transition-colors duration-200" />
      <span className="absolute bottom-2.5 left-2.5 w-2.5 h-2.5 border-b border-l border-slate-300/80 group-hover:border-sky-600/50 transition-colors duration-200" />
      <span className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 border-b border-r border-slate-300/80 group-hover:border-sky-600/50 transition-colors duration-200" />

      <svg
        viewBox={preview.viewBox}
        className="relative w-full h-full max-h-34 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.06] group-hover:-translate-y-0.5"
        role="presentation"
      >
        <path
          d={preview.d}
          fill={isCombinedUt ? '#94a3b8' : accentHex}
          fillOpacity={isCombinedUt ? 0.12 : isMicroMap ? 0.34 : 0.14}
          stroke={isCombinedUt ? '#64748b' : accentHex}
          strokeOpacity={isCombinedUt ? 0.42 : isMicroMap ? 0.95 : 0.68}
          strokeWidth={isMicroMap ? 1.85 : 1.35}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className="transition-[fill-opacity,stroke-opacity] duration-200 group-hover:[fill-opacity:0.24] group-hover:[stroke-opacity:0.92]"
        />

        {locators && (
          <g>
            {locators.map((m, idx) => (
              <g key={idx}>
                <circle
                  cx={m.cx}
                  cy={m.cy}
                  r={m.r * 1.45}
                  fill={accentHex}
                  fillOpacity={0.14}
                  stroke={accentHex}
                  strokeOpacity={0.65}
                  strokeWidth={1.15}
                  strokeDasharray="3 2"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx={m.cx}
                  cy={m.cy}
                  r={Math.max(4, m.r * 0.42)}
                  fill={accentHex}
                  fillOpacity={0.92}
                  stroke="#ffffff"
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
          </g>
        )}
      </svg>
    </div>
  );
}
