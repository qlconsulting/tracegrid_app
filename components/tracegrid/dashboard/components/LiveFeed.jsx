import React, { useEffect, useState } from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
import { feedItems } from '../data/dashboardData';
const {
  FiCalendar,
  FiExternalLink,
  FiCheckCircle,
  FiXCircle,
  FiMinusCircle
} = FiIcons;
const statusIcons = {
  Succeeded: FiCheckCircle,
  Failed: FiXCircle,
  Canceled: FiMinusCircle
};
function LiveFeed({
  events,
  connection = 'disconnected'
}) {
  const [date, setDate] = useState(connection === 'connected' ? '2025-05-28' : '');
  const isLoading = connection === 'connecting';
  const displayedEvents = events || (connection === 'connected' ? feedItems : []);
  useEffect(() => {
    setDate(connection === 'connected' ? '2025-05-28' : '');
  }, [connection]);
  return <Panel title="Live Task & Evidence Feed" eyebrow="PIPELINE ACTIVITY" className="feed-panel" action={<span className={`pulse-label ${isLoading ? 'connection-loading' : ''}`}><i /> {isLoading ? 'CONNECTING' : connection === 'connected' ? 'STREAMING' : 'STREAM IDLE'}</span>}>
      <label className="date-filter">
        <SafeIcon icon={FiCalendar} />
        <span>Activity date</span>
        <input type="date" value={date} onChange={event => setDate(event.target.value)} />
      </label>
      <div className="feed-head">
        <span>Task / Signal</span><span>Timestamp</span><span>Result</span><span>Action</span>
      </div>
      <div className="feed-list">
        {displayedEvents.length === 0 ? <div className="empty-state">{isLoading ? 'Awaiting stream connection...' : 'No Active Tasks'}</div> : displayedEvents.map(item => {
        const StatusIcon = statusIcons[item.status] || FiMinusCircle;
        return <article className="feed-item" key={item.id}>
                <div className="feed-id"><i /><b>{item.id}</b></div>
                <div className="feed-time"><b>{item.time}</b><span>{item.date}</span></div>
                <span className={`status ${item.status.toLowerCase()}`}>
                  <SafeIcon icon={StatusIcon} /> {item.status}
                </span>
                <button className="report-link">{item.action}<SafeIcon icon={FiExternalLink} /></button>
              </article>;
      })}
      </div>
      <div className="feed-footer"><span>{displayedEvents.length ? `Showing latest ${displayedEvents.length} events` : 'Awaiting Stream Ingestion...'}</span><button>View full activity log</button></div>
    </Panel>;
}
export default LiveFeed;
