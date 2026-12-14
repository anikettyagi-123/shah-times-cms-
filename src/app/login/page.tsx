
import { redirect } from "next/navigation";
import { getCmsUser } from "@/lib/firebase/session";
import LoginForm from "@/components/auth/login-form";

export default async function LoginPage() {
  const user = await getCmsUser();

  if (user) {
    redirect("/");
  }

  return <LoginForm />;
}
