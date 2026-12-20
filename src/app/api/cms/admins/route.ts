import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminAuth, adminDb } from "@/lib/firebase/admin";

export const runtime = "nodejs";

async function requireAdmin() {
  const user = await getCmsUser();
  if (!user) {
    return { user: null, response: NextResponse.json({ error: "Please sign in to continue." }, { status: 401 }) };
  }
  if (user.role !== "admin") {
    return { user: null, response: NextResponse.json({ error: "Only an administrator can manage administrator accounts." }, { status: 403 }) };
  }
  return { user, response: null };
}

export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.user) return auth.response;

    const snapshot = await adminDb.collection("users").where("role", "==", "admin").select("name", "email", "status").get();
    const admins = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        uid: doc.id,
        name: String(data.name ?? ""),
        email: String(data.email ?? ""),
        status: String(data.status ?? "active"),
      };
    }).sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ admins });
  } catch (error) {
    console.error("Admin list failed:", error);
    return NextResponse.json({ error: "Unable to load administrator accounts." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let createdAuthUid: string | null = null;

  try {
    const auth = await requireAdmin();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid name and email address." }, { status: 400 });
    }

    let firebaseUser;
    try {
      firebaseUser = await adminAuth.getUserByEmail(email);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== "auth/user-not-found") throw error;

      if (password.length < 12 || password.length > 128) {
        return NextResponse.json(
          { error: "For a new Firebase account, enter a temporary password with at least 12 characters." },
          { status: 400 }
        );
      }

      firebaseUser = await adminAuth.createUser({
        email,
        password,
        displayName: name,
        emailVerified: false,
        disabled: false,
      });
      createdAuthUid = firebaseUser.uid;
    }

    const userRef = adminDb.collection("users").doc(firebaseUser.uid);
    const existing = await userRef.get();
    const existingData = existing.data();

    if (existing.exists && existingData?.role && existingData.role !== "admin") {
      if (createdAuthUid) {
        try { await adminAuth.deleteUser(createdAuthUid); } catch {}
      }
      return NextResponse.json(
        { error: "This Firebase account already has a Reporter or Verifier role. Existing roles have not been changed." },
        { status: 409 }
      );
    }

    if (existing.exists && existingData?.status && existingData.status !== "active") {
      if (createdAuthUid) {
        try { await adminAuth.deleteUser(createdAuthUid); } catch {}
      }
      return NextResponse.json(
        { error: "This Firebase account is not active. Its status has not been changed." },
        { status: 409 }
      );
    }

    await userRef.set(
      {
        uid: firebaseUser.uid,
        email: firebaseUser.email ?? email,
        name,
        role: "admin",
        status: existingData?.status ?? "active",
        ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: auth.user.uid,
      },
      { merge: true }
    );

    return NextResponse.json({
      success: true,
      message: existing.exists
        ? "Existing Firebase account is now an administrator."
        : "Administrator account created successfully.",
      admin: { uid: firebaseUser.uid, email, name, status: "active" },
      accountCreated: Boolean(createdAuthUid),
    });
  } catch (error) {
    console.error("Admin account creation failed:", error);
    if (createdAuthUid) {
      try { await adminAuth.deleteUser(createdAuthUid); } catch {}
    }
    const code = (error as { code?: string })?.code;
    if (code === "auth/invalid-password") {
      return NextResponse.json({ error: "Firebase rejected the password. Use a different password." }, { status: 400 });
    }
    return NextResponse.json({ error: "Unable to create this administrator account." }, { status: 500 });
  }
}
