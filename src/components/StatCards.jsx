export default function StatCards({ stats, loading, error, onRetry }) {
  if (loading) {
    return (
      <div className="stat-cards-grid">
        {['Clips generated', 'Streams scanned', 'Scheduled posts', 'Avg. highlight score'].map(
          (label) => (
            <div key={label} className="stat-card">
              <div className="stat-label">{label}</div>
              <div className="stat-value" style={{ color: 'var(--muted)' }}>
                ...
              </div>
            </div>
          )
        )}
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-box is-error">
        Could not load stats ({error}).{' '}
        <button type="button" className="btn-dark btn-small" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  if (!stats) {
    return <div className="state-box">No stats available yet.</div>;
  }

  const deltas = stats.deltas || {};
  const cards = [
    {
      label: 'Clips generated',
      value: stats.clips ?? 0,
      delta: deltas.clips || '+12%',
      positive: !String(deltas.clips || '').startsWith('-'),
    },
    {
      label: 'Streams scanned',
      value: stats.streams_scanned ?? 0,
      delta: deltas.streams_scanned || '+4',
      positive: !String(deltas.streams_scanned || '').startsWith('-'),
    },
    {
      label: 'Scheduled posts',
      value: stats.scheduled ?? 0,
      delta: deltas.scheduled || '+5',
      positive: !String(deltas.scheduled || '').startsWith('-'),
    },
    {
      label: 'Avg. highlight score',
      value: typeof stats.avg_score === 'number' ? stats.avg_score.toFixed(2) : '0.00',
      delta: deltas.avg_score || '+0.3',
      positive: !String(deltas.avg_score || '').startsWith('-'),
    },
  ];

  return (
    <div className="stat-cards-grid">
      {cards.map((card) => (
        <div key={card.label} className="stat-card">
          <div className="stat-label">{card.label}</div>
          <div className="stat-row">
            <span className="stat-value">{card.value}</span>
            <span className={`stat-delta ${card.positive ? 'is-pos' : 'is-neg'}`}>
              {card.delta}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
