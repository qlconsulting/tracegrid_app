'use client';

import React, { useEffect, useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import SignalEntityLinking from '@/components/tracegrid/components/SignalEntityLinking';
import EntityRelationshipAudit from '@/components/tracegrid/components/EntityRelationshipAudit';
import EntityWatchlistSubscriptions from '@/components/tracegrid/components/EntityWatchlistSubscriptions';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { entityGraph, routeRegistry } from '@/lib/tracegrid/conductor-routing';

const ENTITY_DETAILS = {};

const TIME_FILTERS = [
  { value: '24h', label: 'Last 24 hours', hours: 24 },
  { value: '7d', label: 'Last 7 days', hours: 168 },
  { value: '30d', label: 'Last 30 days', hours: 720 },
  { value: 'all', label: 'All time', hours: Infinity }
];

const NODE_AGE_HOURS = {};

const EntityGraph = () => {
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [timeFilter, setTimeFilter] = useState('all');
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [relationshipTarget, setRelationshipTarget] = useState('');
  const [auditEntries, setAuditEntries] = useState([]);
  const [entityDetails, setEntityDetails] = useState(ENTITY_DETAILS);
  const [entityEdits, setEntityEdits] = useState({});
  const [removedRelationships, setRemovedRelationships] = useState([]);
  const [addedRelationships, setAddedRelationships] = useState([]);
  const published = entityGraph(routeRegistry(useRuntimeRegistry().registry));
  const graphData = useMemo(() => {
    const data = {
      nodes: published.nodes.map(node => ({ ...node })),
      links: published.links.map(link => ({ ...link, ageHours: 0 }))
    };

    Object.entries(entityEdits).forEach(([id, edit]) => {
      const node = data.nodes.find((item) => item.id === id);
      if (node) node.name = edit.name;
    });
    data.links = data.links
      .map((link) => ({ ...link, ageHours: link.ageHours ?? 0 }))
      .filter((link) => !removedRelationships.includes(`${link.source}-${link.target}`))
      .concat(addedRelationships.map((link) => ({ ...link, ageHours: 0 })));
    return data;
  }, [entityEdits, removedRelationships, addedRelationships, published]);

  useEffect(() => {
    if (!selectedEntity) setIsEditing(false);
  }, [selectedEntity]);

  const filteredGraphData = useMemo(() => {
    const selectedFilter = TIME_FILTERS.find((filter) => filter.value === timeFilter);
    const links = graphData.links.filter(
      (link) => (link.ageHours ?? 0) <= selectedFilter.hours
    );
    const connectedIds = new Set(links.flatMap((link) => [link.source, link.target]));
    const nodes = graphData.nodes.filter(
      (node) => (NODE_AGE_HOURS[node.id] ?? 0) <= selectedFilter.hours || connectedIds.has(node.id)
    );

    return { nodes, links };
  }, [timeFilter, graphData]);

  const option = useMemo(() => ({
    backgroundColor: 'transparent',
    tooltip: {},
    legend: {
      show: true,
      top: 16,
      right: 16,
      orient: 'vertical',
      selectedMode: 'multiple',
      selector: [
        { type: 'all', title: 'All' },
        { type: 'inverse', title: 'None' }
      ],
      selectorLabel: {
        color: '#c4b5fd',
        borderColor: '#30313a',
        borderWidth: 1,
        borderRadius: 4,
        padding: [4, 8]
      },
      textStyle: {
        color: '#d4d4d8'
      },
      data: ['Event/Project', 'Organization', 'Person', 'Location', 'Financial Entity']
    },
    series: [
      {
        type: 'graph',
        layout: 'force',
        data: filteredGraphData.nodes,
        links: filteredGraphData.links,
        categories: [
          { name: 'Event/Project' },
          { name: 'Organization' },
          { name: 'Person' },
          { name: 'Location' },
          { name: 'Financial Entity' }
        ],
        left: '18%',
        right: '18%',
        top: '14%',
        bottom: '14%',
        roam: true,
        label: {
          show: true,
          position: 'right',
          color: '#d4d4d8',
          distance: 10
        },
        force: {
          repulsion: 520,
          edgeLength: [120, 180],
          gravity: 0.12
        },
        lineStyle: { color: '#52525b', opacity: 0.6, width: 2, curveness: 0.1 },
        emphasis: { focus: 'adjacency', lineStyle: { width: 4 } }
      }
    ]
  }), [filteredGraphData]);

  const detail = selectedEntity ? entityDetails[selectedEntity.id] ?? (String(selectedEntity.id).startsWith('publisher:') || String(selectedEntity.id).startsWith('evidence:') ? { type: selectedEntity.category === 1 ? 'Organization' : 'Event/Project', summary: 'Recorded by the Mission Conductor from a published source name. This page does not rename conductor entities.', confidence: 'Not measured', status: 'Published', sources: published.links.filter(link => link.source === selectedEntity.id || link.target === selectedEntity.id).length } : null) : null;

  const addAuditEntry = (action, title, detailText) => {
    setAuditEntries((current) => [
      { action, title, detail: detailText, timestamp: 'Just now' },
      ...current
    ]);
  };

  const beginEditing = () => {
    setDraft({
      name: selectedEntity.name,
      confidence: detail.confidence.replace('%', ''),
      summary: detail.summary,
      status: detail.status
    });
    setRelationshipTarget('');
    setIsEditing(true);
  };

  const saveEntity = () => {
    if (!draft.name.trim()) return;

    const previousName = selectedEntity.name;
    setEntityEdits((current) => ({
      ...current,
      [selectedEntity.id]: { name: draft.name.trim() }
    }));
    setEntityDetails((current) => ({
      ...current,
      [selectedEntity.id]: {
        ...current[selectedEntity.id],
        confidence: `${draft.confidence.replace('%', '')}%`,
        summary: draft.summary,
        status: draft.status
      }
    }));
    setSelectedEntity((current) => ({ ...current, name: draft.name.trim() }));
    addAuditEntry(
      'Updated',
      `Entity updated: ${draft.name.trim()}`,
      previousName === draft.name.trim()
        ? 'Entity confidence, status, or summary was updated.'
        : `Entity name changed from ${previousName} to ${draft.name.trim()}.`
    );
    setIsEditing(false);
  };

  const addRelationship = () => {
    if (!relationshipTarget) return;

    const exists = graphData.links.some((link) => (
      (link.source === selectedEntity.id && link.target === relationshipTarget) ||
      (link.source === relationshipTarget && link.target === selectedEntity.id)
    ));

    if (!exists) {
      const targetEntity = graphData.nodes.find((node) => node.id === relationshipTarget);
      setAddedRelationships((current) => [
        ...current,
        { source: selectedEntity.id, target: relationshipTarget }
      ]);
      addAuditEntry(
        'Added',
        'Relationship added',
        `${selectedEntity.name} is now linked to ${targetEntity?.name || 'the selected entity'}.`
      );
    }
    setRelationshipTarget('');
  };

  const removeRelationship = (relationship) => {
    const key = `${relationship.source}-${relationship.target}`;
    const addedIndex = addedRelationships.findIndex((link) => (
      link.source === relationship.source && link.target === relationship.target
    ));
    const linkedId = relationship.source === selectedEntity.id ? relationship.target : relationship.source;
    const linkedEntity = graphData.nodes.find((node) => node.id === linkedId);

    if (addedIndex >= 0) {
      setAddedRelationships((current) => current.filter((_, index) => index !== addedIndex));
    } else {
      setRemovedRelationships((current) => [...current, key]);
    }
    addAuditEntry(
      'Removed',
      'Relationship removed',
      `${selectedEntity.name} is no longer linked to ${linkedEntity?.name || 'the selected entity'}.`
    );
  };

  const selectedRelationships = selectedEntity
    ? graphData.links.filter((link) => link.source === selectedEntity.id || link.target === selectedEntity.id)
    : [];

  return (
    <div className="flex min-h-[820px] flex-col space-y-6">
      <header className="flex justify-between items-end">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Entity Graph</h1>
          <p className="text-slate-400 text-sm">Interactive relationship mapping of extracted entities.</p>
        </div>
        <div className="flex gap-2">
          <button className="p-2 bg-slate-800 rounded-sm hover:bg-slate-700 text-white"><SafeIcon name="ZoomIn" size={16} /></button>
          <button className="p-2 bg-slate-800 rounded-sm hover:bg-slate-700 text-white"><SafeIcon name="ZoomOut" size={16} /></button>
        </div>
      </header>

      <GlassPanel className="relative min-h-[740px] flex-1 overflow-hidden p-2">
        <div className="absolute top-4 left-4 z-10 p-4 bg-slate-900/80 backdrop-blur-sm border border-slate-800 rounded-lg shadow-lg">
          <h4 className="text-xs font-semibold text-slate-400 mb-3 uppercase">Legend</h4>
          <div className="space-y-2 text-sm text-slate-300">
            <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-purple-400"></div> Event/Project</div>
            <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-cyan-400"></div> Organization</div>
            <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-green-400"></div> Person</div>
            <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-red-400"></div> Location</div>
          </div>
        </div>

        <div className="absolute bottom-4 left-4 z-10 flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/90 p-3 shadow-lg backdrop-blur-sm">
          <SafeIcon name="Calendar" size={16} className="text-cyan-400" />
          <label htmlFor="graph-time-filter" className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Observed
          </label>
          <select
            id="graph-time-filter"
            value={timeFilter}
            onChange={(event) => {
              setTimeFilter(event.target.value);
              setSelectedEntity(null);
            }}
            className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-white outline-hidden transition-colors focus:border-cyan-400"
          >
            {TIME_FILTERS.map((filter) => (
              <option key={filter.value} value={filter.value}>{filter.label}</option>
            ))}
          </select>
          <span className="border-l border-slate-700 pl-3 text-xs text-slate-400">
            {filteredGraphData.nodes.length} entities · {filteredGraphData.links.length} relationships
          </span>
        </div>

        {selectedEntity && detail && (
          <aside className="absolute top-4 right-4 z-10 w-72 bg-slate-900/95 backdrop-blur-sm border border-slate-700 rounded-lg shadow-xl p-5">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <p className="text-xs uppercase tracking-wider text-cyan-400">{detail.type}</p>
                <h2 className="mt-1 text-lg font-semibold text-white">{selectedEntity.name}</h2>
              </div>
              <button
                onClick={() => setSelectedEntity(null)}
                className="p-1 text-slate-400 hover:text-white transition-colors"
                aria-label="Close entity details"
              >
                <SafeIcon name="X" size={18} />
              </button>
            </div>

            <p className="text-sm leading-6 text-slate-300">{detail.summary}</p>

            <div className="grid grid-cols-2 gap-3 my-5">
              <div className="rounded-lg bg-slate-800/70 p-3">
                <p className="text-xs text-slate-500">Confidence</p>
                <p className="mt-1 font-semibold text-cyan-400">{detail.confidence}</p>
              </div>
              <div className="rounded-lg bg-slate-800/70 p-3">
                <p className="text-xs text-slate-500">Status</p>
                <p className="mt-1 font-semibold text-green-400">{detail.status}</p>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-800 pt-4 text-sm">
              <div className="flex items-center justify-between text-slate-400">
                <span className="flex items-center gap-2"><SafeIcon name="GitBranch" size={15} /> Relationships</span>
                <span className="text-white">{selectedRelationships.length}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span className="flex items-center gap-2"><SafeIcon name="FileText" size={15} /> Source records</span>
                <span className="text-white">{detail.sources}</span>
              </div>
            </div>

            {!isEditing && !String(selectedEntity.id).startsWith('publisher:') && !String(selectedEntity.id).startsWith('evidence:') && (
              <button onClick={beginEditing} className="mt-5 flex w-full items-center justify-center gap-2 rounded-md border border-cyan-500/50 px-3 py-2 text-sm font-semibold text-cyan-300 transition-colors hover:bg-cyan-500/10">
                <SafeIcon name="Edit3" size={15} /> Edit entity
              </button>
            )}

            {isEditing && (
              <div className="mt-5 border-t border-slate-800 pt-4">
                <div className="space-y-3">
                  <input
                    value={draft.name}
                    onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                    className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400"
                    aria-label="Entity name"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={draft.confidence}
                      onChange={(event) => setDraft((current) => ({ ...current, confidence: event.target.value }))}
                      className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400"
                      aria-label="Entity confidence"
                      placeholder="Confidence"
                    />
                    <select
                      value={draft.status}
                      onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))}
                      className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400"
                      aria-label="Entity status"
                    >
                      <option>Active</option>
                      <option>Monitored</option>
                      <option>Observed</option>
                      <option>Under Review</option>
                    </select>
                  </div>
                  <textarea
                    value={draft.summary}
                    onChange={(event) => setDraft((current) => ({ ...current, summary: event.target.value }))}
                    className="min-h-20 w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400"
                    aria-label="Entity summary"
                  />
                  <div className="flex gap-2">
                    <button onClick={() => setIsEditing(false)} className="flex-1 rounded-md border border-slate-700 px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-slate-800">Cancel</button>
                    <button onClick={saveEntity} className="flex-1 rounded-md bg-cyan-500 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400">Save</button>
                  </div>
                </div>

                <div className="mt-5 border-t border-slate-800 pt-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Edit relationships</p>
                  <div className="space-y-2">
                    {selectedRelationships.map((relationship) => {
                      const linkedId = relationship.source === selectedEntity.id ? relationship.target : relationship.source;
                      const linkedEntity = graphData.nodes.find((node) => node.id === linkedId);

                      return (
                        <div key={`${relationship.source}-${relationship.target}`} className="flex items-center justify-between rounded-md bg-slate-800/70 px-3 py-2 text-sm text-slate-300">
                          <span>{linkedEntity?.name}</span>
                          <button onClick={() => removeRelationship(relationship)} className="text-slate-500 transition-colors hover:text-red-400" aria-label={`Remove relationship with ${linkedEntity?.name}`}>
                            <SafeIcon name="Trash2" size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <select
                      value={relationshipTarget}
                      onChange={(event) => setRelationshipTarget(event.target.value)}
                      className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-2 text-sm text-white outline-hidden focus:border-cyan-400"
                      aria-label="Relationship target entity"
                    >
                      <option value="">Link to entity</option>
                      {graphData.nodes.filter((node) => node.id !== selectedEntity.id).map((node) => (
                        <option key={node.id} value={node.id}>{node.name}</option>
                      ))}
                    </select>
                    <button onClick={addRelationship} className="rounded-md border border-cyan-500/50 px-3 text-cyan-300 transition-colors hover:bg-cyan-500/10" aria-label="Add relationship">
                      <SafeIcon name="Plus" size={16} />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </aside>
        )}

        <ReactECharts
          option={option}
          style={{ height: '740px', width: '100%' }}
          onEvents={{ click: (params) => params.dataType === 'node' && setSelectedEntity(params.data) }}
        />
      </GlassPanel>

      <EntityWatchlistSubscriptions nodes={graphData.nodes} />
      <SignalEntityLinking nodes={graphData.nodes} />
      <EntityRelationshipAudit entries={auditEntries} />
    </div>
  );
};

export default EntityGraph;
