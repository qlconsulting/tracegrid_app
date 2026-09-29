import React from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
const {
  FiEdit3,
  FiPlus,
  FiCalendar,
  FiActivity
} = FiIcons;
const metrics = [['Average Confidence', '87.4', '%', '+2.8%'], ['Evidence Count', '12,840', '', '+328'], ['Active Missions', '07', '', '2 critical'], ['Recorded Executions', '1,284', '', '+74 today']];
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
  const missionAttributes = [['Region', hasActiveMission ? mission.region || '--' : '--'], ['Language', hasActiveMission ? mission.language || '--' : '--'], ['Entity Types Assessed', hasActiveMission ? mission.entityTypesAssessed || '--' : '--']];
  return <Panel className="mission-profile">
      <div className="mission-top">
        <div className="mission-identity">
          <span className="mission-kicker"><i /> {isLoading ? 'RESOLVING MISSION' : hasActiveMission ? `ACTIVE MISSION / ${displayMission.code}` : 'NO ACTIVE MISSION'}</span>
          <h1>Operation <strong>{hasActiveMission ? displayMission.name : '--'}</strong></h1>
          <p>{hasActiveMission ? displayMission.description : 'Awaiting active mission initialization'}</p>
        </div>
        <div className="mission-actions">
          <button className="button secondary"><SafeIcon icon={FiEdit3} /> Edit Mission</button>
          <button className="button primary"><SafeIcon icon={FiPlus} /> Define Mission</button>
        </div>
      </div>
      <div className="mission-meta">
        <div><span>Conductor</span><b>{hasActiveMission ? displayMission.conductor : '--'}</b></div>
        <div><span>Active Phase</span><b className="phase"><SafeIcon icon={FiActivity} /> {hasActiveMission ? displayMission.phase : '--'}</b></div>
        <div><span>Date &amp; Time Range</span><b><SafeIcon icon={FiCalendar} /> {hasActiveMission ? displayMission.timeRange : '--'}</b></div>
      </div>
      <div className="metric-grid">
        {metrics.map(([label, value, suffix, trend]) => <div className="metric" key={label}>
            <span>{label}</span>
            <div><b>{isLoading ? '--' : hasActiveMission ? value : '0'}</b><em>{suffix}</em></div>
            <small>{isLoading ? 'RESOLVING' : hasActiveMission ? trend : '--'}</small>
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
