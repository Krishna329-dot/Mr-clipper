const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'streams', label: 'Stream Discovery', icon: 'radar' },
  { id: 'highlights', label: 'Highlights', icon: 'spark' },
  { id: 'clips', label: 'Clips', icon: 'film' },
  { id: 'scheduler', label: 'Scheduler', icon: 'calendar' },
  { id: 'profile', label: 'Profile', icon: 'user' },
  { id: 'settings', label: 'Settings', icon: 'sliders' },
];

function SidebarIcon({ name }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  switch (name) {
    case 'grid':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'radar':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v4M12 12l5.5-3.5" />
        </svg>
      );
    case 'spark':
      return (
        <svg {...props}>
          <path d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z" />
        </svg>
      );
    case 'film':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M7 4v16M17 4v16M3 12h18" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      );
    case 'user':
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20a8 8 0 0 1 16 0" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
        </svg>
      );
  }
}

export default function Sidebar({ activeView, onSelectView, onUpgrade, isPro = false }) {
  return (
    <aside className="dash-sidebar">
      <nav className="sidebar-nav" aria-label="Dashboard sections">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`sidebar-item${activeView === item.id ? ' is-active' : ''}`}
            onClick={() => onSelectView(item.id)}
          >
            <SidebarIcon name={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="promo-card">
        <div className="stat-row" style={{ marginBottom: 4 }}>
          <p className="promo-card-title" style={{ margin: 0 }}>
            {isPro ? 'Mr Clipper Pro · Active' : 'Mr Clipper Pro'}
          </p>
          <span className="status-tag is-violet" style={{ fontSize: 10 }}>
            Demo / Test mode
          </span>
        </div>
        <p className="promo-card-copy">
          {isPro
            ? 'Your Pro subscription is active. Manage billing or renewal anytime.'
            : 'Multi-stream runner presets, AI workflow guide, and priority batch queues.'}
        </p>
        <button type="button" className="btn-violet upgrade-pill" onClick={onUpgrade}>
          {isPro ? 'Manage Plan' : 'Upgrade'}
        </button>
      </div>
    </aside>
  );
}
