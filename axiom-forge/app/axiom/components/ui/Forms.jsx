import React from 'react';

// Added trigger for HMR refresh to ensure CSS loads properly.
export const Input = ({ label, value, onChange, placeholder, required, blueprint, ...props }) => (
  <div className="space-y-3">
    <label className="label-axiom flex items-center gap-3">
      {label}
      {required && (
        <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest bg-axiom-gold/10 text-axiom-gold border border-axiom-gold/20">
          Required
        </span>
      )}
    </label>
    <input
      type="text"
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className={`input-axiom ${blueprint ? 'input-blueprint' : ''}`}
      {...props}
    />
  </div>
);

export const TextArea = ({ label, value, onChange, placeholder, required, blueprint, ...props }) => (
  <div className="space-y-3">
    <label className="label-axiom flex items-center gap-3">
      {label}
      {required && (
        <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest bg-axiom-gold/10 text-axiom-gold border border-axiom-gold/20">
          Required
        </span>
      )}
    </label>
    <textarea
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      rows={4}
      className={`input-axiom ${blueprint ? 'input-blueprint' : ''}`}
      {...props}
    />
  </div>
);

export const Select = ({ label, options, value, onChange, required, ...props }) => (
  <div className="space-y-3">
    <label className="label-axiom flex items-center gap-3">
      {label}
      {required && (
        <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest bg-axiom-gold/10 text-axiom-gold border border-axiom-gold/20">
          Required
        </span>
      )}
    </label>
    <select value={value} onChange={onChange} className="input-axiom" {...props}>
      {Array.isArray(options) && typeof options[0] === 'string' ? (
        options.map(opt => (
          <option key={opt} value={opt}>{opt}</option>
        ))
      ) : (
        options.map(opt => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))
      )}
    </select>
  </div>
);

export const Toggle = ({ label, checked, onChange }) => (
  <div className="flex items-center justify-between p-6 rounded-xl bg-axiom-charcoal/30 border border-white/5">
    <span className="label-axiom">{label}</span>
    <button
      onClick={() => onChange(!checked)}
      className={`relative w-16 h-8 rounded-full transition-all duration-500 ${
        checked ? 'bg-axiom-gold shadow-[0_0_20px_rgba(212,175,55,0.3)]' : 'bg-slate-800'
      }`}
    >
      <div className={`absolute top-1 w-6 h-6 rounded-full bg-white transition-all duration-500 ${
        checked ? 'left-9' : 'left-1'
      }`}></div>
    </button>
  </div>
);

export const ChipSelect = ({ options, selected = [], onChange, multi }) => (
  <div className="flex flex-wrap gap-3 mt-3">
    {options.map(option => {
      const isSelected = multi ? selected.includes(option) : selected === option;
      return (
        <button
          key={option}
          onClick={() => {
            if (multi) {
              onChange(
                isSelected
                  ? selected.filter(s => s !== option)
                  : [...selected, option]
              );
            } else {
              onChange(option);
            }
          }}
          className={`px-5 py-2.5 rounded-lg text-[10px] font-mono uppercase tracking-widest transition-all duration-500 ${
            isSelected
              ? 'bg-axiom-gold text-axiom-obsidian shadow-[0_0_15px_rgba(212,175,55,0.2)]'
              : 'bg-axiom-obsidian/50 text-slate-500 border border-white/5 hover:border-axiom-gold/30'
          }`}
        >
          {option}
        </button>
      );
    })}
  </div>
);

export const FieldWrapper = ({ label, required, children }) => (
  <div className="space-y-3">
    <label className="label-axiom flex items-center gap-3">
      {label}
      {required && (
        <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest bg-axiom-gold/10 text-axiom-gold border border-axiom-gold/20">
          Required
        </span>
      )}
    </label>
    {children}
  </div>
);