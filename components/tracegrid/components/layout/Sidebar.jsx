'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { TraceGridLogo, TraceGridMark } from '@/components/tracegrid/brand';

const NAV_SECTIONS = [
  {
    label: 'Mission Workspace',
    items: [
      { path: '/', label: 'Dashboard', icon: 'PieChart' },
      { path: '/mission', label: 'Missions', icon: 'Target' },
      { path: '/planner', label: 'Collection', icon: 'Map' },
      { path: '/agents', label: 'Agents', icon: 'Cpu' },
      { path: '/feed', label: 'Live Feed', icon: 'Activity' },
      { path: '/validation', label: 'Validation', icon: 'Shield' },
      { path: '/evidence', label: 'Evidence', icon: 'Database' },
      { path: '/graph', label: 'Entities', icon: 'Share2' },
      { path: '/briefing', label: 'Reports', icon: 'FileText' },
    ],
  },
  {
    label: 'Analyst Workspace',
    items: [
      { path: '/grid', label: 'The Grid', icon: 'Grid' },
      { path: '/axiom-forge', label: 'Axiom Forge', icon: 'Zap' },
      { path: '/analyst/fact-checker', label: 'Fact Checker', icon: 'CheckSquare' },
      { path: '/analyst/sentiment', label: 'Sentiment Analysis', icon: 'BarChart2' },
      { path: '/analyst/intelligence-report', label: 'Intelligence Information Report', icon: 'Clipboard' },
      { path: '/analyst/translator', label: 'Translator', icon: 'Globe' },
      { path: '/analyst/social-research', label: 'Social Research', icon: 'Users' },
      { path: '/analyst/information-domain', label: 'Information Domain Analysis', icon: 'Radio' },
      { path: '/analyst/entity-search', label: 'Entity Search', icon: 'Search' },
    ],
  },
  { label: 'Settings', items: [{ path: '/admin', label: 'Admin', icon: 'Settings' }] },
];

const Sidebar = ({ userMenu, accountRole = 'user' }) => {
  const pathname = usePathname();
  const sections = NAV_SECTIONS.map(section => ({
    ...section,
    items: section.items.filter(item => item.path !== '/admin' || accountRole === 'administrator'),
  })).filter(section => section.items.length);

  return (
    <div className="w-16 md:w-[220px] h-full flex-shrink-0 flex flex-col z-10 relative border-r border-[#252530] bg-[rgba(10,10,15,0.92)] backdrop-blur-[18px]">
      <div className="h-16 shrink-0 px-3 flex items-center border-b border-[#252530] md:h-auto md:px-[19px] md:pt-[18px] md:pb-5">
        <TraceGridMark size="md" priority className="md:hidden" />
        <TraceGridLogo priority className="mx-auto hidden w-full max-w-[180px] md:block" />
      </div>

      <nav aria-label="TraceGrid" className="flex-1 overflow-y-auto py-[14px] px-[10px] flex flex-col gap-4">
        {sections.map((section, index) => (
          <div key={section.label} role="group" aria-label={section.label} className={index ? 'border-t border-[#252530] pt-4' : ''}>
            <h2 className="sr-only md:not-sr-only md:mx-2 md:mt-1 md:mb-2.5 font-mono text-[8px] uppercase tracking-[0.16em] text-[#626272]">{section.label}</h2>
            <div className="flex flex-col gap-1">
              {section.items.map((item) => (
          <Link
            key={item.path}
            href={item.path}
            title={item.label}
            aria-label={item.label}
            aria-current={pathname === item.path || item.path === '/grid' && pathname.startsWith('/grid/') ? 'page' : undefined}
            className={`
              flex items-center justify-center md:justify-start gap-[10px] px-1 md:px-[10px] py-[9px] rounded-lg border text-[13px] transition-colors duration-200
              ${pathname === item.path || item.path === '/grid' && pathname.startsWith('/grid/')
                ? 'text-[#e7e7ef] border-[rgba(139,92,246,0.35)] bg-[rgba(139,92,246,0.12)]'
                : 'text-[#8d8d9b] border-transparent hover:text-[#e7e7ef] hover:border-[rgba(139,92,246,0.35)] hover:bg-[rgba(139,92,246,0.12)]'}
            `}
          >
            <SafeIcon name={item.icon} size={16} />
            <span className="hidden md:inline leading-snug">{item.label}</span>
          </Link>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {userMenu && <div className="border-t border-[#252530] px-4 py-3">{userMenu}</div>}
      <div className="hidden md:flex gap-2 p-4 border-t border-[#252530] font-mono text-[9px] tracking-[0.06em] uppercase whitespace-nowrap text-[#626272] items-center justify-between">
        <span>TraceGrid</span>
        <span>Authorized workspace</span>
      </div>
    </div>
  );
};

export default Sidebar;
