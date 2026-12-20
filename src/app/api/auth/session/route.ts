
import { NextRequest, NextResponse } from "next/server";
import { FieldPath } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";

const COOKIE_NAME = "__session";
const SESSION_DURATION = 5 * 24 * 60 * 60 * 1000;

const allowedRoles = ["admin", "verifier", "reporter"];

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");

    if (!origin || !host || new URL(origin).host !== host) {
      return NextResponse.json(
        { error: "Unauthorized request." },
        { status: 403 }
      );
    }

    const { idToken } = await request.json();

    if (!idToken || typeof idToken !== "string") {
      return NextResponse.json(
        { error: "Missing authentication token." },
        { status: 400 }
      );
    }

    const decodedToken = await adminAuth.verifyIdToken(idToken);

    const userSnapshot = await adminDb
      .collection("users")
      .where(FieldPath.documentId(), "==", decodedToken.uid)
      .select("name", "role", "status")
      .limit(1)
      .get();
    const userDoc = userSnapshot.docs[0];

    if (!userDoc) {
      return NextResponse.json(
        { error: "Your account is not authorized for CMS access." },
        { status: 403 }
      );
    }

    const userData = userDoc.data();

    if (
      !userData ||
      !allowedRoles.includes(userData.role) ||
      userData.status !== "active"
    ) {
      return NextResponse.json(
        { error: "Your account is inactive or unauthorized." },
        { status: 403 }
      );
    }

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: SESSION_DURATION,
    });

    const response = NextResponse.json({
      success: true,
      role: userData.role,
    });

    response.cookies.set(COOKIE_NAME, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DURATION / 1000,
    });

    return response;
  } catch (error) {
    console.error("Session creation failed:", error);

    return NextResponse.json(
      { error: "Authentication failed. Please sign in again." },
      { status: 401 }
    );
  }
}
