'use client';

import React from 'react';

const GlassPanel = ({ children, className = '', ...props }) => {
  return (
    <div
      className={`glass-panel rounded-xl ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export default GlassPanel;
