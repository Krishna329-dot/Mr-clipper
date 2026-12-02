import { useState } from 'react';
import BrandLogo from './BrandLogo';

export default function Nav({ onGetStarted, reducedMotion }) {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLinkClick = () => {
    setMenuOpen(false);
  };

  return (
    <header className={`site-nav${reducedMotion ? '' : ' nav-animate'}`}>
      <a href="#top" className="nav-brand">
        <BrandLogo />
      </a>

      <nav className="nav-links" aria-label="Primary navigation">
        <a href="#top" className="nav-link is-active">
          Home
        </a>
        <span className="nav-dot" aria-hidden="true">·</span>
        <a href="#features" className="nav-link">
          Features
        </a>
        <span className="nav-dot" aria-hidden="true">·</span>
        <a href="#how-it-works" className="nav-link">
          How it works
        </a>
        <span className="nav-dot" aria-hidden="true">·</span>
        <a href="#faq" className="nav-link">
          FAQ
        </a>
      </nav>

      <button
        type="button"
        className="btn-violet nav-cta-desktop"
        onClick={onGetStarted}
      >
        Get Started
      </button>

      <button
        type="button"
        className="nav-menu-btn"
        aria-expanded={menuOpen}
        aria-label="Toggle navigation menu"
        onClick={() => setMenuOpen((prev) => !prev)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
        </svg>
        Menu
      </button>

      {menuOpen && (
        <div className="mobile-drawer">
          <a href="#top" onClick={handleLinkClick}>Home</a>
          <a href="#features" onClick={handleLinkClick}>Features</a>
          <a href="#how-it-works" onClick={handleLinkClick}>How it works</a>
          <a href="#faq" onClick={handleLinkClick}>FAQ</a>
          <button
            type="button"
            className="btn-violet"
            onClick={() => {
              setMenuOpen(false);
              onGetStarted();
            }}
          >
            Get Started
          </button>
        </div>
      )}
    </header>
  );
}
