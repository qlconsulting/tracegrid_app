'use client';
import { useEffect, useState, type ComponentType } from 'react';

// Load the studio after the page is in the browser. Importing it during the
// server build prerender crashes React, and the studio itself is unchanged.
export function AxiomForgeFrame() {
  const [Studio, setStudio] = useState<ComponentType | null>(null);
  useEffect(() => { void import('./studio').then(module => setStudio(() => module.default)); }, []);
  return Studio ? <Studio /> : null;
}
