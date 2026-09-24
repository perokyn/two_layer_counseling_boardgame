import Link from "next/link";
import { Shell } from "@/components/shell";
export default function Home() {
  return (
    <Shell>
      <section className="hero">
        <div>
          <p className="eyebrow">CONNECTION BEGINS WITH A SMALL STEP</p>
          <h1>
            A shared journey.
            <br />
            <em>Room to be you.</em>
          </h1>
          <p className="lead">
            An adventure for two, with space to pause, reflect, and discover
            something new along the way.
          </p>
          <div className="row">
            <Link className="button" href="/client/login">
              Join your counselor <span>↗</span>
            </Link>
            <Link className="button secondary" href="/counselor/login">
              Prepare a session
            </Link>
          </div>
          <p className="muted">
            Have a session code? Your counselor is ready to welcome you.
          </p>
        </div>
        <div className="journey-art" aria-hidden="true">
          <div className="sun" />
          <div className="hill hill-one" />
          <div className="hill hill-two" />
          <div className="trail" />
          <span className="art-pawn">●</span>
          <span className="art-pawn second">●</span>
          <div className="art-label">
            THE NEXT STEP IS TOGETHER <span>↗</span>
          </div>
        </div>
      </section>
      <section className="intro-grid">
        <article>
          <span className="number">01</span>
          <h3>Make space</h3>
          <p>Your counselor prepares thoughtful prompts for your journey.</p>
        </article>
        <article>
          <span className="number">02</span>
          <h3>Explore together</h3>
          <p>Take turns, follow the path, and let the conversation unfold.</p>
        </article>
        <article>
          <span className="number">03</span>
          <h3>Pause & reflect</h3>
          <p>Every question is an invitation. There is no need to rush.</p>
        </article>
      </section>
      <p className="preview-link">
        <Link href="/demo">Explore the board preview →</Link>
        <span>Placeholder graphics · no account needed</span>
      </p>
    </Shell>
  );
}
