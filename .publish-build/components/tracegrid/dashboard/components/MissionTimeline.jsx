import ProgressFill from '../common/ProgressFill';
import React, { useState } from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
import MissionEventDrilldown from './MissionEventDrilldown';
const {
  FiCheck,
  FiRadio,
  FiClock,
  FiChevronRight
} = FiIcons;
function MissionTimeline({
  events = [],
  connection = 'connecting'
}) {
  const [selectedEvent, setSelectedEvent] = useState(null);
  const isConnected = connection === 'connected';
  const isLoading = connection === 'connecting';
  const activeEvent = events.find(event => event.id === selectedEvent);
  return <Panel title="Mission Timeline" eyebrow="CURRENT MISSION / RECORDED PHASES" className="mission-timeline-panel" action={<span className={`timeline-connection ${isConnected ? 'connected' : ''}`}>
          <i /> {isConnected ? 'LIVE SYNC' : isLoading ? 'CONNECTING' : 'STREAM IDLE'}
        </span>}>
      {events.length ? <div className="timeline-track" role="group" aria-label="Mission phases">
          {events.map(event => {
        const isComplete = event.status === 'complete';
        const isActive = event.status === 'active';
        return <button className={`timeline-event ${isActive ? 'active' : ''} ${selectedEvent === event.id ? 'selected' : ''}`} key={event.id} type="button" onClick={() => setSelectedEvent(event.id)} aria-pressed={selectedEvent === event.id} aria-label={`View details for ${event.title}`}>
                <span className="timeline-line" aria-hidden="true">
                  <i className={isComplete || isActive ? 'lit' : ''} />
                </span>
                <span className="timeline-node">
                  <SafeIcon icon={isComplete ? FiCheck : isActive ? FiRadio : FiClock} />
                </span>
                <span className="timeline-event-content">
                  <span className="timeline-event-top">
                    <span className="timeline-phase">{event.phase}</span>
                    <span className="timeline-time">{event.time}</span>
                  </span>
                  <strong>{event.title}</strong>
                  <span className="timeline-description">{event.description}</span>
                  {event.progress!==null&&<span className="timeline-progress"><ProgressFill value={event.progress}/></span>}
                  <span className="timeline-event-footer">
                    <span>{isComplete?'Completed':isActive?'In progress':event.status}</span>
                    <SafeIcon icon={FiChevronRight} />
                  </span>
                </span>
              </button>;
      })}
        </div> : <div className="empty-state timeline-empty-state">
          {isLoading ? 'Resolving mission timeline...' : 'Awaiting active mission timeline...'}
        </div>}
      <MissionEventDrilldown event={activeEvent} onClose={() => setSelectedEvent(null)} />
    </Panel>;
}
export default MissionTimeline;
