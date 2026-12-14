
import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        background: "#f7f3ed",
      }}
    >
      <section style={{ textAlign: "center", maxWidth: "420px" }}>
        <h1 style={{ color: "#55131b", fontSize: "30px" }}>
          Access Denied
        </h1>

        <p style={{ color: "#756b65", lineHeight: 1.7 }}>
          Your account does not have permission to access this section.
          Please contact your administrator if you believe this is an error.
        </p>

        <Link
          href="/"
          style={{
            display: "inline-block",
            marginTop: "16px",
            padding: "12px 22px",
            borderRadius: "8px",
            background: "#55131b",
            color: "#ffffff",
            textDecoration: "none",
          }}
        >
          Return to Dashboard
        </Link>
      </section>
    </main>
  );
}
