import { useEffect, useState } from 'react';
import type { Verse } from '@shanti/shared';
import { api } from '../api';
import { useStore } from '../store';
import { Icon } from '../icons';
import { PlusSheet } from './Sheets';

const COLL_SA: Record<string, string> = { gita: 'गीता', upa: 'उपनिषद्', mantra: 'मन्त्र', stotra: 'स्तोत्र', name: 'नाम', subh: 'सुभाषित' };
const COLL_TITLE: Record<string, string> = { gita: 'Bhagavad Gītā', upa: 'Upaniṣads', mantra: 'Mantras', stotra: 'Stotras', name: 'Divine names', subh: 'Subhāṣita' };
const COLL_UNIT: Record<string, string> = { gita: 'verses · 700 in Plus', upa: 'passages', mantra: 'mantras', stotra: 'ślokas', name: 'names · Sahasranāma', subh: 'wise sayings' };

export function Explore() {
  const { meta, updateProfile, setTab, openVerse, openSheet } = useStore();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Verse[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    api.search('').then((r) => setCounts(r.verses.reduce<Record<string, number>>((a, v) => ({ ...a, [v.category]: (a[v.category] ?? 0) + 1 }), {}))).catch(() => {});
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (!term) { setResults(null); return; }
    const t = setTimeout(() => api.search(term).then((r) => setResults(r.verses)).catch(() => setResults([])), 200);
    return () => clearTimeout(t);
  }, [q]);

  const goMood = (id: string) => { updateProfile({ mood: id, filter: 'foryou' }); setTab('home'); };
  const goColl = (id: string) => { updateProfile({ filter: id }); setTab('home'); };

  return (
    <section id="explore" className="view on">
      <div className="page">
        <h1>Explore</h1>
        <label className="search"><Icon.search /><input type="search" placeholder="Search a verse, word or source…" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="results">
          {results && (results.length ? results.map((v) => (
            <button key={v.id} className="res" onClick={() => openVerse(v.id)}><span className="sa" lang="sa">{v.sanskrit.split('\n')[0]}</span><span>{v.source}</span></button>
          )) : <p className="empty">No verse matches that yet.</p>)}
        </div>
        <div className="h3">How are you feeling?</div>
        <div className="moods">
          {meta.moods.map((m) => <button key={m.id} className="mood" style={{ background: m.color }} onClick={() => goMood(m.id)}><span className="sa" lang="sa">{m.sanskrit}</span>{m.label}</button>)}
        </div>
        <div className="h3">Collections</div>
        <div className="cols">
          {meta.categories.map((c) => (
            <button key={c.id} className="coll" onClick={() => goColl(c.id)}>
              <span className="sa" lang="sa">{COLL_SA[c.id] ?? c.mark}</span><b>{COLL_TITLE[c.id] ?? c.label}</b><span>{counts[c.id] ?? 0} {COLL_UNIT[c.id] ?? 'verses'}</span>
            </button>
          ))}
        </div>
        <button className="plusband" onClick={() => openSheet(<PlusSheet />)}><b>Go deeper with Shānti Plus</b><span>Word-by-word Sanskrit for all 700 Gītā verses, commentary and offline chanting.</span><em>See Plus</em></button>
        <p className="note">English renderings are plain translations written for this app; Sanskrit texts are traditional.</p>
      </div>
    </section>
  );
}
