// Owner request, 2026-10-10. A mission that is already chosen opens the existing agent
// specification process with that mission locked. The output screen gains Accept Agent
// Specifications. Local synthesis, validation, and the optimize formula stay unchanged.
const reason = '2026-10-10: Lock an already chosen mission into the existing Axiom Forge agent specification process and add Accept Agent Specifications on its output screen. Local synthesis, validation, and the optimize formula stay unchanged.';

const changes = {
  'App.jsx': [
    {
      from: `function App() {
  const [activeMode, setActiveMode] = useState('generator');
  const [generatorMode, setGeneratorMode] = useState(null);
  const [currentStep, setCurrentStep] = useState(1);
  const [completedAgentStep, setCompletedAgentStep] = useState(0);
  const [promptData, setPromptData] = useState(promptInitialState);
  const [agentData, setAgentData] = useState(agentInitialState);
  const [isGenerated, setIsGenerated] = useState(false);`,
      to: `function lockedAgentState(lockedMission) {
  if (!lockedMission?.purpose) return agentInitialState;
  const source = lockedMission.state && typeof lockedMission.state === 'object' ? lockedMission.state : {};
  return {
    ...agentInitialState,
    identity: { ...agentInitialState.identity, ...(source.identity || {}) },
    mission: { ...agentInitialState.mission, ...(source.mission || {}), purpose: lockedMission.purpose },
    capabilities: { ...agentInitialState.capabilities, ...(source.capabilities || {}) },
    reasoning: { ...agentInitialState.reasoning, ...(source.reasoning || {}) },
    collaboration: { ...agentInitialState.collaboration, ...(source.collaboration || {}) },
    doctrine: { ...agentInitialState.doctrine, ...(source.doctrine || {}) },
    context: { ...agentInitialState.context, ...(source.context || {}) },
    references: { ...agentInitialState.references, ...(source.references || {}) },
    style: { ...agentInitialState.style, ...(source.style || {}) },
    output: { ...agentInitialState.output, ...(source.output || {}) }
  };
}

function App({
  lockedMission = null,
  onForgeGenerate = null,
  onAcceptSpecifications = null,
  onLockedPurge = null,
  acceptingSpecifications = false,
  specificationOutputs = null,
  openSpecificationOutputs = false,
  lockedNotice = ''
} = {}) {
  const [activeMode, setActiveMode] = useState('generator');
  const [generatorMode, setGeneratorMode] = useState(lockedMission ? 'agent' : null);
  const [currentStep, setCurrentStep] = useState(openSpecificationOutputs ? 7 : 1);
  const [completedAgentStep, setCompletedAgentStep] = useState(openSpecificationOutputs ? 6 : 0);
  const [promptData, setPromptData] = useState(promptInitialState);
  const [agentData, setAgentData] = useState(() => lockedAgentState(lockedMission));
  const [isGenerated, setIsGenerated] = useState(Boolean(openSpecificationOutputs));
  const [lockedOutputs, setLockedOutputs] = useState(specificationOutputs);`,
    },
    {
      from: '  const [validationError, setValidationError] = useState(null);',
      to: "  const [validationError, setValidationError] = useState(lockedNotice ? { message: lockedNotice, fields: [] } : null);",
    },
    {
      from: `  const updateState = (section, payload) => {
    if (isAgentMode) setCompletedAgentStep(previous => Math.min(previous, currentStep - 1));
    setFormData((previous) => ({
      ...previous,
      [section]: {
        ...previous[section],
        ...payload
      }
    }));`,
      to: `  const updateState = (section, payload) => {
    const nextPayload = lockedMission && section === 'mission' ? { ...payload, purpose: lockedMission.purpose } : payload;
    if (isAgentMode) setCompletedAgentStep(previous => Math.min(previous, currentStep - 1));
    setFormData((previous) => ({
      ...previous,
      [section]: {
        ...previous[section],
        ...nextPayload
      }
    }));`,
    },
    {
      from: `    const generatedContent = autoGenerateSection(
      section,
      formData,
      generatorMode
    );

    updateState(section, generatedContent);`,
      to: `    const generatedContent = autoGenerateSection(
      section,
      formData,
      generatorMode
    );
    if (lockedMission && section === 'mission') generatedContent.purpose = lockedMission.purpose;

    updateState(section, generatedContent);`,
    },
    {
      from: `  const handleGenerate = () => {
    setIsGenerating(true);

    setTimeout(() => {
      setIsGenerating(false);
      setIsGenerated(true);
    }, 2800);
  };`,
      to: `  const handleGenerate = () => {
    if (lockedMission && onForgeGenerate) {
      if (isGenerated && lockedOutputs?.system) return;
      setIsGenerating(true);
      setValidationError(null);
      Promise.resolve(onForgeGenerate(agentData))
        .then((outputs) => {
          if (!outputs?.system) throw new Error('The specification outputs were not saved.');
          setLockedOutputs(outputs);
          setIsGenerated(true);
        })
        .catch((error) => {
          setValidationError({
            message: error instanceof Error ? error.message : 'The specification could not be prepared.',
            fields: []
          });
        })
        .finally(() => setIsGenerating(false));
      return;
    }

    setIsGenerating(true);

    setTimeout(() => {
      setIsGenerating(false);
      setIsGenerated(true);
    }, 2800);
  };`,
    },
    {
      from: `  const handlePurgeConfirm = () => {
    setCompletedAgentStep(0);
    setPromptData(promptInitialState);
    setAgentData(agentInitialState);
    setCurrentStep(1);
    setIsGenerated(false);
    setValidationError(null);
    clearAutoGeneratedTracking('prompt');
    clearAutoGeneratedTracking('agent');

    if (activeMode === 'generator') {
      setGeneratorMode(null);
    }

    setShowPurgeModal(false);
  };`,
      to: `  const handlePurgeConfirm = async () => {
    if (lockedMission && onLockedPurge) {
      try { await onLockedPurge(); }
      catch (error) {
        setShowPurgeModal(false);
        setValidationError({ message: error instanceof Error ? error.message : 'This mission could not be restarted.', fields: [] });
        return;
      }
    }
    setCompletedAgentStep(0);
    setPromptData(promptInitialState);
    setAgentData(lockedMission?.purpose ? lockedAgentState({ purpose: lockedMission.purpose }) : agentInitialState);
    setCurrentStep(1);
    setIsGenerated(false);
    setLockedOutputs(null);
    setValidationError(null);
    clearAutoGeneratedTracking('prompt');
    clearAutoGeneratedTracking('agent');

    if (activeMode === 'generator' && !lockedMission) {
      setGeneratorMode(null);
    }
    if (lockedMission) setGeneratorMode('agent');

    setShowPurgeModal(false);
  };`,
    },
    {
      from: `                          <CurrentStepComponent
                            data={formData}
                            update={updateState}
                            onGenerate={handleGenerate}
                            mode={generatorMode}
                            onAutoGenerate={handleAutoGenerate}
                          />`,
      to: `                          {validationError && currentStep === stepsConfig.length && (
                            <div role="alert" className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
                              <p>{validationError.message}</p>
                              <button type="button" onClick={handlePrev} className="mt-3 text-[10px] font-black uppercase tracking-widest text-slate-200">Back</button>
                            </div>
                          )}
                          <CurrentStepComponent
                            data={formData}
                            update={updateState}
                            onGenerate={handleGenerate}
                            mode={generatorMode}
                            onAutoGenerate={handleAutoGenerate}
                            purposeLocked={Boolean(lockedMission)}
                          />`,
    },
    {
      from: `                      completedAgentStep={completedAgentStep}
                    />`,
      to: `                      completedAgentStep={completedAgentStep}
                      generatedOutputs={lockedOutputs}
                      acceptingSpecifications={acceptingSpecifications}
                      onAcceptSpecifications={onAcceptSpecifications ? () => {
                        Promise.resolve(onAcceptSpecifications()).catch((error) => {
                          setValidationError({ message: error instanceof Error ? error.message : 'The specifications could not be accepted.', fields: [] });
                        });
                      } : null}
                    />`,
    },
  ],
  'components/RightPanel.jsx': [
    {
      from: "export const RightPanel = ({ state, isGenerated, isGenerating, mode, currentStep = 1, currentPhase = 'Agent Identity', completedAgentStep = 0 }) => {",
      to: "export const RightPanel = ({ state, isGenerated, isGenerating, mode, currentStep = 1, currentPhase = 'Agent Identity', completedAgentStep = 0, generatedOutputs = null, onAcceptSpecifications = null, acceptingSpecifications = false }) => {",
    },
    {
      from: `    const agentOutputs = generatePrompts(state, 'agent');`,
      to: `    const compiledAgentOutputs = generatePrompts(state, 'agent');
    const agentOutputs = generatedOutputs?.system ? generatedOutputs : compiledAgentOutputs;`,
    },
    {
      from: `        <button
          onClick={handleCopy}
          className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest bg-axiom-gold/5 hover:bg-axiom-gold/15 text-axiom-gold py-2.5 px-5 rounded-md transition-all duration-500 border border-axiom-gold/20"
        >
          {copied ? <FiCheck className="text-green-400" /> : <FiCopy />}
          {copied ? 'Copied' : 'Copy Output'}
        </button>
      </div>`,
      to: `        <div className="mb-3 flex items-center gap-3">
        {onAcceptSpecifications && isAgentMode && (
          <button
            type="button"
            onClick={onAcceptSpecifications}
            disabled={acceptingSpecifications}
            className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest bg-axiom-gold text-axiom-obsidian py-2.5 px-5 rounded-md transition-all duration-500 disabled:opacity-50"
          >
            Accept Agent Specifications
          </button>
        )}
        <button
          onClick={handleCopy}
          className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest bg-axiom-gold/5 hover:bg-axiom-gold/15 text-axiom-gold py-2.5 px-5 rounded-md transition-all duration-500 border border-axiom-gold/20"
        >
          {copied ? <FiCheck className="text-green-400" /> : <FiCopy />}
          {copied ? 'Copied' : 'Copy Output'}
        </button>
        </div>
      </div>`,
    },
  ],
  'components/agent/AgentStep2_Mission.jsx': [
    {
      from: 'export const AgentStep2_Mission = ({ data, update, onAutoGenerate }) => {',
      to: 'export const AgentStep2_Mission = ({ data, update, onAutoGenerate, purposeLocked = false }) => {',
    },
    {
      from: `        <TextArea
          label="Mission Purpose"
          placeholder="Define the outcome this agent must help achieve..."
          value={data.mission.purpose}
          onChange={e => update('mission', { purpose: e.target.value })}
          blueprint
          required
        />`,
      to: `        <TextArea
          label="Mission Purpose"
          placeholder="Define the outcome this agent must help achieve..."
          value={data.mission.purpose}
          onChange={e => update('mission', { purpose: e.target.value })}
          blueprint
          required
          readOnly={purposeLocked}
        />
        {purposeLocked ? <p className="text-[10px] font-mono text-slate-500">Locked to the mission already accepted for this run.</p> : null}`,
    },
  ],
};

export const MISSION_RETURN_REPAIRS = Object.fromEntries(Object.entries(changes).map(([path, entries]) => [path, entries.map(entry => ({ reason, ...entry }))]));
