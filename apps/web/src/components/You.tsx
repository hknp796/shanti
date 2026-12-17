import { useEffect, useState } from 'react';
import type { Reflection, SandhyaSlot, Verse } from '@shanti/shared';
import { api } from '../api';
import { useStore } from '../store';
import { shortDateTime } from '../lib/time';
import { AuthSheet, DeitySheet, NameSheet, PlusSheet } from './Sheets';

const SDH: [SandhyaSlot, string, string][] = [['pratah', 'Prātaḥ', '☀'], ['madhya', 'Madhyāhna', '◐'], ['sayam', 'Sāyam', '☾']];

export function You({ onSignedOut }: { onSignedOut: () => void }) {
  const { user, meta, summary, saved, updateProfile, openSheet, openVerse, refreshSummary, toast } = useStore();
  const p = user.profile;
  const d = meta.deities.find((x) => x.id === p.deity) ?? meta.deities[0];
  const [refl, setRefl] = useState<Reflection[]>([]);
  const [savedVerses, setSavedVerses] = useState<Verse[]>([]);
  const [verseMap, setVerseMap] = useState<Record<string, Verse>>({});

  const loadRefl = () => api.reflections().then((r) => setRefl(r.reflections)).catch(() => {});
  useEffect(() => { loadRefl(); window.addEventListener('shanti:reflections', loadRefl); return () => window.removeEventListener('shanti:reflections', loadRefl); }, [user.id]);
  useEffect(() => { api.saved().then((r) => setSavedVerses(r.verses)).catch(() => {}); }, [saved]);
  useEffect(() => { api.search('').then((r) => setVerseMap(Object.fromEntries(r.verses.map((v) => [v.id, v])))).catch(() => {}); }, []);

  const toggleSdh = async (slot: SandhyaSlot) => {
    await api.sandhya(slot, !summary?.sandhyaToday[slot]).catch((e) => toast(e.message));
    refreshSummary();
  };
  const delRefl = async (id: string) => { await api.deleteReflection(id); loadRefl(); refreshSummary(); };
  const signOut = async () => { await api.logout(); onSignedOut(); };
  const deleteAll = async () => {
    if (!window.confirm(user.isGuest ? 'Clear all your practice on this device and start again?' : 'Delete your account and everything in it? This cannot be undone.')) return;
    await api.deleteAccount(); onSignedOut();
  };

  return (
    <section id="you" className="view on">
      <div className="page">
        <div className="prof">
          <button className="av" aria-label="Edit name" onClick={() => openSheet(<NameSheet />)}>{p.name ? p.name[0].toUpperCase() : 'ॐ'}</button>
          <h2>{p.name || 'Your Shānti'}</h2>
          <p>{user.plan === 'plus' ? 'Plus' : 'Free plan'} · {summary?.reflections ?? 0} reflection{summary?.reflections === 1 ? '' : 's'} · {d.label}</p>
          <p style={{ fontSize: 14 }}>{user.isGuest ? <button className="linkish" onClick={() => openSheet(<AuthSheet />)}>Create an account to sync across devices</button> : user.email}</p>
        </div>
        <div className="stats">
          <div className="stat"><b>{summary?.streak ?? 0}</b><span>day streak</span></div>
          <div className="stat"><b>{summary?.versesRead ?? 0}</b><span>verses read</span></div>
          <div className="stat"><b>{Math.floor(user.japaCount / 108)}<small style={{ fontSize: 16 }}>·{user.japaCount % 108}</small></b><span>mālā · japa</span></div>
        </div>

        <div className="h3">Today’s sandhyā</div>
        <div className="box sdh">
          {SDH.map(([id, label, ic]) => <button key={id} className={summary?.sandhyaToday[id] ? 'on' : ''} onClick={() => toggleSdh(id)}><i>{ic}</i>{label}</button>)}
        </div>

        <div className="h3">This week · goal {p.goal} a day · {summary?.todayRead ?? 0} today</div>
        <div className="box week">
          {(summary?.week ?? []).map((w) => <div key={w.date} className={w.active ? 'on' : ''}>{w.weekday}<i>{w.active ? '✓' : ''}</i></div>)}
        </div>

        <div className="h3">Reflections</div>
        <div className="list">
          {refl.length ? refl.map((r) => {
            const v = r.verseId ? verseMap[r.verseId] : undefined;
            return (
              <div key={r.id} className="box">
                <span style={{ fontSize: 13, color: 'var(--soft)' }}>{shortDateTime(r.createdAt)}{v ? ` · ${v.source}` : ''}</span>
                <div style={{ whiteSpace: 'pre-wrap' }}>{r.text}</div>
                <button className="linkish" style={{ fontSize: 13 }} onClick={() => delRefl(r.id)}>Delete</button>
              </div>
            );
          }) : <p className="empty">Tap Reflect on any verse to start a private notebook.</p>}
        </div>

        <div className="h3">Saved</div>
        <div className="list">
          {savedVerses.length ? savedVerses.map((v) => (
            <button key={v.id} className="res" onClick={() => openVerse(v.id)}><span className="sa" lang="sa">{v.sanskrit.split('\n')[0]}</span><span>{v.source}</span></button>
          )) : <p className="empty">Double-tap any verse, or tap Save, to keep it here.</p>}
        </div>

        <div className="h3">Feed</div>
        <div className="box">
          <div className="set">
            <div>Show transliteration<small>Roman letters under the Sanskrit</small></div>
            <button className={`tog${p.showTranslit ? ' on' : ''}`} aria-label="Show transliteration" aria-pressed={p.showTranslit} onClick={() => updateProfile({ showTranslit: !p.showTranslit })} />
          </div>
          <div className="set" style={{ display: 'block' }}>
            <div>Sanskrit text size</div>
            <p className="sa" lang="sa" style={{ fontSize: p.sanskritSize, margin: '6px 0', textAlign: 'center' }}>ॐ नमः शिवाय</p>
            <input type="range" min={22} max={42} value={p.sanskritSize} aria-label="Sanskrit text size" onChange={(e) => updateProfile({ sanskritSize: +e.target.value })} />
          </div>
          <div className="set">
            <div>Mindful daily limit<small>A gentle stop after this many verses</small></div>
            <div className="seg">{[0, 10, 20].map((n) => <button key={n} className={p.dailyLimit === n ? 'on' : ''} onClick={() => updateProfile({ dailyLimit: n })}>{n || 'Off'}</button>)}</div>
          </div>
          <div className="set">
            <div>Sandhyā check-in<small>A card at sunrise and sunset</small></div>
            <button className={`tog${p.sandhyaAsk ? ' on' : ''}`} aria-label="Sandhyā check-in" aria-pressed={p.sandhyaAsk} onClick={() => updateProfile({ sandhyaAsk: !p.sandhyaAsk })} />
          </div>
          <div className="set">
            <div>Japa mantra<small>{d.mantraTranslit}</small></div>
            <button className="go" onClick={() => openSheet(<DeitySheet />)}>Change</button>
          </div>
        </div>

        <button className="plusband" onClick={() => openSheet(<PlusSheet />)}>
          <b>Shānti Plus{user.plan === 'plus' ? ' · active' : ''}</b>
          <span>Word-by-word for all 700 Gītā verses, Śaṅkara and modern commentary, offline chanting, family plan. Scrolling stays free.</span>
          <em>{user.plan === 'plus' ? 'Manage' : `Try ${meta.plus.trialDays} days free`}</em>
        </button>

        <div className="h3">Account</div>
        <div className="box">
          {user.isGuest
            ? <div className="set"><div>Guest profile<small>Saved to this browser only</small></div><button className="go" onClick={() => openSheet(<AuthSheet />)}>Sign up / in</button></div>
            : <div className="set"><div>Signed in<small>{user.email}</small></div><button className="go" onClick={signOut}>Sign out</button></div>}
        </div>
        <button className="reset" onClick={deleteAll}>{user.isGuest ? 'Reset and replay onboarding' : 'Delete my account'}</button>
      </div>
    </section>
  );
}
