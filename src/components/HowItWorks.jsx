const STEPS = [
  {
    num: '01 · DISCOVER',
    title: 'Inspect & confirm gameplay',
    copy: 'Search live GTA streams or pick a local recording, visually verify real gameplay is on screen, and confirm footage permissions.',
  },
  {
    num: '02 · SCORE',
    title: 'Detect standout moments',
    copy: 'Live chat reaction bursts are scored first with single-user spam deweighted, automatically falling back to audio and speech spikes.',
  },
  {
    num: '03 · FRAME & CAPTION',
    title: 'Render 9:16 with pop-up text',
    copy: 'Tracks the player character, removes side or stacked facecams, and burns yellow word-by-word English or Hinglish captions.',
  },
  {
    num: '04 · SCHEDULE',
    title: 'Review & publish safely',
    copy: 'Approve or veto clips from their JSON metadata, preview schedules in dry-run mode, and queue posts to YouTube and Instagram.',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading">
      <div className="section-header">
        <span className="section-eyebrow">How It Works</span>
        <h2 className="section-title" id="how-heading">
          Four disciplined stages, zero blind uploads
        </h2>
        <p className="section-subtitle">
          Clipping never auto-posts without your rights confirmation and review workflow.
        </p>
      </div>

      <div className="steps-grid">
        {STEPS.map((step) => (
          <article key={step.num} className="step-card">
            <div className="step-num">{step.num}</div>
            <h3>{step.title}</h3>
            <p>{step.copy}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
