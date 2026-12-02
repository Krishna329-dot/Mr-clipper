export default function RightPanel({ config, onUpdateConfig }) {
  return (
    <div className="dash-card right-panel-card">
      <div className="card-head">
        <h3>Pipeline preset</h3>
        <span className="card-sub">9:16 Render &amp; Publish</span>
      </div>

      <div className="config-rows">
        <div className="config-row">
          <span className="config-row-label">Layout</span>
          <div className="pill-group">
            {['fill', 'fit'].map((val) => (
              <button
                key={val}
                type="button"
                className={`mini-pill${config.layout === val ? ' is-selected' : ''}`}
                onClick={() => onUpdateConfig({ layout: val })}
              >
                {val}
              </button>
            ))}
          </div>
        </div>

        <div className="config-row">
          <span className="config-row-label">Caption language</span>
          <div className="pill-group">
            {[
              { id: 'auto', label: 'auto' },
              { id: 'en', label: 'English' },
              { id: 'hi', label: 'Hinglish' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`mini-pill${config.spoken_language === opt.id ? ' is-selected' : ''}`}
                onClick={() => onUpdateConfig({ spoken_language: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="config-row">
          <span className="config-row-label">Moment source</span>
          <div className="pill-group">
            {['chat', 'combined', 'audio'].map((val) => (
              <button
                key={val}
                type="button"
                className={`mini-pill${config.moment_source === val ? ' is-selected' : ''}`}
                onClick={() => onUpdateConfig({ moment_source: val })}
              >
                {val}
              </button>
            ))}
          </div>
        </div>

        <div className="config-row">
          <span className="config-row-label">Platforms</span>
          <span className="config-static-val">YouTube · Instagram</span>
        </div>

        <div className="config-row">
          <span className="config-row-label">Mode</span>
          <div className="pill-group">
            {[
              { id: 'dry-run', label: 'Dry-run' },
              { id: 'unattended', label: 'Unattended' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`mini-pill${config.mode === opt.id ? ' is-selected' : ''}`}
                onClick={() => onUpdateConfig({ mode: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
