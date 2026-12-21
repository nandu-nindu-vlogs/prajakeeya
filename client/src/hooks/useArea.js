import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getConstituencies } from '../api';

/**
 * The constituency filter shared by every page.
 * Value: 'all' | 'ac:<id>' (MLA area) | 'pc:<id>' (MP area).
 * Signed-in users start on their own MLA constituency; the choice is remembered.
 */
const KEY = 'prajakeeya_area';
const listeners = new Set();
let constituencies = null;

export function loadConstituencies() {
  if (!constituencies) constituencies = getConstituencies().then(r => r.data).catch(() => { constituencies = null; return { assembly: [], parliamentary: [] }; });
  return constituencies;
}

export function areaParams(value) {
  if (!value || value === 'all') return {};
  const [type, id] = value.split(':');
  return type === 'ac' ? { ac: id } : type === 'pc' ? { pc: id } : {};
}

export default function useArea() {
  const { user } = useAuth();
  const fallback = user?.mla_ac_id ? `ac:${user.mla_ac_id}` : 'all';
  const [area, setAreaState] = useState(() => localStorage.getItem(KEY) || fallback);

  useEffect(() => {
    const fn = v => setAreaState(v);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);

  const setArea = (v) => {
    localStorage.setItem(KEY, v);
    listeners.forEach(fn => fn(v));
  };
  return { area, setArea, params: areaParams(area) };
}
