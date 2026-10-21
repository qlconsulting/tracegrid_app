import '@fontsource-variable/zalando-sans-semiexpanded';
import { WritingStudioWorkspace } from '@/vendor/writing-studio/components/writing-studio-workspace';
import { STUDIO_STYLES } from '@/vendor/writing-studio/studio-styles';
import { getWritingStudioData } from '@/vendor/writing-studio/lib/workspace-actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export default async function IntelligenceReportPage() {
  const data = await getWritingStudioData();
  return <div className="tracegrid-writing-studio levlab-shell min-h-screen bg-[#09090f] p-4 text-[#CBD5E1] sm:p-6">
    <style>{STUDIO_STYLES}</style>
    {data.storageNotice && <p role="status" className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-200">{data.storageNotice} Local editing and downloads remain available.</p>}
    <WritingStudioWorkspace data={data} />
  </div>;
}
