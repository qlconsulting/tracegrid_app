const learningStop = 'Review related failures and save a substantive revision addressing every failure key before running.';
const repeatedMethod = 'This method has a documented failure. Change the procedure, contract or configuration and document how the revision addresses it.';

/** Keep diagnostic records intact while explaining preparation stops on the mission screen. */
export function missionStatusMessage(message: string, canResumePreparation = false) {
  if (message !== learningStop && message !== repeatedMethod) return message;
  return canResumePreparation
    ? 'The Planning Agent stopped before generation while checking an earlier preparation failure. Resume mission preparation to apply the current checks and continue from the saved mission.'
    : 'Preparation is paused because an earlier agent failure needs a reviewed correction. The saved mission and completed work are retained.';
}
