import Link from "next/link";

export default function ProductivityPageShell({
  eyebrow,
  title,
  description,
  actions,
  children,
}) {
  return (
    <div className="standalone-page app-container">
      <header className="standalone-header">
        <div>
          <Link href="/" className="standalone-brand">KairosFlow</Link>
          <span className="standalone-eyebrow">{eyebrow}</span>
        </div>
        <nav className="standalone-nav" aria-label="Productivity pages">
          <Link href="/" className="standalone-nav-link">Timer</Link>
          <Link href="/summary" className="standalone-nav-link">Summary</Link>
          {actions}
        </nav>
      </header>

      <main className="standalone-content">
        <div className="standalone-title-row">
          <div>
            <h1 className="standalone-title">{title}</h1>
            <p className="standalone-description">{description}</p>
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}
