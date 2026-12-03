// Internal SQL fragments: the caller must alias auth_accounts as a.
// Use the database clock, including inside conditional quota reservations.
const nowMs = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";
const active = (caps: string) => `EXISTS (SELECT 1 FROM account_capability_grants g
  WHERE g.account_id=a.id AND g.capability IN (${caps}) AND g.revoked_at IS NULL
  AND g.starts_at<=${nowMs} AND (g.expires_at IS NULL OR g.expires_at>${nowMs}))`;
export const DEVELOPER_ACTIVE_SQL = active("'developer_access'");
export const PLUS_TEST_ACTIVE_SQL = active("'developer_access','plus_testing_access'");

export type Capability = 'developer_access' | 'ai_quota_exempt' | 'plus_testing_access'
  | 'usage_dashboard_read' | 'system_diagnostics_read' | 'feature_flags_read' | 'feature_flags_manage'
  | 'user_management' | 'membership_management' | 'payment_sandbox_access' | 'admin_audit_read';

// Supply only D1-derived inputs. These are authorizations, not commercial plans or runtime switches.
export function effectiveCapabilities(role: 'user' | 'admin', developer: boolean, plusTest: boolean): Capability[] {
  const capabilities: Capability[] = [];
  if (developer) capabilities.push('developer_access', 'ai_quota_exempt');
  if (developer || plusTest) capabilities.push('plus_testing_access');
  if (developer || role === 'admin') capabilities.push('usage_dashboard_read', 'system_diagnostics_read', 'feature_flags_read', 'payment_sandbox_access');
  if (role === 'admin') capabilities.push('user_management', 'membership_management', 'feature_flags_manage', 'admin_audit_read');
  return capabilities;
}
