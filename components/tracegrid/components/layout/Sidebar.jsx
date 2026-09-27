'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { TraceGridMark } from '@/components/tracegrid/brand';

const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: 'PieChart' },
  { path: '/mission', label: 'Missions', icon: 'Target' },
  { path: '/planner', label: 'Collection', icon: 'Map' },
  { path: '/agents', label: 'Agents', icon: 'Cpu' },
  { path: '/feed', label: 'Live Feed', icon: 'Activity' },
  { path: '/validation', label: 'Validation', icon: 'Shield' },
  { path: '/evidence', label: 'Evidence', icon: 'Database' },
  { path: '/graph', label: 'Entities', icon: 'Share2' },
  { path: '/briefing', label: 'Reports', icon: 'FileText' },
  { path: '/admin', label: 'Admin', icon: 'Settings' },
];

const Sidebar = ({ userMenu, accountRole = 'administrator' }) => {
  const pathname = usePathname();
  const items = NAV_ITEMS.filter(item => item.path !== '/admin' || accountRole === 'administrator');

  return (
    <div className="w-16 md:w-64 h-screen flex-shrink-0 glass-panel rounded-none flex flex-col z-10 relative">
      <div className="p-3 md:p-6 flex items-center gap-3 border-b border-white/5">
        <TraceGridMark size="md" priority />
        <h1 className="hidden md:block text-xl font-bold tracking-wider text-white">TRACE<span className="text-cyan-400">GRID</span></h1>
      </div>

      <div className="flex-1 overflow-y-auto py-4 px-3 flex flex-col gap-1">
        {items.map((item) => (
          <Link
            key={item.path}
            href={item.path}
            title={item.label}
            aria-label={item.label}
            aria-current={pathname === item.path ? 'page' : undefined}
            className={`
              flex items-center justify-center md:justify-start gap-3 px-1 md:px-3 py-2.5 rounded-lg transition-all duration-200
              ${pathname === item.path
                ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'}
            `}
          >
            <SafeIcon name={item.icon} size={18} />
            <span className="hidden md:inline text-sm font-medium">{item.label}</span>
          </Link>
        ))}
      </div>

      {userMenu && <div className="border-t border-white/5 px-4 py-3">{userMenu}</div>}
      <div className="hidden md:flex p-4 border-t border-white/5 text-xs text-slate-500 items-center justify-between">
        <span>TraceGrid</span>
        <span>Authorized workspace</span>
      </div>
    </div>
  );
};

export default Sidebar;
