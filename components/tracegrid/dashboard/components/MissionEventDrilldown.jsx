import ProgressFill from '../common/ProgressFill';
import React from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
const {
  FiActivity,
  FiX,
  FiCheckCircle,
  FiRadio
} = FiIcons;
function MissionEventDrilldown({
  event,
  onClose
}) {
  if (!event) return null;
  const statusLabel = event.status === 'complete' ? 'PHASE COMPLETE' : event.status === 'active' ? 'IN PROGRESS' : event.status.toUpperCase();
  const details = event.details || [];
  return <section className="timeline-drilldown" aria-live="polite">
      <div className="timeline-drilldown-header">
        <div className="timeline-drilldown-title">
          <span className="timeline-drilldown-icon">
            <SafeIcon icon={event.status === 'active' ? FiRadio : FiActivity} />
          </span>
          <div>
            <span className="timeline-drilldown-kicker">{event.phase} / EVENT DRILLDOWN</span>
            <h3>{event.title}</h3>
          </div>
        </div>
        <button className="timeline-drilldown-close" type="button" onClick={onClose} aria-label="Close event drilldown">
          <SafeIcon icon={FiX} />
        </button>
      </div>

      <div className="timeline-drilldown-grid">
        <div className="timeline-drilldown-summary">
          <span className="timeline-drilldown-status"><i /> {statusLabel}</span>
          <p>{event.description}</p>
        </div>
        <div className="timeline-drilldown-metric">
          <span>COMPLETION</span>
          <strong>{event.progress===null?'—':`${event.progress}%`}</strong>
          {event.progress!==null&&<i><ProgressFill value={event.progress} /></i>}
        </div>
        <div className="timeline-drilldown-metric">
          <span>MISSION TIME</span>
          <strong>{event.time}</strong>
          <small>No phase timestamp recorded</small>
        </div>
      </div>

      <ul className="timeline-drilldown-details">
        {details.map((detail, index) => <li key={`${event.id}-detail-${index}`}>
            <SafeIcon icon={FiCheckCircle} />
            <span>{detail}</span>
          </li>)}
      </ul>
    </section>;
}
export default MissionEventDrilldown;
