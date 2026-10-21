/** Development-only. Remove when Quintin lifts this temporary sign-in governance. */
export const DEVELOPMENT_SIGN_IN_EMAIL = "quintin@tracegrid.ai";

/** True only for the temporary development allowlist. Other owner aliases are refused. */
export function developmentSignInAllowed(email: string | null | undefined): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === DEVELOPMENT_SIGN_IN_EMAIL;
}
