import ProgressFill from '../common/ProgressFill';
import React from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
const {
  FiX,
  FiActivity,
  FiClock,
  FiChevronRight
} = FiIcons;
const jobData = {
  'Mission Conductor': {
    mission: 'Operation Nightglass',
    queue: 'Priority orchestration',
    progress: 78,
    started: '14:06:22 UTC',
    next: 'Validation handoff'
  },
  'Planning Agent': {
    mission: 'Operation Nightglass',
    queue: 'Dependency mapping',
    progress: 64,
    started: '14:18:09 UTC',
    next: 'Requirement review'
  },
  'Browser Collector': {
    mission: 'Source sweep / TG-047-A',
    queue: 'Web evidence acquisition',
    progress: 91,
    started: '14:21:47 UTC',
    next: 'Evidence packaging'
  },
  'Signal Monitor': {
    mission: 'Global signal watch',
    queue: 'Telemetry monitoring',
    progress: 52,
    started: '13:58:31 UTC',
    next: 'Coverage assessment'
  }
};
function AgentJobDetails({
  agent,
  onClose
}) {
  const details = jobData[agent.name] || {
    mission: 'Operation Nightglass',
    queue: 'Assigned mission workload',
    progress: 47,
    started: '14:24:03 UTC',
    next: 'Awaiting task update'
  };
  return <div className="job-detail-backdrop" onClick={onClose}>
      <aside className="job-detail-panel" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="job-detail-title">
        <header className="job-detail-header">
          <div>
            <span className="eyebrow">AGENT JOB DETAILS</span>
            <h2 id="job-detail-title">{agent.name}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close job details">
            <SafeIcon icon={FiX} />
          </button>
        </header>

        <div className="job-detail-status">
          <span className="job-status-dot" />
          <b>{agent.active ? 'ACTIVE' : 'STANDBY'}</b>
          <span>{agent.jobs} assigned jobs</span>
        </div>

        <div className="job-detail-block">
          <span>Current mission</span>
          <strong>{details.mission}</strong>
        </div>

        <div className="job-detail-grid">
          <div>
            <span><SafeIcon icon={FiActivity} /> Queue</span>
            <b>{details.queue}</b>
          </div>
          <div>
            <span><SafeIcon icon={FiClock} /> Started</span>
            <b>{details.started}</b>
          </div>
        </div>

        <div className="job-progress">
          <div><span>Execution progress</span><b>{details.progress}%</b></div>
          <div className="progress"><ProgressFill value={details.progress} /></div>
        </div>

        <div className="job-next">
          <span>Next action</span>
          <b>{details.next}</b>
          <SafeIcon icon={FiChevronRight} />
        </div>
      </aside>
    </div>;
}
export default AgentJobDetails;
