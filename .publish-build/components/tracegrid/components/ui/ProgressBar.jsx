'use client';

import React from 'react';

const ProgressBar = ({ progress, color = 'bg-cyan-500', height = 'h-1.5', className = '' }) => {
  return (
    <div className={`w-full bg-slate-800 rounded-full overflow-hidden ${height} ${className}`}>
      <div
        className={`${height} ${color} transition-all duration-500 ease-out`}
        style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
      />
    </div>
  );
};

export default ProgressBar;
