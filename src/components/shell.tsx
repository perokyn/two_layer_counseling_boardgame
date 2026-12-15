import Link from "next/link";
export function Shell({
  children,
  tag = "A little progress, together",
  actions,
  brandLink = true,
}: {
  children: React.ReactNode;
  tag?: string;
  actions?: React.ReactNode;
  brandLink?: boolean;
}) {
  const brandContent = (
    <>
      <span className="brand-mark">
        a<span>↗</span>
      </span>
      <span>
        along the way<small>SPACE TO CONNECT</small>
      </span>
    </>
  );
  return (
    <>
      <header className="topbar">
        {brandLink ? (
          <Link className="brand" href="/">
            {brandContent}
          </Link>
        ) : (
          <div className="brand">{brandContent}</div>
        )}
        <span className="top-tag">{tag}</span>
        <nav>
          {actions !== undefined ? (
            actions
          ) : (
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
