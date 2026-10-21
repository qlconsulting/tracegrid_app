/** Tools whose effect happens inside the provider's own software and do not return a payload. */
const PROVIDER_APP_TOOLS: Record<string, readonly string[]> = {
  'rtrvr-mcp': ['act_on_tab', 'take_page_action', 'schedule', 'trigger', 'user_function', 'upload_file', 'planner'],
};

/** MCP servers whose artifacts can be read back through an already registered API. */
const RESULT_API = new Set(['customjs-mcp', 'rival-ads-mcp']);

const APP_ONLY = /only (?:available|accessible|visible) (?:in|via|through) (?:the )?(?:provider )?(?:software )?(?:app|dashboard|interface)|(?:view|open|see) (?:the )?(?:result|it|this) (?:only )?in the (?:provider )?(?:app|dashboard)/i;

export function providerAppToolBlocked(providerId: string | undefined, remoteName: string, description = ''): boolean {
  if (!providerId) return false;
  if (PROVIDER_APP_TOOLS[providerId]?.includes(remoteName)) return true;
  if (!APP_ONLY.test(`${remoteName} ${description}`)) return false;
  return !RESULT_API.has(providerId);
}

export const PROVIDER_APP_BLOCK = 'This tool only exposes its result in the provider application. It stays unavailable until a registered API returns that result.';
