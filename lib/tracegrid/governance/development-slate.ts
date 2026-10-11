/**
 * Development blank slate, set by Quintin on 2026-10-11:
 * "You can remove all previous missions. In fact, all previously executed missions can be deleted
 * after they are run as we are currently in development."
 * "You can also turn off all learning while we are in development."
 * "Yes, every time there is a new sign in during development automatically clear all mission history
 * to start from a blank slate."
 *
 * On until Quintin lifts it in writing. The test runner does not take this path, so the learning
 * proofs still exercise the post-mission review.
 */
export const DEVELOPMENT_BLANK_SLATE = true;

export function developmentBlankSlateActive() {
  if (!DEVELOPMENT_BLANK_SLATE) return false;
  // Next.js and the deployed worker set this. The test runner leaves it unset, so learning proofs still run.
  const environment = process.env.NODE_ENV;
  return environment === 'development' || environment === 'production';
}
