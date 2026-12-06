import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const initialError =
    params.error === "auth_callback_failed"
      ? "Authentication verification failed or expired. Please sign in again."
      : undefined;

  return (
    <AuthShell
      title="Sign in to DuoLedger"
      subtitle="Access your private finances and shared household ledger"
    >
      <LoginForm nextPath={params.next} initialError={initialError} />
    </AuthShell>
  );
}
