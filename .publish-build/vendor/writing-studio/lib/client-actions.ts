"use server";
import * as actions from "@/vendor/writing-studio/lib/workspace-actions";
export type { WorkspaceData } from "@/vendor/writing-studio/lib/workspace-actions";
export async function generalChatAction(...args: Parameters<typeof actions.generalChatAction>) { return actions.generalChatAction(...args); }
export async function improveGeneralChatPromptAction(...args: Parameters<typeof actions.improveGeneralChatPromptAction>) { return actions.improveGeneralChatPromptAction(...args); }
