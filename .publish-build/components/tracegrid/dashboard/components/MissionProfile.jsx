import React from 'react';
import Link from 'next/link';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
const {
  FiEdit3,
  FiPlus,
  FiCalendar,
  FiActivity
} = FiIcons;
const emptyMetrics=[{label:'Average Confidence',value:'—',suffix:'',trend:'No measured numeric score'},{label:'Evidence Count',value:'0',suffix:'',trend:'—'},{label:'Active Missions',value:'0',suffix:'',trend:'—'},{label:'Recorded Executions',value:'0',suffix:'',trend:'—'}];
function MissionProfile({
  mission,
  connection = 'disconnected'
}) {
  const isLoading = connection === 'connecting';
  const hasActiveMission = connection === 'connected' && mission;
  const displayMission = mission || {
    code: '--',
    name: '--',
    description: 'Awaiting active mission initialization',
    conductor: '--',
    phase: '--',
    timeRange: '--'
  };
  const missionAttributes = [['Region requested', hasActiveMission ? mission.region || '--' : '--'], ['Output language', hasActiveMission ? mission.language || '--' : '--'], ['Entity Types Assessed', hasActiveMission ? mission.entityTypesAssessed || '--' : '--']];
  return <Panel className="mission-profile">
      <div className="mission-top">
        <div className="mission-identity">
          <span className="mission-kicker"><i /> {isLoading ? 'RESOLVING MISSION' : hasActiveMission ? `CURRENT MISSION / ${displayMission.code}` : 'NO ACTIVE MISSION'}</span>
          <h1>Operation <strong>{hasActiveMission ? displayMission.name : '--'}</strong></h1>
          <p>{hasActiveMission ? displayMission.description : 'Awaiting active mission initialization'}</p>
        </div>
        <div className="mission-actions">
          <Link href="/mission" className="button secondary"><SafeIcon icon={FiEdit3} /> {hasActiveMission?'Open Mission':'Edit Intake'}</Link>
          {!hasActiveMission&&<Link href="/mission" className="button primary"><SafeIcon icon={FiPlus} /> Define Mission</Link>}
        </div>
      </div>
      <div className="mission-meta">
        <div><span>Conductor</span><b>{hasActiveMission ? displayMission.conductor : '--'}</b></div>
        <div><span>Active Phase</span><b className="phase"><SafeIcon icon={FiActivity} /> {hasActiveMission ? displayMission.phase : '--'}</b></div>
        <div><span>Run Date &amp; Time Range</span><b><SafeIcon icon={FiCalendar} /> {hasActiveMission ? displayMission.timeRange : '--'}</b></div>
      </div>
      <div className="metric-grid">
        {(hasActiveMission?mission.metrics:emptyMetrics).map(({label,value,suffix,trend}) => <div className="metric" key={label}>
            <span>{label}</span>
            <div><b>{isLoading ? '--' : value}</b><em>{suffix}</em></div>
            <small>{isLoading ? 'RESOLVING' : trend}</small>
          </div>)}
      </div>
      <div className="mission-meta mission-attributes">
        {missionAttributes.map(([label, value]) => <div key={label} className="mission-attribute">
            <span> {label}: </span>
            <b>
              {isLoading ? '--' : value}
            </b>
          </div>)}
      </div>
    </Panel>;
}
export default MissionProfile;
