import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiAlertTriangle, FiX, FiRefreshCw } from 'react-icons/fi';

export const PurgeConfirmModal = ({ isOpen, onCancel, onConfirm, featureName }) => {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[200] flex items-center justify-center"
      >
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onCancel}
          className="absolute inset-0 bg-black/80 backdrop-blur-md"
        />

        {/* Modal */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          className="relative z-10 w-full max-w-2xl mx-6"
        >
          <div className="bg-axiom-obsidian border-2 border-axiom-gold/20 rounded-2xl shadow-[0_0_60px_rgba(212,175,55,0.3)] overflow-hidden">
            {/* Glow Effect */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-axiom-gold/10 blur-[120px] pointer-events-none" />

            {/* Header */}
            <div className="relative border-b border-axiom-gold/10 bg-axiom-charcoal/30 px-12 py-8">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-6">
                  <div className="p-4 rounded-xl bg-axiom-gold/10 border border-axiom-gold/20">
                    <FiAlertTriangle className="w-7 h-7 text-axiom-gold" />
                  </div>
                  <div>
                    <h3 className="text-2xl font-serif text-slate-100 mb-2">Confirm System Purge</h3>
                    <p className="text-[10px] font-black uppercase tracking-[0.4em] text-axiom-gold/60">
                      Destructive Operation
                    </p>
                  </div>
                </div>
                <button
                  onClick={onCancel}
                  className="p-2 rounded-lg hover:bg-white/5 transition-colors text-slate-500 hover:text-slate-300"
                >
                  <FiX className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="relative px-12 py-10">
              <div className="mb-8">
                <p className="text-sm text-slate-300 leading-relaxed mb-6">
                  This action will <span className="text-axiom-gold font-bold">permanently clear</span> your current workflow state and return you to the starting screen for <span className="text-white font-semibold">{featureName}</span>.
                </p>
                
                <div className="p-6 rounded-xl bg-axiom-charcoal/50 border border-white/5">
                  <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold/60 mb-4">
                    The following will be removed:
                  </h4>
                  <ul className="space-y-3 text-xs text-slate-400 font-mono">
                    <li className="flex items-center gap-3">
                      <div className="w-1 h-1 rounded-full bg-axiom-gold/40" />
                      All entered content and selections
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-1 h-1 rounded-full bg-axiom-gold/40" />
                      Generated outputs and derived content
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-1 h-1 rounded-full bg-axiom-gold/40" />
                      Phase progress and workflow state
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-1 h-1 rounded-full bg-axiom-gold/40" />
                      Auto-generation tracking data
                    </li>
                  </ul>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-axiom-gold/5 border border-axiom-gold/10">
                <p className="text-[11px] text-axiom-gold/80 font-mono leading-relaxed italic">
                  <span className="font-black not-italic">NOTE:</span> This operation cannot be undone. Ensure you have saved any critical outputs before proceeding.
                </p>
              </div>
            </div>

            {/* Actions */}
            <div className="relative border-t border-axiom-gold/10 bg-axiom-charcoal/30 px-12 py-8 flex items-center justify-between gap-6">
              <button
                onClick={onCancel}
                className="px-8 py-4 rounded-lg border-2 border-white/10 bg-axiom-charcoal/50 text-slate-300 text-[10px] font-black uppercase tracking-[0.4em] hover:border-white/20 hover:bg-axiom-charcoal/80 transition-all duration-300"
              >
                Cancel
              </button>
              <button
                onClick={onConfirm}
                className="btn-forge-active flex items-center gap-4 group"
              >
                <FiRefreshCw className="group-hover:rotate-180 transition-transform duration-700" />
                Confirm Purge
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};