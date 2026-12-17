import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Meta, Profile, Summary, User } from '@shanti/shared';
import { api } from './api';

export type Tab = 'home' | 'explore' | 'journeys' | 'you';

interface Store {
  user: User;
  meta: Meta;
  summary: Summary | null;
  saved: Set<string>;
  tab: Tab;
  setTab: (t: Tab) => void;
  /** Bumped whenever the feed should reload (filter or mood changed). */
  feedKey: number;
  /** Optimistically updates profile fields, then syncs to the server. */
  updateProfile: (p: Partial<Profile>) => void;
  setUser: (u: User) => void;
  refreshSummary: () => Promise<void>;
  toggleSave: (id: string) => Promise<boolean>;
  addJapa: () => number;
  toast: (msg: string) => void;
  sheet: ReactNode | null;
  openSheet: (n: ReactNode) => void;
  closeSheet: () => void;
  focusVerse: string | null;
  openVerse: (id: string) => void;
  clearFocus: () => void;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => { const s = useContext(Ctx); if (!s) throw new Error('useStore outside provider'); return s; };

export function StoreProvider({ initialUser, meta, children }: { initialUser: User; meta: Meta; children: ReactNode }) {
  const [user, setUser] = useState(initialUser);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [tab, setTabState] = useState<Tab>('home');
  const [feedKey, setFeedKey] = useState(0);
  const [toastMsg, setToastMsg] = useState<{ m: string; k: number } | null>(null);
  const [sheet, setSheet] = useState<ReactNode | null>(null);
  const [focusVerse, setFocusVerse] = useState<string | null>(null);

  const toast = useCallback((m: string) => setToastMsg({ m, k: Date.now() }), []);
  useEffect(() => { if (!toastMsg) return; const t = setTimeout(() => setToastMsg(null), 1800); return () => clearTimeout(t); }, [toastMsg]);

  const refreshSummary = useCallback(async () => {
    const s = await api.summary();
    setSummary(s);
    setSaved(new Set(s.saved));
  }, []);
  useEffect(() => { refreshSummary().catch(() => {}); }, [refreshSummary, user.id]);

  const updateProfile = useCallback((p: Partial<Profile>) => {
    setUser((u) => ({ ...u, profile: { ...u.profile, ...p } }));
    const reshapesFeed = p.filter !== undefined || p.mood !== undefined;
    // The feed is ordered on the server, so reload it once the new mood or filter is saved.
    api.updateProfile(p)
      .then((r) => { setUser(r.user); if (reshapesFeed) setFeedKey((k) => k + 1); })
      .catch((e) => toast(e.message));
  }, [toast]);

  const toggleSave = useCallback(async (id: string) => {
    const on = !saved.has(id);
    setSaved((s) => { const n = new Set(s); on ? n.add(id) : n.delete(id); return n; });
    try { on ? await api.save(id) : await api.unsave(id); toast(on ? 'Saved' : 'Removed from saved'); }
    catch (e) { setSaved((s) => { const n = new Set(s); on ? n.delete(id) : n.add(id); return n; }); toast((e as Error).message); }
    return on;
  }, [saved, toast]);

  // Japa taps are counted locally and sent in small batches.
  const pendingJapa = useRef(0);
  const japaTimer = useRef<ReturnType<typeof setTimeout>>();
  const flushJapa = useCallback(() => {
    const n = pendingJapa.current; if (!n) return;
    pendingJapa.current = 0;
    api.japa(n).catch(() => { pendingJapa.current += n; });
  }, []);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushJapa(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [flushJapa]);
  const addJapa = useCallback(() => {
    let total = 0;
    setUser((u) => { total = u.japaCount + 1; return { ...u, japaCount: total }; });
    pendingJapa.current += 1;
    clearTimeout(japaTimer.current);
    japaTimer.current = setTimeout(flushJapa, 1200);
    return total;
  }, [flushJapa]);

  const closeSheet = useCallback(() => setSheet(null), []);
  const setTab = useCallback((t: Tab) => { setTabState(t); if (t !== 'home') window.speechSynthesis?.cancel(); }, []);
  const openVerse = useCallback((id: string) => {
    setSheet(null);
    setFocusVerse(id);
    if (user.profile.filter !== 'foryou') updateProfile({ filter: 'foryou' });
    setTabState('home');
  }, [user.profile.filter, updateProfile]);

  const value = useMemo<Store>(() => ({
    user, meta, summary, saved, tab, setTab, feedKey, updateProfile, setUser, refreshSummary, toggleSave, addJapa, toast,
    sheet, openSheet: setSheet, closeSheet, focusVerse, openVerse, clearFocus: () => setFocusVerse(null),
  }), [user, meta, summary, saved, tab, setTab, feedKey, updateProfile, refreshSummary, toggleSave, addJapa, toast, sheet, closeSheet, focusVerse, openVerse]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div id="toast" role="status" className={toastMsg ? 'on' : ''}>{toastMsg?.m}</div>
    </Ctx.Provider>
  );
}
