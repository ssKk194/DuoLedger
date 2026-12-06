import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;

  return (
    <AuthShell
      title="Create your DuoLedger account"
      subtitle="Each participant maintains an independent private login"
    >
      <SignupForm inviteToken={params.token} />
    </AuthShell>
  );
}
