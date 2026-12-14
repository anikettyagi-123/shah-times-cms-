
import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

loadEnvConfig(process.cwd());

const uid = process.argv[2];
const expectedEmail = process.argv[3];

if (!uid || !expectedEmail) {
  throw new Error(
    "Usage: node scripts/bootstrap-admin.mjs <UID> <EMAIL>"
  );
}

async function bootstrapAdmin() {
  try {
    const credentials = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_BASE64;

    if (!credentials) {
      throw new Error("Firebase Admin credentials are missing.");
    }

    const serviceAccount = JSON.parse(
      Buffer.from(credentials, "base64").toString("utf8")
    );

    const app =
      getApps()[0] ||
      initializeApp({
        credential: cert(serviceAccount),
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      });

    const auth = getAuth(app);
    const db = getFirestore(app);

    const user = await auth.getUser(uid);

    if (user.email?.toLowerCase() !== expectedEmail.toLowerCase()) {
      throw new Error("The UID and email do not match. No role was assigned.");
    }

    const userRef = db.collection("users").doc(uid);
    const existingDoc = await userRef.get();

    await userRef.set(
      {
        uid,
        email: user.email,
        role: "admin",
        status: "active",
        updatedAt: FieldValue.serverTimestamp(),
        ...(existingDoc.exists
          ? {}
          : { createdAt: FieldValue.serverTimestamp() }),
      },
      { merge: true }
    );

    console.log("SUCCESS: Admin role assigned.");
    console.log("UID:", uid);
    console.log("Role: admin");
  } catch (error) {
    console.error("ADMIN SETUP FAILED:", error.message);
    process.exitCode = 1;
  }
}

bootstrapAdmin();
