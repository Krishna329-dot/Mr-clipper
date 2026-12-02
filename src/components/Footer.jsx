import BrandLogo from './BrandLogo';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-top">
          <div className="nav-brand">
            <BrandLogo showTagline />
          </div>

          <div className="footer-links">
            <a href="#top">Home</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQ</a>
          </div>
        </div>

        <p className="footer-disclaimer">
          Independent fan project — not affiliated with Rockstar Games, Take-Two, YouTube,
          Instagram, Meta or Zernio. Use only streams and recordings you own or have permission
          to capture and share.
        </p>
      </div>
    </footer>
  );
}
