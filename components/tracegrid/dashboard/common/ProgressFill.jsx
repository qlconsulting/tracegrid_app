import { useId } from 'react';

export default function ProgressFill({ value }) {
  const id = useId();
  return (
    <svg className="block h-full w-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={id}>
          <stop offset="0%" stopColor="#6537c4" />
          <stop offset="100%" stopColor="#a875ff" />
        </linearGradient>
      </defs>
      <rect width={`${Math.max(0, Math.min(100, Number(value) || 0))}%`} height="100%" rx="3" fill={`url(#${id})`} />
    </svg>
  );
}
