'use client';

import React from 'react';
import ReactECharts from 'echarts-for-react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import MissionProgressTracker from '@/components/tracegrid/components/dashboard/MissionProgressTracker';

const Dashboard = () => {
  const lineOptions = {
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(16, 17, 22, 0.9)', borderColor: '#30313a', textStyle: { color: '#e4e4e7' } },
    grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
    xAxis: { type: 'category', boundaryGap: false, data: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00'], axisLine: { lineStyle: { color: '#52525b' } } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#1a1b22' } } },
    series: [
      { name: 'Signals', type: 'line', smooth: true, data: [120, 132, 101, 134, 290, 230, 210], itemStyle: { color: '#a78bfa' }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(139, 92, 246, 0.5)' }, { offset: 1, color: 'rgba(139, 92, 246, 0)' }] } } }
    ]
  };

  const radarOptions = {
    tooltip: {},
    radar: {
      indicator: [
        { name: 'OSINT', max: 100 }, { name: 'DarkWeb', max: 100 }, { name: 'Financial', max: 100 }, { name: 'Social', max: 100 }, { name: 'Corporate', max: 100 }
      ],
      shape: 'polygon', splitNumber: 4,
      axisName: { color: '#a1a1aa' },
      splitLine: { lineStyle: { color: ['rgba(255, 255, 255, 0.1)'] } },
      splitArea: { show: false },
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.2)' } }
    },
    series: [{
      type: 'radar',
      data: [{ value: [85, 42, 78, 90, 60], name: 'Source Diversity', itemStyle: { color: '#c084fc' }, areaStyle: { color: 'rgba(192, 132, 252, 0.3)' } }]
    }]
  };

  return (
    <div className="space-y-6">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">Confidence Dashboard</h1>
        <p className="text-slate-400 text-sm">System-wide intelligence collection metrics and validation states.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Average Confidence', value: '87.4%', icon: 'Percent', color: 'text-cyan-400' },
          { label: 'Evidence Count', value: '14,205', icon: 'Database', color: 'text-purple-400' },
          { label: 'Active Missions', value: '12', icon: 'Target', color: 'text-green-400' },
          { label: 'Collection Velocity', value: '45/min', icon: 'Zap', color: 'text-amber-400' }
        ].map((stat, i) => (
          <GlassPanel key={i} className="p-5 flex items-center gap-4">
            <div className={`p-3 rounded-lg bg-slate-800 ${stat.color}`}>
              <SafeIcon name={stat.icon} size={24} />
            </div>
            <div>
              <p className="text-sm text-slate-400">{stat.label}</p>
              <h3 className="text-2xl font-bold text-white">{stat.value}</h3>
            </div>
          </GlassPanel>
        ))}
      </div>

      <MissionProgressTracker />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <GlassPanel className="p-6 lg:col-span-2">
          <h3 className="text-lg font-medium text-white mb-4">Signal Density (24h)</h3>
          <ReactECharts option={lineOptions} style={{ height: '300px' }} theme="dark" opts={{ renderer: 'svg' }} />
        </GlassPanel>
        <GlassPanel className="p-6">
          <h3 className="text-lg font-medium text-white mb-4">Source Diversity</h3>
          <ReactECharts option={radarOptions} style={{ height: '300px' }} theme="dark" opts={{ renderer: 'svg' }} />
        </GlassPanel>
      </div>
    </div>
  );
};

export default Dashboard;
