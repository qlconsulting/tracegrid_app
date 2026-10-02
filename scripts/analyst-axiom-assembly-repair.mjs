// Owner-requested UI repair, 2026-10-02. Generated content and validation stay unchanged.
const reason = '2026-10-02: Agent Architecture Assembly must light only completed phases and identify the current phase; default field values are not completion.';
const changes = {
  'App.jsx': [
    { from: '  const [currentStep, setCurrentStep] = useState(1);', to: '  const [currentStep, setCurrentStep] = useState(1);\n  const [completedAgentStep, setCompletedAgentStep] = useState(0);' },
    { from: '  const updateState = (section, payload) => {\n    setFormData', to: '  const updateState = (section, payload) => {\n    if (isAgentMode) setCompletedAgentStep(previous => Math.min(previous, currentStep - 1));\n    setFormData' },
    { from: '  const handleGeneratorModeChange = (mode) => {\n    setGeneratorMode(mode);', to: '  const handleGeneratorModeChange = (mode) => {\n    setCompletedAgentStep(0);\n    setGeneratorMode(mode);' },
    { from: '    if (currentStep < stepsConfig.length) {\n      setCurrentStep((step) => step + 1);', to: '    if (currentStep < stepsConfig.length) {\n      if (isAgentMode) setCompletedAgentStep(previous => Math.max(previous, currentStep));\n      setCurrentStep((step) => step + 1);' },
    { from: '  const handlePurgeConfirm = () => {\n    setPromptData(promptInitialState);', to: '  const handlePurgeConfirm = () => {\n    setCompletedAgentStep(0);\n    setPromptData(promptInitialState);' },
    { from: '                      mode={generatorMode}\n                    />', to: '                      mode={generatorMode}\n                      currentStep={currentStep}\n                      currentPhase={stepsConfig[currentStep - 1].title}\n                      completedAgentStep={completedAgentStep}\n                    />' },
  ],
  'components/RightPanel.jsx': [
    { from: 'export const RightPanel = ({ state, isGenerated, isGenerating, mode }) => {', to: "export const RightPanel = ({ state, isGenerated, isGenerating, mode, currentStep = 1, currentPhase = 'Agent Identity', completedAgentStep = 0 }) => {" },
    { from: '                  Monitoring Framework Inputs...', to: "                  {isAgentMode ? `Phase ${String(currentStep).padStart(2, '0')} · ${currentPhase} · ${completedAgentStep}/6 complete` : 'Monitoring Framework Inputs...'}" },
    { from: '          <div className="space-y-16">', to: '          <div className="space-y-16" role={isAgentMode ? \'list\' : undefined} aria-label={isAgentMode ? \'Agent assembly progress\' : undefined}>' },
    ...[
      ['FiCpu', 'Agent Identity Core', '!!state.identity?.role'],
      ['FiTarget', 'Mission Directive', '!!state.mission?.purpose'],
      ['FiLayers', 'Capability Stack', 'state.capabilities?.core?.length > 0'],
      ['FiCpu', 'Reasoning Engine', '!!state.reasoning?.style'],
      ['FiUsers', 'Collaboration Model', '!!state.collaboration?.workingMode'],
      ['FiShield', 'Operational Doctrine', '!!state.doctrine?.executionStyle'],
    ].map(([icon, title, active], index) => ({
      from: `<AssemblyNode icon={<${icon} />} title="${title}" active={${active}}>` ,
      to: `<AssemblyNode icon={<${icon} />} title="${title}" step={${index + 1}} current={currentStep === ${index + 1}} active={completedAgentStep >= ${index + 1}}>` ,
    })),
    { from: 'const AssemblyNode = ({ icon, title, active, children }) => (\n  <div className="relative pl-24 group">', to: 'const AssemblyNode = ({ icon, title, active, step, current, children }) => (\n  <div className="relative pl-24 group" role={step ? \'listitem\' : undefined} data-assembly-step={step} data-complete={step ? active : undefined} aria-current={current ? \'step\' : undefined} aria-label={step ? `${title}: ${active ? \'Completed\' : \'Not completed\'}` : undefined}>' },
    { from: '        {title}\n      </h4>', to: '        {title}\n        {current && <span className="ml-2 text-[9px] font-normal tracking-normal text-slate-400">Current phase</span>}\n      </h4>' },
  ],
};
export const AGENT_ASSEMBLY_REPAIRS = Object.fromEntries(Object.entries(changes).map(([path, entries]) => [path, entries.map(entry => ({ reason, ...entry }))]));
