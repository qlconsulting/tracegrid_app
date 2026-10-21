import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiZap, FiCheck, FiAlertCircle } from 'react-icons/fi';

export const AutoGenerateButton = ({ onClick, label = "Auto-Generate This Section", disabled = false }) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [showWarning, setShowWarning] = useState(false);

  const handleClick = async () => {
    setIsGenerating(true);
    
    // Simulate generation with processing time
    setTimeout(() => {
      setIsGenerating(false);
      setIsComplete(true);
      onClick?.();
      
      setTimeout(() => {
        setIsComplete(false);
      }, 2000);
    }, 1500);
  };

  if (disabled) {
    return null; // Don't render if disabled (e.g., on foundational page)
  }

  return (
    <div className="relative">
      <motion.button
        onClick={handleClick}
        disabled={isGenerating || isComplete}
        onMouseEnter={() => setShowWarning(true)}
        onMouseLeave={() => setShowWarning(false)}
        className={`flex items-center gap-3 px-6 py-3 rounded-lg text-[9px] font-black uppercase tracking-[0.3em] transition-all duration-500 ${
          isComplete 
            ? 'bg-green-500/10 border border-green-500/30 text-green-400' 
            : isGenerating
            ? 'bg-axiom-gold/10 border border-axiom-gold/30 text-axiom-gold animate-pulse'
            : 'bg-axiom-gold/5 border border-axiom-gold/20 text-axiom-gold hover:bg-axiom-gold/10 hover:border-axiom-gold/40'
        }`}
        whileHover={!isGenerating && !isComplete ? { scale: 1.02 } : {}}
        whileTap={!isGenerating && !isComplete ? { scale: 0.98 } : {}}
      >
        {isComplete ? (
          <>
            <FiCheck className="w-4 h-4" />
            Generated
          </>
        ) : (
          <>
            <FiZap className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
            {isGenerating ? 'Generating...' : label}
          </>
        )}
      </motion.button>

      <AnimatePresence>
        {showWarning && !isGenerating && !isComplete && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute bottom-full left-0 mb-2 w-80 p-3 rounded-lg bg-axiom-charcoal border border-axiom-gold/20 shadow-xl z-50"
          >
            <div className="flex gap-2 items-start">
              <FiAlertCircle className="text-axiom-gold w-4 h-4 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-[10px] text-slate-300 leading-relaxed">
                  Auto-generation accelerates completion but may reduce precision. Manual inputs generally produce more accurate and mission-aligned results.
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};