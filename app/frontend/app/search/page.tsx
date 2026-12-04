
import Link from "next/link";
import styles from "./search.module.css";
import WorkoutMain from "../../components/WorkoutMain";

export default function SearchPage() {
  return (
    <main className={styles.page}>
      <div
        style={{
          width: "100%",
          maxWidth: "920px",
          margin: "0 auto 32px",
          display: "flex",
          justifyContent: "flex-start",
        }}
      >
        <nav aria-label="Page navigation">
          <Link
            href="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "10px",
              padding: "11px 18px",
              border: "1px solid #b4e477",
              borderRadius: "6px",
              background: "transparent",
              color: "#b4e477",
              textDecoration: "none",
              fontSize: "12px",
              fontWeight: 700,
              letterSpacing: "1px",
              transition: "all 180ms ease",
            }}
          >
            <span aria-hidden="true">←</span>
            BACK TO HOME
          </Link>
        </nav>
      </div>

      <section className={styles.heading}>
        <span className={styles.eyebrow}>07 — EXERCISE LIBRARY</span>

        <h1>
          EXPLORE
          <br />
          <span>EXERCISES.</span>
        </h1>

        <p>
          Find exercises based on your target muscle groups, available
          equipment, and training needs.
        </p>
      </section>

      <section className={styles.catalog}>
        <div className={styles.catalogHeader}>
          <div>
            <span className={styles.label}>DATABASE / EXERCISES</span>
            <h2>Exercise Catalog</h2>
          </div>

          <span className={styles.count}>ASCENDA LIBRARY</span>
        </div>

        <div className={styles.searchContent}>
          <WorkoutMain />
        </div>
      </section>
    </main>
  );
}
