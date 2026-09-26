/**
 * AxiomForge Diagnostic Engine
 * Updated to include Layer 17: Digital Framing Assessment
 */

export const analyzePrompt = (text, settings) => {
  if (!text || text.length < 10) return null;

  const layers = [
    { id: 1, name: "Agent Identity", keywords: ["you are", "role", "act as", "persona"] },
    { id: 4, name: "Core Mandate", keywords: ["task", "objective", "mission", "goal"] },
    { id: 17, name: "Digital Framing", keywords: ["audience", "culture", "institution", "literacy", "sensitivity", "context", "federal", "civic", "expert"] },
    { id: 8, name: "Recipient Logic", keywords: ["recipient", "reader", "system", "machine"] },
    { id: 9, name: "Style & Voice", keywords: ["tone", "voice", "style", "rhythm"] },
    { id: 14, name: "Anti-Generic Constraints", keywords: ["no fluff", "cliché", "generic", "avoid", "don't"] },
    { id: 15, name: "Output Contract", keywords: ["format", "structure", "length", "layout"] },
    { id: 16, name: "Final Quality Standard", keywords: ["quality", "standard", "excellence", "precision"] },
  ];

  const lowerText = text.toLowerCase();
  
  const report = layers.map(layer => {
    const matches = layer.keywords.filter(k => lowerText.includes(k));
    let status = "Missing";
    let score = 0;

    if (matches.length >= 3) { status = "Strong"; score = 100; }
    else if (matches.length >= 1) { status = "Partial"; score = 50; }

    return {
      ...layer,
      status,
      score,
      feedback: getFeedback(layer.id, status)
    };
  });

  const totalScore = Math.round(report.reduce((acc, curr) => acc + curr.score, 0) / layers.length);
  
  return {
    totalScore,
    readiness: totalScore > 80 ? "Strategic-Grade" : totalScore > 50 ? "Functional" : "Sub-Optimal",
    report,
    gaps: report.filter(r => r.status === "Missing" || r.status === "Partial"),
    rebuild: settings.includeRebuilt ? `[REBUILT MASTER PROMPT]\n\nAdd Layer 17 context here...` : null
  };
};

const getFeedback = (id, status) => {
  const map = {
    17: {
      Missing: "No Digital Framing detected. The model will default to generic cultural and institutional assumptions, risking 'tone-deaf' output.",
      Partial: "Framing is partially specified, but audience literacy or institutional environment remains underdefined.",
      Strong: "Excellent contextual alignment. Output will be precisely framed for the target setting."
    }
  };
  return map[id]?.[status] || `This layer is ${status.toLowerCase()} in your current draft.`;
};