import { useState } from 'react';

export default function AreaChart({ daily = [], loading, error }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (loading) {
    return (
      <div className="dash-card chart-card">
        <div className="card-head">
          <h3>Daily clips published</h3>
          <span className="card-sub">Loading…</span>
        </div>
        <div className="state-box">Loading chart data…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dash-card chart-card">
        <div className="card-head">
          <h3>Daily clips published</h3>
        </div>
        <div className="state-box is-error">Chart unavailable: {error}</div>
      </div>
    );
  }

  if (!daily.length) {
    return (
      <div className="dash-card chart-card">
        <div className="card-head">
          <h3>Daily clips published</h3>
        </div>
        <div className="state-box">No published clips recorded yet.</div>
      </div>
    );
  }

  const width = 520;
  const height = 170;
  const padX = 24;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const maxVal = Math.max(10, ...daily.map((d) => d.count));

  const points = daily.map((item, idx) => {
    const x =
      daily.length === 1
        ? padX + plotW / 2
        : padX + (idx / (daily.length - 1)) * plotW;
    const y = padTop + plotH - (item.count / maxVal) * plotH;
    return { ...item, x, y };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
    padTop + plotH
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const activePoint = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="dash-card chart-card">
      <div className="card-head">
        <h3>Daily clips published</h3>
        <span className="card-sub">
          {activePoint ? `${activePoint.date}: ${activePoint.count} clips` : 'Last 7 days'}
        </span>
      </div>

      <div className="area-chart-wrap">
        <svg viewBox={`0 0 ${width} ${height}`} className="area-chart-svg" role="img" aria-label="Daily clips published area chart">
          <defs>
            <linearGradient id="violetAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9312ff" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#9312ff" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75, 1].map((step) => {
            const gy = padTop + plotH * (1 - step);
            return (
              <line
                key={step}
                x1={padX}
                y1={gy}
                x2={width - padX}
                y2={gy}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 4"
              />
            );
          })}

          <path d={areaPath} fill="url(#violetAreaGrad)" />
          <path
            d={linePath}
            fill="none"
            stroke="#c16cff"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {points.map((pt, idx) => {
            const isActive = hoverIdx === idx || (hoverIdx === null && idx === points.length - 1);
            return (
              <g
                key={pt.date}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                style={{ cursor: 'pointer' }}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5 : 3.2}
                  fill={isActive ? '#f7f7f8' : '#a020ff'}
                  stroke="#9312ff"
                  strokeWidth="2"
                />
                <text
                  x={pt.x}
                  y={height - 6}
                  textAnchor="middle"
                  fill="#8b8988"
                  fontSize="10"
                >
                  {pt.date}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
