import "server-only";
import { unstable_cache } from "next/cache";
import { executeProshareRead, proshareArguments, proshareRpc, type ProshareReadResult } from "@/vendor/writing-studio/lib/proshare-core";
export { PROSHARE_INTELLIGENCE_TOOLS, PROSHARE_TOOL_GUIDE, proshareArguments, prosharePublicUrl } from "@/vendor/writing-studio/lib/proshare-core";
export type { ProshareIntelligenceTool, ProshareReadResult } from "@/vendor/writing-studio/lib/proshare-core";
export function proshareConfigured(): boolean { return Boolean(process.env.PROSHARE_MCP_TOKEN?.trim()); }
export async function discoverProshareTools() { return proshareRpc(process.env.PROSHARE_MCP_TOKEN, "tools/list", {}); }
const cachedRead = unstable_cache(async (tool: string, args: string, appId: string): Promise<ProshareReadResult> => {
  void appId;
  return executeProshareRead(process.env.PROSHARE_MCP_TOKEN, tool, JSON.parse(args));
}, ["social-public-proshare-v2"], { revalidate: 300 });
export async function readProshareTool(tool: string, args: unknown): Promise<ProshareReadResult> {
  const checked = proshareArguments(tool, args);
  return cachedRead(tool, JSON.stringify(Object.fromEntries(Object.entries(checked).sort(([a], [b]) => a.localeCompare(b)))), process.env.TEABLE_APP_ID || "workspace");
}
