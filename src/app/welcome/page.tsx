import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { DreamPlaceClient } from "@/components/welcome/dream-place-client";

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
    />
  );
}
