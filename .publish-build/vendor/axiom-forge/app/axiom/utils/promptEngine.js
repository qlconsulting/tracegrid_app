/**
 * AxiomForge Prompt Generation Engine
 * DETERMINISTIC COMPILATION SYSTEM
 * 
 * This engine is NOT used for primary generation.
 * Primary generation occurs in engine.js
 * 
 * This file provides auxiliary generation functions if needed.
 */

export const generatePrompt = (state) => {
  // This function is maintained for backward compatibility
  // Primary generation occurs in engine.js via generatePrompts()
  return generateMasterPrompt(state);
};

const generateMasterPrompt = (state) => {
  // Redirect to primary engine
  const { generatePrompts } = require('./engine.js');
  const result = generatePrompts(state, 'prompt');
  return result.master;
};

export const generateExplanation = (state) => {
  // REMOVED: No longer generating explanations
  // System produces ONLY executable artifacts
  return '';
};

export const generateQC = (state) => {
  // Redirect to primary engine
  const { generatePrompts } = require('./engine.js');
  const result = generatePrompts(state, 'prompt');
  return result.rubric;
};