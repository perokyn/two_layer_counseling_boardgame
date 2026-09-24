import Link from "next/link";
export function Shell({
  children,
  tag = "A little progress, together",
  actions,
}: {
  children: React.ReactNode;
  tag?: string;
  actions?: React.ReactNode;
}) {
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">
            a<span>↗</span>
          </span>
          <span>
            along the way<small>SPACE TO CONNECT</small>
          </span>
        </Link>
        <span className="top-tag">{tag}</span>
        <nav>
          {actions ?? (
            <Link className="text-link" href="/counselor/login">
              Counselor access ↗
            </Link>
          )}
        </nav>
      </header>
      <main>{children}</main>
      <footer>
        <span>Small steps. Meaningful conversations.</span>
        <span>ALONG THE WAY · A SHARED JOURNEY</span>
      </footer>
    </>
  );
}
