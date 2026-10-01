'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Grid2X2, Newspaper, ImageIcon, AudioLines, Clapperboard } from 'lucide-react';
const pages = [{ href: '/grid', name: 'News Feed', Icon: Newspaper }, { href: '/grid/imagery', name: 'Imagery', Icon: ImageIcon }, { href: '/grid/audio', name: 'Audio Studio', Icon: AudioLines }, { href: '/grid/video', name: 'Video Studio', Icon: Clapperboard }];
export function GridShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <div className="space-y-6 text-[#e7e7ef]">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#252530] pb-6">
      <div className="flex items-center gap-4"><div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-violet-300"><Grid2X2 className="size-6" /></div><div><p className="mb-1 font-mono text-[9px] uppercase tracking-[0.2em] text-[#777789]">TraceGrid / Media intelligence</p><h1 className="text-3xl font-semibold tracking-tight">The Grid</h1></div></div>
      <p className="max-w-sm text-sm leading-6 text-[#8d8d9b]">Follow the story. Examine the source.<br className="hidden sm:block" /> Bring news, imagery, audio and video into focus.</p>
    </header>
    <nav aria-label="The Grid pages" className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#252530] bg-[#0a0a0f] p-1.5 sm:grid-cols-4">{pages.map(({ href, name, Icon }) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-3 text-xs font-medium transition-colors sm:text-sm ${pathname === href ? 'border-violet-500/30 bg-violet-500/12 text-violet-200' : 'border-transparent text-[#8d8d9b] hover:bg-white/5 hover:text-white'}`}><Icon className="size-4 shrink-0" />{name}</Link>)}</nav>
    {children}
  </div>;
}
