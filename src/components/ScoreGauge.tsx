import React from 'react';

interface ScoreGaugeProps {
  score: number;
  label: string;
}

export const ScoreGauge: React.FC<ScoreGaugeProps> = ({ score, label }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const tone =
    clamped >= 70
      ? { stroke: '#059669', text: 'text-emerald-700', bg: 'bg-emerald-50', ring: 'stroke-emerald-100' }
      : clamped >= 45
      ? { stroke: '#d97706', text: 'text-amber-700', bg: 'bg-amber-50', ring: 'stroke-amber-100' }
      : { stroke: '#dc2626', text: 'text-rose-700', bg: 'bg-rose-50', ring: 'stroke-rose-100' };

  return (
    <div className="flex flex-col items-center justify-center shrink-0">
      <div className="relative w-28 h-28 flex items-center justify-center">
        <svg className="w-28 h-28 -rotate-90" viewBox="0 0 108 108" aria-hidden="true">
          <circle
            cx="54"
            cy="54"
            r={radius}
            fill="none"
            strokeWidth="10"
            className={tone.ring}
          />
          <circle
            cx="54"
            cy="54"
            r={radius}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            stroke={tone.stroke}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-2xl font-extrabold font-mono-num ${tone.text}`}>
            {clamped}
          </span>
          <span className="text-[11px] font-medium text-slate-500">/ 100</span>
        </div>
      </div>
      <span className="mt-1 text-xs font-semibold text-slate-600 hc-muted">{label}</span>
    </div>
  );
};
