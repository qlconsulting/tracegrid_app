import React, { useMemo, useState } from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
const {
  FiAlertTriangle,
  FiChevronDown,
  FiSliders
} = FiIcons;
const defaultRules = [{
  id: 'coverage-gap',
  name: 'Coverage gap detected',
  description: 'Alert when live signals leave a geographic coverage gap.',
  threshold: '3 gaps',
  enabled: true
}, {
  id: 'confidence-floor',
  name: 'Confidence below floor',
  description: 'Alert when evidence confidence drops below the configured floor.',
  threshold: '70%',
  enabled: true
}, {
  id: 'ingestion-latency',
  name: 'Ingestion latency',
  description: 'Alert when telemetry ingestion exceeds the response window.',
  threshold: '30 sec',
  enabled: false
}, {
  id: 'task-failure',
  name: 'Task failure rate',
  description: 'Alert when failed or canceled tasks exceed the safe limit.',
  threshold: '10%',
  enabled: true
}];
function TelemetryAlertRules({
  connection = 'disconnected',
  signals = [],
  feedEvents = []
}) {
  const [rules, setRules] = useState(defaultRules);
  const [expanded, setExpanded] = useState(null);
  const isLoading = connection === 'connecting';
  const isConnected = connection === 'connected';
  const liveStatus = useMemo(() => {
    if (!isConnected) return 'NO LIVE EVALUATION';
    const failedEvents = feedEvents.filter(event => event.status === 'Failed' || event.status === 'Canceled');
    return `${signals.length} SIGNALS / ${failedEvents.length} EXCEPTIONS`;
  }, [feedEvents, isConnected, signals.length]);
  const toggleRule = id => {
    setRules(current => current.map(rule => rule.id === id ? {
      ...rule,
      enabled: !rule.enabled
    } : rule));
  };
  return <Panel title="Telemetry Alert Rules" eyebrow="DETECTION POLICY" className="alert-rules-panel" action={<SafeIcon icon={FiSliders} className="header-icon" />}>
      <div className={`alert-rules-status ${isLoading ? 'connection-loading' : ''}`}>
        <span><i /> {isLoading ? 'CONNECTING TELEMETRY' : liveStatus}</span>
        <b>{rules.filter(rule => rule.enabled).length}/{rules.length} ENABLED</b>
      </div>

      <div className="alert-rule-list">
        {rules.map(rule => {
        const isExpanded = expanded === rule.id;
        return <div className={`alert-rule ${rule.enabled ? 'enabled' : ''}`} key={rule.id}>
              <div className="alert-rule-row">
                <span className="alert-rule-icon">
                  <SafeIcon icon={FiAlertTriangle} />
                </span>
                <button type="button" className="alert-rule-summary" onClick={() => setExpanded(isExpanded ? null : rule.id)} aria-expanded={isExpanded}>
                  <strong>{rule.name}</strong>
                  <span>{rule.threshold}</span>
                </button>
                <button type="button" className={`alert-rule-toggle ${rule.enabled ? 'active' : ''}`} onClick={() => toggleRule(rule.id)} aria-label={`${rule.enabled ? 'Disable' : 'Enable'} ${rule.name}`} aria-pressed={rule.enabled}>
                  <i />
                </button>
                <button type="button" className="alert-rule-expand" onClick={() => setExpanded(isExpanded ? null : rule.id)} aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${rule.name}`}>
                  <SafeIcon icon={FiChevronDown} />
                </button>
              </div>
              {isExpanded && <p>{rule.description}</p>}
            </div>;
      })}
      </div>

      <div className="alert-rules-footer">
        <span>{isLoading ? 'Resolving policy state...' : isConnected ? 'Rules evaluate live telemetry' : 'Rules idle until stream connects'}</span>
        <b>{isConnected ? 'MONITORING' : '--'}</b>
      </div>
    </Panel>;
}
export default TelemetryAlertRules;
