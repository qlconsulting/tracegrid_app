import { providerAppToolBlocked } from '../result-access';

/**
 * TraceGrid mission tool containment. Locked governance: change it only with Quintin's exact written approval
 * (docs/governance/mission-tool-containment-lock.md).
 */
export const MISSION_TOOL_CONTAINMENT_NAME = 'TraceGrid mission tool containment';
export const MISSION_TOOL_CONTAINMENT_RULE = "A user account cannot, in any circumstance, initiate an automation in Teable or in any external tool. Every tool execution a mission initiates must return its result for rendering in the TraceGrid app. A tool whose result is viewed by signing in to an external dashboard, or that sets up, starts or sends anything outside the current mission (an automation, schedule, trigger, workflow, campaign, monitor, subscription, message, post, call or record kept in an external system), is refused even with approval. Administrator accounts are the only exception.";

export type ContainmentRole = 'administrator' | 'user' | 'worker';
export type ContainedTool = { providerId?: string; remoteName: string; title?: string; description?: string; effect: 'read' | 'write' | 'unknown' };

// Words in a tool's name or title that mean it leaves something running, or acts, outside the mission.
const AUTOMATION = /\b(?:schedul\w*|cron|recurr\w*|webhooks?|triggers?|autopilot|workflows?|automat\w*|subscri\w*|campaigns?|sequences?|drips?|dialers?|bots?|monitors?|watch(?:es|list)?|alerts?)\b/;
const OUTBOUND = /\b(?:send\w*|post|posts|posting|publish\w*|repl(?:y|ies)|invit\w*|connect\w*|dial\w*|sip|phone call\w*|tweet\w*|share\w*|comment\w*|follow\w*|likes?|enrol\w*)\b/;
const EXTERNAL_RECORD = /\b(?:creat\w*|updat\w*|delet\w*|remov\w*|upload\w*|restor\w*|save\w*|adds?|sets?|edit\w*|renam\w*|archiv\w*|register\w*|enabl\w*|disabl\w*|activat\w*|deactivat\w*|import\w*)\b/;

function words(tool: ContainedTool): string {
  return `${tool.remoteName} ${tool.title ?? ''}`.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-./:]+/g, ' ').toLowerCase();
}

/**
 * Why a mission may not run this tool, or null when it may. Administrator identities are never contained; every other
 * identity, including the agent worker executing a mission, is. A read-only tool and a reviewed public page read
 * return their results into TraceGrid, so only the provider-dashboard block applies to them. No approval overrides a
 * containment refusal.
 */
export function missionToolContainmentViolation(role: ContainmentRole, tool: ContainedTool, reviewedRead = false): string | null {
  if (role === 'administrator') return null;
  if (providerAppToolBlocked(tool.providerId, tool.remoteName, `${tool.title ?? ''} ${tool.description ?? ''}`)) return 'its result is viewable only by signing in to the provider\'s own dashboard.';
  if (tool.effect === 'read' || reviewedRead) return null;
  const text = words(tool);
  if (AUTOMATION.test(text)) return 'it sets up or runs an automation outside the current mission.';
  if (OUTBOUND.test(text)) return 'it sends, posts, invites, connects or calls outside TraceGrid.';
  if (tool.effect === 'write' && EXTERNAL_RECORD.test(text)) return 'it changes records kept in an external system, which are viewed there rather than in TraceGrid.';
  return null;
}
