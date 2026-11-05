import { useState, useEffect } from 'react';
import { api } from './api';

export interface Term { id: number; semester: string; school_year: string; label: string; is_active: boolean }
export interface TermInfo { active: Term | null; terms: Term[] }

// The active semester and school year (set by the admin in System Setup). Refreshes when the admin changes it.
export function useTerm(): TermInfo | null {
  const [t, setT] = useState<TermInfo | null>(null);
  useEffect(() => {
    const load = () => api('/term').then(setT).catch(() => {});
    load(); window.addEventListener('term-changed', load);
    return () => window.removeEventListener('term-changed', load);
  }, []);
  return t;
}
