'use client';

import dynamic from 'next/dynamic';

const EntityGraph = dynamic(() => import('@/components/tracegrid/pages/EntityGraph'), { ssr: false });

export default function GraphPage() {
  return <EntityGraph />;
}
