import React from 'react';
import { FiShield, FiAlertCircle } from 'react-icons/fi';

/**
 * SafetyWarning Component
 * LOCKED SYSTEM BEHAVIOR: Information Safety & Classification Boundary Enforcement
 * 
 * Displays formal warning about PII and classification restrictions
 * Applied across all major input areas in the application
 */
export const SafetyWarning = ({ variant = 'default' }) => {
  if (variant === 'compact') {
    return (
      <div className="p-4 rounded-lg bg-amber-500/5 border border-amber-500/20 flex gap-3 items-start">
        <FiShield className="text-amber-400 w-4 h-4 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-[10px] text-amber-300 leading-relaxed font-mono">
            Do not enter personally identifiable information, sensitive personal data, or information above the authorized classification level of this system.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-5 rounded-xl bg-amber-500/5 border border-amber-500/20 flex gap-4 items-start">
      <FiShield className="text-amber-400 w-5 h-5 flex-shrink-0 mt-0.5" />
      <div>
        <p className="text-xs font-bold text-amber-400 mb-2">INFORMATION SAFETY REQUIREMENT</p>
        <p className="text-[11px] text-amber-300 leading-relaxed">
          Only enter information authorized for this environment. Do not include personally identifiable information (PII), 
          sensitive personal data, or content above the permitted classification level of this system. 
          You are responsible for ensuring all submitted content is authorized for entry.
        </p>
      </div>
    </div>
  );
};

export const InlineSecurityNotice = () => {
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded bg-amber-500/5 border border-amber-500/10">
      <FiAlertCircle className="text-amber-400 w-3.5 h-3.5 flex-shrink-0" />
      <p className="text-[9px] text-amber-400 font-mono uppercase tracking-wider">
        No PII • No Classified Data Above System Authorization
      </p>
    </div>
  );
};