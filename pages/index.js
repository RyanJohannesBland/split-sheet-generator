import Link from "next/link";
import styles from "@/Press.module.css";

export default function HomePage() {
  return (
    <section className={styles.hero}>
      <div>
        <h1>
          <span>Welcome to</span>Sheet Generator
        </h1>
        <p>
          Manage artists and templates, create PDF split sheets, or view
          previously created sheets.
        </p>
        <div className={styles.links}>
          <Link href="/artists">
            Artists <span aria-hidden="true">↗</span>
          </Link>
          <Link href="/sheets">
            Sheets <span aria-hidden="true">↗</span>
          </Link>
          <Link href="/templates">
            Split Sheet Templates <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {Array.from({ length: 45 }, (_, i) => (
          <ellipse
            key={i}
            cx="500"
            cy="500"
            rx="440"
            ry="172"
            transform={`rotate(${i * 4} 500 500)`}
            stroke="white"
            strokeWidth="3"
            fill="none"
          />
        ))}
      </svg>
    </section>
  );
}
