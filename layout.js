import Link from "next/link";
import { useRouter } from "next/router";
import styles from "./Press.module.css";

export default function RootLayout({ children }) {
  const { pathname } = useRouter();
  return (
    <>
      <header className={styles.header}>
        <Link
          href="/"
          className={styles.brand}
          aria-label="GMP Content LLC — Sheet Generator home"
        />
        <nav aria-label="Main">
          {[
            ["Artists", "/artists"],
            ["Sheets", "/sheets"],
            ["Split Sheet Templates", "/templates"],
          ].map(([name, href]) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
      </header>
      <main className={styles.main}>{children}</main>
    </>
  );
}
