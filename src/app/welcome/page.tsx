import { Dancing_Script } from "next/font/google";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { DreamPlaceClient } from "@/components/welcome/dream-place-client";

const dreamScript = Dancing_Script({
  subsets: ["latin"],
  weight: ["600", "700"],
});

export default async function WelcomePage() {
  const { user, profile, workspace } = await getAuthenticatedContext({
    requireWorkspace: false,
  });

  const userDisplayName =
    profile.display_name ||
    profile.full_name ||
    user.email?.split("@")[0] ||
    "Member";

  const destinationHref = workspace ? "/dashboard" : "/onboarding";
  const destinationLabel = workspace
    ? "Enter Workspace"
    : "Setup Workspace";

  return (
    <DreamPlaceClient
      userDisplayName={userDisplayName}
      destinationHref={destinationHref}
      destinationLabel={destinationLabel}
      scriptFontClassName={dreamScript.className}
    />
  );
}
