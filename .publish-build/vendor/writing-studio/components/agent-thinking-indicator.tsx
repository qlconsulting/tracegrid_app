export function AgentThinkingIndicator({ label = "Preparing response" }: { label?: string }) {
  return (
    <div className="agent-thinking-indicator" role="status" aria-live="polite" aria-label={label}>
      <span className="agent-thinking-graphic" aria-hidden="true">
        <span className="agent-thinking-ring agent-thinking-ring-outer" />
        <span className="agent-thinking-ring agent-thinking-ring-inner" />
        <span className="agent-thinking-core" />
        <i className="agent-thinking-node agent-thinking-node-one" />
        <i className="agent-thinking-node agent-thinking-node-two" />
        <i className="agent-thinking-node agent-thinking-node-three" />
      </span>
      <span className="sr-only">{label}...</span>
    </div>
  );
}
