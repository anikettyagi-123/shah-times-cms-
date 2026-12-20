
import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FieldPath } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";

export type CmsRole = "admin" | "verifier" | "reporter";

export interface CmsUser {
  uid: string;
  email: string;
  name: string;
  role: CmsRole;
  reporterDesignation?: string;
  reporterBio?: string;
}

export async function getCmsUser(): Promise<CmsUser | null> {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("__session")?.value;

    if (!sessionCookie) return null;

    const decoded = await adminAuth.verifySessionCookie(
      sessionCookie,
      true
    );

    const userSnapshot = await adminDb
      .collection("users")
      .where(FieldPath.documentId(), "==", decoded.uid)
      .select("name", "role", "status", "reporterDesignation", "reporterBio")
      .limit(1)
      .get();
    const userDoc = userSnapshot.docs[0];
    if (!userDoc) return null;

    const data = userDoc.data();

    if (
      !data ||
      !["admin", "verifier", "reporter"].includes(data.role) ||
      data.status !== "active"
    ) {
      return null;
    }

    return {
      uid: decoded.uid,
      email: decoded.email ?? "",
      name: data.name ?? decoded.name ?? "",
      role: data.role as CmsRole,
      reporterDesignation: typeof data.reporterDesignation === "string" ? data.reporterDesignation : undefined,
      reporterBio: typeof data.reporterBio === "string" ? data.reporterBio : undefined,
    };
  } catch {
    return null;
  }
}

export async function requireCmsUser(): Promise<CmsUser> {
  const user = await getCmsUser();

  if (!user) redirect("/login");

  return user;
}

export async function requireCmsRole(
  roles: CmsRole[]
): Promise<CmsUser> {
  const user = await requireCmsUser();

  if (!roles.includes(user.role)) {
    redirect("/unauthorized");
  }

  return user;
}
