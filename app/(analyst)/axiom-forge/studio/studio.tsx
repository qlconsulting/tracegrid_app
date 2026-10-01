'use client';

// The complete upstream application is rendered unchanged. Its styles live in
// this same-origin frame so neither app's stylesheet changes the other's pages.
import AxiomForgeApp from '@/vendor/axiom-forge/app/axiom/App';

export default function AxiomForgeStudio() {
  return <AxiomForgeApp />;
}
