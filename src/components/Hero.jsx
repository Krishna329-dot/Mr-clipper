export default function Hero({ onGetStarted, onLearnMore }) {
  return (
    <section className="hero-section" id="top">
      <h1 className="hero-headline">
        <span className="hero-line-mask hero-line-1">
          <span className="hero-line-inner">
            <span className="violet-brand-text">Mr Clipper</span> Turn Live GTA
          </span>
        </span>
        <span className="hero-line-mask hero-line-2">
          <span className="hero-line-inner">Streams into Viral Shorts.</span>
        </span>
      </h1>

      <p className="hero-lede">
        Find live gameplay, detect the best moments from chat and audio, frame them in
        full-screen 9:16 with pop-up captions, and schedule them to YouTube and Instagram
        — automatically.
      </p>

      <div className="hero-actions">
        <button type="button" className="btn-violet hero-cta-primary" onClick={onGetStarted}>
          Get Started
        </button>
        <button type="button" className="btn-dark" onClick={onLearnMore}>
          Learn More
        </button>
      </div>
    </section>
  );
}
