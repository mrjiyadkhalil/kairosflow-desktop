import Link from "next/link";

export const metadata = {
  title: "About KairosFlow | Pomodoro Timer & Study Tracker",
  description:
    "What KairosFlow Pomodoro is, how the Pomodoro Technique works, and how your focus history is saved and synced.",
  alternates: {
    canonical: "/about",
  },
  openGraph: {
    title: "About KairosFlow | Pomodoro Timer & Study Tracker",
    description:
      "What KairosFlow Pomodoro is, how the Pomodoro Technique works, and how your focus history is saved and synced.",
    url: "https://mrjiyadkhalil.me/about",
    siteName: "KairosFlow",
    type: "website",
  },
};

export default function AboutPage() {
  return (
    <main className="app-container about-page">
      <p>
        <Link href="/" className="analytics-back-link">← Back to the timer</Link>
      </p>

      {/* SEO Features & FAQ Section (moved off the focus page) */}
      <div className="seo-footer-section">
        <div className="seo-grid">
          <div className="seo-card">
            <h2>📊 Weekly Focus Stats</h2>
            <p>
              Review your focused minutes from Saturday to Friday and use the weekly chart in My Stats to build consistent focus habits.
            </p>
          </div>
          <div className="seo-card">
            <h2>🎵 Ambient Music & Focus Tools</h2>
            <p>
              Enhance your study environment with integrated lofi beats, cozy rain, classical piano, or your own
              custom YouTube ambient tracks.
            </p>
          </div>
        </div>

        <div className="seo-faq-panel">
          <h3>Frequently Asked Questions</h3>
          <div className="faq-item">
            <h4>What is KairosFlow Pomodoro?</h4>
            <p>
              KairosFlow Pomodoro is a premium, web-based study tracker and productivity tool designed to help you enter the flow state.
              By combining custom Pomodoro timers with weekly focus stats and lofi audio,
              KairosFlow Pomodoro provides the perfect space to focus, track progress, and build study habits.
            </p>
          </div>
          <div className="faq-item">
            <h4>What is the Pomodoro Technique?</h4>
            <p>
              The Pomodoro Technique is a time management method developed by Francesco Cirillo in the late 1980s. It uses a kitchen timer
              to break work down into intervals, typically 25 minutes in length, separated by short breaks. These intervals are named
              <em> pomodoros</em>, the Italian word for tomato, after the tomato-shaped kitchen timer Francesco originally used.
            </p>
          </div>
          <div className="faq-item">
            <h4>Is my study history saved automatically?</h4>
            <p>
              Yes! If you are logged in, all your settings, completed tasks, and focus session history are synced securely
              to our cloud database using Clerk Authentication and Firebase Firestore. If you are a guest, your stats are stored locally in your
              browser&apos;s storage.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
