const FAQS = [
  {
    q: 'Does Mr Clipper guarantee viral views?',
    a: 'No tool can guarantee virality. Mr Clipper finds high-energy chat and audio moments, frames gameplay cleanly in 9:16, and adds legible pop-up captions so your best clips are ready to review and publish.',
  },
  {
    q: 'Why do I need to check both boxes before clipping?',
    a: 'Every live stream must be visually checked to confirm actual gameplay is visible, and you must own the footage or have permission from the creator before recording and sharing.',
  },
  {
    q: 'How do Hindi and English captions work?',
    a: 'English speech is captioned in English, while Hindi speech is converted into romanized Hinglish. Other or unclear languages skip captions rather than burning garbled text, and source audio stays unchanged.',
  },
  {
    q: 'Where are my YouTube and Zernio API keys stored?',
    a: 'Never in the frontend. All credentials stay on your Python FastAPI backend environment. When no backend URL is set in VITE_API_URL, the dashboard runs safely with Demo data.',
  },
];

export default function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-heading">
      <div className="section-header">
        <span className="section-eyebrow">FAQ</span>
        <h2 className="section-title" id="faq-heading">
          Questions creators ask first
        </h2>
      </div>

      <div className="faq-grid">
        {FAQS.map((item) => (
          <article key={item.q} className="faq-item">
            <h3>{item.q}</h3>
            <p>{item.a}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
