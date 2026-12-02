const FEATURES = [
  {
    title: 'Live Stream Discovery',
    description:
      'Searches live GTA streams (up to 50) and returns title, channel and link. Ranking is by search order, not live viewer count.',
    icon: 'search',
  },
  {
    title: 'Smart Highlight Detection',
    description:
      'Scores chat reaction bursts (spam from one user is deweighted), falls back to audio and speech when chat is quiet, and starts the clip a few seconds early for build-up and payoff.',
    icon: 'bolt',
  },
  {
    title: 'AI Player Tracking + 9:16 Framing',
    description:
      'Follows the player character, removes the facecam, and fills the whole vertical screen. Optional blurred-background fit mode.',
    icon: 'crop',
  },
  {
    title: 'Pop-Up Captions',
    description:
      'Each word pops in yellow as it is spoken, short one-line phrases at a fixed spot. English stays English, Hindi becomes romanized Hinglish. Swear words are masked in the captions only.',
    icon: 'captions',
  },
  {
    title: 'Rich Clip Metadata',
    description:
      'Every clip gets a JSON with score, transcript, credit, title, YouTube description, Instagram caption and hashtags.',
    icon: 'json',
  },
  {
    title: 'Safe Scheduling',
    description:
      'Schedules to YouTube and Instagram, dry-run by default, publish only after approval, duplicate-post protection.',
    icon: 'shield',
  },
];

function FeatureIcon({ name }) {
  const props = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  switch (name) {
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.35-4.35" />
        </svg>
      );
    case 'bolt':
      return (
        <svg {...props}>
          <path d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z" />
        </svg>
      );
    case 'crop':
      return (
        <svg {...props}>
          <path d="M6 2v14a2 2 0 0 0 2 2h14" />
          <path d="M18 22V8a2 2 0 0 0-2-2H2" />
        </svg>
      );
    case 'captions':
      return (
        <svg {...props}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M7 15h4M13 15h4M7 11h10" />
        </svg>
      );
    case 'json':
      return (
        <svg {...props}>
          <path d="M8 3H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2" />
          <path d="M16 3h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      );
  }
}

export default function FeaturesGrid() {
  return (
    <section id="features" aria-labelledby="features-heading">
      <div className="section-header">
        <span className="section-eyebrow">Built for GTA Creators</span>
        <h2 className="section-title" id="features-heading">
          Every stage from live stream to scheduled post
        </h2>
        <p className="section-subtitle">
          Powered by chat-first moment scoring, YOLOX-S player tracking, YuNet facecam
          cropping, and word-synced captions.
        </p>
      </div>

      <div className="features-grid">
        {FEATURES.map((feat) => (
          <article key={feat.title} className="feature-card">
            <div className="feature-icon" aria-hidden="true">
              <FeatureIcon name={feat.icon} />
            </div>
            <h3>{feat.title}</h3>
            <p>{feat.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
