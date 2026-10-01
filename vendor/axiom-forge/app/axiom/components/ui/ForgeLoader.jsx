import React from 'react';
import { motion } from 'framer-motion';

const sparks = [
  { x: -166, y: -92, duration: 1.8, delay: 0.2 },
  { x: 132, y: -154, duration: 2.1, delay: 0.7 },
  { x: 186, y: 74, duration: 1.6, delay: 1.1 },
  { x: 72, y: 178, duration: 2.3, delay: 0.4 },
  { x: -118, y: 151, duration: 1.9, delay: 1.5 },
  { x: -191, y: 35, duration: 2.4, delay: 0.9 },
  { x: 41, y: -188, duration: 1.7, delay: 1.8 },
  { x: 157, y: 137, duration: 2.2, delay: 0.1 }
];

const MechanicalGear = ({ 
  size = 100, 
  teeth = 12, 
  speed = 10, 
  reverse = false, 
  depth = "mid",
  className = "" 
}) => {
  const rotationDuration = speed;
  const opacity = depth === "fore" ? 1 : depth === "mid" ? 0.6 : 0.2;
  const blur = depth === "back" ? "blur(4px)" : "none";
  
  return (
    <motion.div
      className={`relative ${className}`}
      style={{ width: size, height: size, filter: blur }}
      animate={{ rotate: reverse ? -360 : 360 }}
      transition={{ duration: rotationDuration, repeat: Infinity, ease: "linear" }}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-2xl">
        <defs>
          <linearGradient id="gold-metallic" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#6B4F1D" />
            <stop offset="45%" stopColor="#D4AF37" />
            <stop offset="50%" stopColor="#E6C36A" />
            <stop offset="55%" stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#6B4F1D" />
          </linearGradient>
          
          <filter id="gear-depth" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="1.5" result="blur" />
            <feOffset in="blur" dx="1" dy="1" result="offsetBlur" />
            <feSpecularLighting in="blur" surfaceScale="5" specularConstant="1" specularExponent="20" lightingColor="#E6C36A" result="specOut">
              <fePointLight x="-50" y="-50" z="100" />
            </feSpecularLighting>
            <feComposite in="specOut" in2="SourceAlpha" operator="in" result="specOut" />
            <feComposite in="SourceGraphic" in2="specOut" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" />
          </filter>
        </defs>

        {/* Main Body */}
        <path
          d="M50 5 a45 45 0 0 1 0 90 a45 45 0 0 1 0 -90"
          fill="url(#gold-metallic)"
          style={{ filter: 'url(#gear-depth)', opacity }}
        />
        
        {/* Teeth Assembly */}
        {[...Array(teeth)].map((_, i) => (
          <path
            key={i}
            d="M44 0 L56 0 L58 12 L42 12 Z"
            fill="url(#gold-metallic)"
            transform={`rotate(${(360 / teeth) * i} 50 50)`}
            style={{ filter: 'url(#gear-depth)', opacity }}
          />
        ))}

        {/* Inner Cutout / Rim */}
        <circle cx="50" cy="50" r="32" fill="#020203" />
        <circle cx="50" cy="50" r="28" fill="none" stroke="url(#gold-metallic)" strokeWidth="0.5" opacity="0.3" />
        
        {/* Spokes */}
        {[...Array(4)].map((_, i) => (
          <rect
            key={i}
            x="48" y="15" width="4" height="70"
            fill="url(#gold-metallic)"
            transform={`rotate(${i * 45} 50 50)`}
            opacity={opacity * 0.8}
          />
        ))}

        {/* Central Hub */}
        <circle cx="50" cy="50" r="10" fill="url(#gold-metallic)" style={{ filter: 'url(#gear-depth)' }} />
        <circle cx="50" cy="50" r="4" fill="#020203" />
      </svg>
    </motion.div>
  );
};

export const ForgeLoader = ({ status = "Forging Intelligence", intensity = "standard" }) => {
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-axiom-obsidian z-[100] overflow-hidden">
      {/* Cinematic Overlays */}
      <div className="absolute inset-0 bg-forge-grid opacity-10 pointer-events-none"></div>
      <div className="absolute inset-0 cinematic-vignette pointer-events-none"></div>
      
      {/* Background Ambience / Parallax Layer */}
      <div className="absolute inset-0 overflow-hidden opacity-20 pointer-events-none">
        <MechanicalGear size={600} speed={40} reverse depth="back" className="absolute -top-48 -left-48" />
        <MechanicalGear size={400} speed={30} depth="back" className="absolute -bottom-24 -right-24" />
      </div>

      {/* Heat Distortion Filter (SVG) */}
      <svg className="hidden">
        <filter id="distortion-filter">
          <feTurbulence type="fractalNoise" baseFrequency="0.01" numOctaves="3" result="noise">
            <animate attributeName="baseFrequency" values="0.01;0.015;0.01" dur="5s" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="5" />
        </filter>
      </svg>

      {/* Main Assembly */}
      <motion.div 
        className="relative z-10 flex items-center justify-center"
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      >
        {/* Core Power Cell Effect */}
        <div className="absolute w-32 h-32 bg-axiom-gold/20 blur-[60px] animate-pulse"></div>
        
        {/* Primary Gear Assembly */}
        <MechanicalGear size={220} teeth={14} speed={12} depth="fore" />
        
        {/* Interlocking Satellites */}
        <div className="absolute -top-16 -right-16">
          <MechanicalGear size={100} teeth={8} speed={6} reverse depth="fore" />
        </div>
        <div className="absolute -bottom-12 -left-12">
          <MechanicalGear size={80} teeth={8} speed={5} reverse depth="fore" />
        </div>

        {/* Energy Sparks */}
        {sparks.map((spark, i) => (
          <motion.div
            key={i}
            className="absolute w-1 h-1 bg-axiom-gold rounded-full blur-[1px]"
            initial={{ opacity: 0, scale: 0 }}
            animate={{
              opacity: [0, 1, 0],
              scale: [0, 1.5, 0],
              x: spark.x,
              y: spark.y
            }}
            transition={{
              duration: spark.duration,
              repeat: Infinity,
              delay: spark.delay,
              ease: "easeOut"
            }}
          />
        ))}
      </motion.div>

      {/* Progress & Status */}
      <div className="mt-32 text-center relative z-20">
        <motion.div
          initial={{ opacity: 0, letterSpacing: "1em" }}
          animate={{ opacity: 1, letterSpacing: "0.5em" }}
          className="flex flex-col items-center"
        >
          <span className="text-[10px] font-black text-axiom-gold uppercase mb-6 drop-shadow-[0_0_10px_rgba(212,175,55,0.5)]">
            {status}
          </span>
          
          <div className="w-64 h-[2px] bg-white/5 relative rounded-full overflow-hidden">
            <motion.div 
              className="absolute inset-y-0 left-0 bg-gold-metallic w-full"
              initial={{ x: "-100%" }}
              animate={{ x: "0%" }}
              transition={{ duration: 3, ease: "easeInOut" }}
            />
            <div className="absolute inset-0 bg-gold-shimmer animate-shimmer opacity-30"></div>
          </div>

          <div className="flex gap-4 mt-8 opacity-20">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="w-1 h-1 bg-axiom-gold animate-pulse" style={{ animationDelay: `${i * 0.4}s` }}></div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Heat Distortion Layer */}
      <div className="heat-distortion"></div>
    </div>
  );
};