import React, { useEffect, useState } from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
import AgentJobDetails from './AgentJobDetails';
import { agents } from '../data/dashboardData';
const {
  FiCpu
} = FiIcons;
function AgentGrid({
  agents: providedAgents,
  connection = 'disconnected'
}) {
  const [agentRows, setAgentRows] = useState(providedAgents || agents);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const isLoading = connection === 'connecting';
  useEffect(() => {
    setAgentRows(providedAgents || agents);
  }, [providedAgents]);
  const toggleAgent = (index, event) => {
    event.stopPropagation();
    setAgentRows(rows => rows.map((row, i) => i === index ? [row[0], row[1], !row[2]] : row));
  };
  return <>
      <Panel title="Agent Assignment Grid" eyebrow="ORCHESTRATION" className="agent-panel">
        <div className="table-wrap">
          {agentRows.length === 0 ? <div className="empty-state">{isLoading ? 'Resolving agent telemetry...' : 'No Active Agents'}</div> : <table>
              <thead>
                <tr><th>Agent Type</th><th>Active Jobs</th><th>Status</th></tr>
              </thead>
              <tbody>
                {agentRows.map(([name, jobs, active], index) => <tr key={name} className="agent-row" onClick={() => setSelectedAgent({
              name,
              jobs,
              active
            })} tabIndex="0" onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setSelectedAgent({
                  name,
                  jobs,
                  active
                });
              }
            }}>
                    <td><span className="agent-icon"><SafeIcon icon={FiCpu} /></span>{name}</td>
                    <td><b>{connection === 'connected' ? String(jobs).padStart(2, '0') : isLoading ? '--' : '0'}</b></td>
                    <td>
                      <button className={`toggle ${active ? 'active' : ''}`} onClick={event => toggleAgent(index, event)} aria-label={`${active ? 'Disable' : 'Enable'} ${name}`}>
                        <span />
                      </button>
                    </td>
                  </tr>)}
              </tbody>
            </table>}
        </div>
      </Panel>
      {selectedAgent && <AgentJobDetails agent={selectedAgent} onClose={() => setSelectedAgent(null)} />}
    </>;
}
export default AgentGrid;
