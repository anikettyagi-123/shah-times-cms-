
"use client";

import { useState, type FormEvent } from "react";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { useRouter } from "next/navigation";
import { auth } from "@/lib/firebase/client";

export default function LoginForm() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      const idToken = await credential.user.getIdToken();

      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ idToken }),
      });

      const result = await response.json();

      if (!response.ok) {
        await signOut(auth);
        throw new Error(result.error || "Login failed.");
      }

      // Keep the Firebase client session active so browser-side Storage uploads
      // can be authorized by Firebase Storage Rules. The CMS session cookie
      // remains the server-side authorization for API routes.

      router.replace("/");
      router.refresh();
    } catch (err) {
      console.error("Login error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to login. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        background: "#f7f3ed",
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: "430px",
          padding: "42px 36px",
          background: "#ffffff",
          border: "1px solid #e9dfd1",
          borderRadius: "16px",
          boxShadow: "0 18px 55px rgba(65, 25, 25, 0.09)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <div
            style={{
              color: "#ffffff",
              background: "#55131b",
              width: "58px",
              height: "58px",
              borderRadius: "14px",
              display: "grid",
              placeItems: "center",
              margin: "0 auto 18px",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            ST
          </div>

          <h1
            style={{
              color: "#55131b",
              fontSize: "27px",
              fontWeight: 700,
              margin: 0,
            }}
          >
            Shah Times
          </h1>

          <p style={{ color: "#81756c", marginTop: "8px" }}>
            Editorial Control Panel
          </p>
        </div>

        <form onSubmit={handleLogin}>
          <label
            htmlFor="email"
            style={{ display: "block", color: "#3d3030", marginBottom: "8px" }}
          >
            Email Address
          </label>

          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Enter your email"
            style={inputStyle}
          />

          <label
            htmlFor="password"
            style={{
              display: "block",
              color: "#3d3030",
              margin: "20px 0 8px",
            }}
          >
            Password
          </label>

          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            style={inputStyle}
          />

          {error && (
            <p
              role="alert"
              style={{
                color: "#b42318",
                background: "#fff0ed",
                padding: "11px",
                borderRadius: "8px",
                fontSize: "13px",
                marginTop: "16px",
              }}
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              marginTop: "24px",
              padding: "14px",
              border: "none",
              borderRadius: "9px",
              background: loading ? "#92747a" : "#55131b",
              color: "#ffffff",
              fontSize: "15px",
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p
          style={{
            textAlign: "center",
            color: "#94877d",
            fontSize: "12px",
            marginTop: "28px",
          }}
        >
          Authorized personnel only · Shah Times
        </p>
      </section>
    </main>
  );
}

const inputStyle = {
  width: "100%",
  boxSizing: "border-box" as const,
  padding: "13px 14px",
  border: "1px solid #ded5ca",
  borderRadius: "8px",
  outline: "none",
  background: "#fffdfa",
  color: "#332626",
  fontSize: "14px",
};
