import React from "react";

interface GaugeSegment {
  from: number; // percentage 0..1
  to: number;   // percentage 0..1
  color: string;
}

interface SemiCircularGaugeProps {
  title: string;
  subtitle: string;
  value: number | null;
  unit: string;
  min: number;
  max: number;
  decimals?: number;
  statusLabel: string;
  statusColor: string;
  isSimulated?: boolean;
  segments: GaugeSegment[];
  rangeLabels?: [string, string, string];
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

export const SemiCircularGauge: React.FC<SemiCircularGaugeProps> = ({
  title,
  subtitle,
  value,
  unit,
  min,
  max,
  decimals = 1,
  statusLabel,
  statusColor,
  isSimulated = false,
  segments,
  rangeLabels,
}) => {
  const clamped = value !== null ? Math.max(min, Math.min(max, value)) : min;
  const pct = (clamped - min) / (max - min || 1);
  // Map 0..1 -> 180..360 deg (left to right semi-circle)
  const needleAngle = 180 + pct * 180;
  const needleTip = polarToCartesian(100, 100, 66, needleAngle);

  return (
    <div className="glass-panel flex flex-col justify-between rounded-2xl p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">{title}</h3>
            {isSimulated && (
              <span className="rounded bg-[#F5B942]/15 px-1.5 py-0.5 text-[9px] font-bold text-[#F5B942]">
                SIM
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
        <span
          className="rounded-md px-2 py-0.5 text-[10px] font-bold"
          style={{ backgroundColor: `${statusColor}20`, color: statusColor }}
        >
          {statusLabel}
        </span>
      </div>

      <div className="relative mx-auto mt-2 w-full max-w-[210px]">
        <svg viewBox="0 0 200 120" className="w-full overflow-visible">
          {/* Background track */}
          <path
            d={describeArc(100, 100, 76, 180, 360)}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="14"
            strokeLinecap="round"
          />
          {/* Colored range segments */}
          {segments.map((seg, idx) => (
            <path
              key={idx}
              d={describeArc(100, 100, 76, 180 + seg.from * 180, 180 + seg.to * 180)}
              fill="none"
              stroke={seg.color}
              strokeWidth="14"
              strokeOpacity="0.85"
            />
          ))}

          {/* Needle */}
          {value !== null && (
            <>
              <line
                x1="100"
                y1="100"
                x2={needleTip.x}
                y2={needleTip.y}
                stroke="#F8FAFC"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx="100" cy="100" r="5" fill="#25D9E8" stroke="#07111D" strokeWidth="2" />
            </>
          )}

          {/* Value readout */}
          <text
            x="100"
            y="84"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="20"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {value !== null ? value.toFixed(decimals) : "--"}
          </text>
          <text x="100" y="99" textAnchor="middle" fill="#94A3B8" fontSize="10">
            {unit}
          </text>
        </svg>
      </div>

      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
        <span>{rangeLabels ? rangeLabels[0] : `${min} ${unit}`}</span>
        {rangeLabels && <span>{rangeLabels[1]}</span>}
        <span>{rangeLabels ? rangeLabels[2] : `${max} ${unit}`}</span>
      </div>
    </div>
  );
};
