import {
  requireAuth,
  requireOrgAccess,
  type OrgRole
} from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { verifyCsrfOrigin } from "@/server/security/sanitize";

export async function resolveAuthorizedOrgRequest(
  req: Request,
  minRole: OrgRole = "CLIENT_VIEWER",
  explicitOrgId?: string | null
) {
  verifyCsrfOrigin(req);
  const auth = await requireAuth(req);
  const url = new URL(req.url);
  const targetOrgId =
    explicitOrgId ||
    url.searchParams.get("organizationId") ||
    req.headers.get("x-organization-id") ||
    auth.activeOrganizationId;

  if (!targetOrgId) {
    throw new AppError(
      400,
      "NO_ACTIVE_ORGANIZATION",
      "No active organization found for this user"
    );
  }

  const orgAccess = await requireOrgAccess(auth.user.id, targetOrgId, minRole);
  return {
    auth,
    organizationId: targetOrgId,
    membership: orgAccess.membership,
    organization: orgAccess.organization
  };
}
