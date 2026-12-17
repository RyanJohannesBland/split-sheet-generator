import Link from "next/link";
import { useRouter } from "next/router";
import styles from "./Press.module.css";

export default function RootLayout({ children }) {
  const { pathname } = useRouter();
  return (
    <>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M2 11v10 M9 4v24 M16 0v32 M23 7v18 M30 11v10" stroke="currentColor" strokeWidth="4" />
          </svg>
          Sheet Generator
        </Link>
        <nav aria-label="Main">
          {["Artists", "Sheets"].map((name) => {
            const href = "/" + name.toLowerCase();
            return (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
                {name}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className={styles.main}>{children}</main>
    </>
  );
}
