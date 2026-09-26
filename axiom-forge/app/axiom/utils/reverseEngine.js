/**
 * AxiomForge Reverse Engineering Engine
 * Updated to infer Layer 17: Digital Framing
 */

export const reverseEngineerPrompt = (text, settings) => {
  if (!text || text.length < 10) return null;

  const lowerText = text.toLowerCase();

  const profile = {
    intent: inferValue(lowerText, ['task', 'do', 'write', 'create'], 'General Assistance'),
    persona: inferValue(lowerText, ['you are', 'role', 'act as'], 'Generic Assistant'),
    recipient: inferValue(lowerText, ['audience', 'for', 'recipient'], 'General Public'),
    framing: {
      audience: inferValue(lowerText, ['federal', 'staff', 'analyst', 'manager', 'user'], 'General Stakeholders'),
      institution: inferValue(lowerText, ['government', 'agency', 'ngo', 'enterprise', 'company'], 'Generic Institutional Context'),
      literacy: lowerText.includes('technical') || lowerText.includes('expert') ? 'Technical Specialist' : 'Informed Non-Expert',
      geography: lowerText.includes('us') || lowerText.includes('uk') || lowerText.includes('global') ? 'Specific Context Inferred' : 'Neutral Global'
    },
    tone: inferValue(lowerText, ['tone', 'voice', 'style'], 'Professional/Neutral')
  };

  const breakdown = {
    explicit: [
      { label: 'Role Definition', present: lowerText.includes('you are') || lowerText.includes('role') },
      { label: 'Digital Framing', present: lowerText.includes('audience') || lowerText.includes('institution') || lowerText.includes('context') }
    ],
    implied: [
      { label: 'Institutional Norms', confidence: 0.65, basis: 'Terminology and syntax analysis' },
      { label: 'Audience Literacy', confidence: 0.55, basis: 'Complexity of task instructions' }
    ],
    missing: [
      { label: 'Framing Sensitivity', impact: 'Risk of institutional misalignment' },
      { label: 'Communication Environment', impact: 'Potential mismatch in delivery medium' }
    ]
  };

  return {
    profile,
    breakdown,
    assumptions: [
      "The agent assumes standard professional norms unless otherwise stated.",
      "The delivery environment is inferred from the requested format.",
      "Linguistic style defaults to Neutral Global English."
    ],
    reconstruction: settings.includeStructured ? { ...profile } : null,
    rebuilt: settings.includeRebuilt ? `[REBUILT DIRECTIVE]\n\nUsing the inferred role of ${profile.persona}, address the ${profile.framing.audience} within the ${profile.framing.institution}...` : null
  };
};

const inferValue = (text, keywords, fallback) => {
  for (const k of keywords) {
    if (text.includes(k)) {
      const idx = text.indexOf(k);
      return text.substring(idx, idx + 40).split(' ').slice(0, 5).join(' ');
    }
  }
  return fallback;
};