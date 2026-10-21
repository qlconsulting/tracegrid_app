import { safeExternalReportUrl } from "@/vendor/writing-studio/lib/governed-report";

export function publicResearchUrl(value: string): string {
  const safe = safeExternalReportUrl(value);
  if (!safe) return "";
  const url = new URL(safe);
  if (url.username || url.password || [...url.searchParams.keys()].some(key => /token|secret|password|api.?key|signature|credential|auth/i.test(key))) return "";
  return safe;
}
