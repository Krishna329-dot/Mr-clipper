export default function BrandLogo({ showTagline = false, size = 'md' }) {
  const iconSize = size === 'sm' ? 24 : 30;
  const fontSize = size === 'sm' ? 17 : 20;

  return (
    <span className="brand-lockup">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 64 64"
        fill="none"
        className="brand-bolt-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="mcBoltLight" x1="14" y1="6" x2="44" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#c778ff" />
            <stop offset="100%" stopColor="#8d1cff" />
          </linearGradient>
          <linearGradient id="mcBoltDeep" x1="20" y1="26" x2="48" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#a642ff" />
            <stop offset="100%" stopColor="#6a0be0" />
          </linearGradient>
        </defs>
        <polygon points="44,5 14,37 32,37 28,29" fill="url(#mcBoltLight)" />
        <polygon points="44,5 28,29 35,29" fill="#dca8ff" opacity="0.65" />
        <polygon points="50,27 32,27 19,59 38,40" fill="url(#mcBoltDeep)" />
        <polygon points="32,27 50,27 32,37" fill="#7814ea" />
      </svg>

      <span className="brand-text-col">
        <span className="brand-wordmark" style={{ fontSize }}>
          <span className="brand-mr">Mr </span>
          <span className="brand-clipper">Clipper</span>
        </span>
        {showTagline && <span className="brand-tagline">Stream se Shorts tak.</span>}
      </span>
    </span>
  );
}
