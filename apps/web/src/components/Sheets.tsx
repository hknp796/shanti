import { useEffect, useState } from 'react';
import type { JourneyWithProgress, Verse } from '@shanti/shared';
import { api, ApiError } from '../api';
import { useStore } from '../store';
import { isEvening, sandhyaSlotNow } from '../lib/time';

const br = (s: string) => s.split('\n').flatMap((l, i) => (i ? [<br key={i} />, l] : [l]));

export function SheetHost() {
  const { sheet, closeSheet } = useStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSheet(); };
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey);
  }, [closeSheet]);
  return (
    <>
      <div id="scrim" style={{ display: sheet ? 'block' : 'none' }} onClick={closeSheet} />
      <div id="sheet" role="dialog" aria-modal="true" className={sheet ? 'on' : ''}>
        <div className="grab" />
        {sheet}
      </div>
    </>
  );
}

export function MeaningSheet({ verse: v }: { verse: Verse }) {
  return (
    <>
      <h3>{v.source}</h3>
      <p className="sub">{v.note}</p>
      <div className="quote"><div className="sa" lang="sa">{br(v.sanskrit)}</div></div>
      {v.words && <>
        <div className="h3" style={{ marginTop: 6 }}>Word by word</div>
        <dl className="wbw">{v.words.map(([w, m], i) => <div key={i} style={{ display: 'contents' }}><dt>{w}</dt><dd>{m}</dd></div>)}</dl>
      </>}
      <div className="h3">In plain English</div>
      <p>{v.english}</p>
      {v.category === 'gita' && <p className="sub">Full commentary on every verse comes with Shānti Plus.</p>}
    </>
  );
}

const DRAFT_KEY = 'shanti.draft';

export function ReflectSheet({ verse }: { verse: Verse | null }) {
  const { closeSheet, toast, refreshSummary } = useStore();
  const [text, setText] = useState(() => localStorage.getItem(DRAFT_KEY) ?? '');
  const [busy, setBusy] = useState(false);
  const onChange = (t: string) => { setText(t); localStorage.setItem(DRAFT_KEY, t); };
  const save = async () => {
    if (!text.trim()) return toast('Write something first');
    setBusy(true);
    try {
      await api.addReflection(text.trim(), verse?.id ?? null);
      localStorage.removeItem(DRAFT_KEY);
      closeSheet(); toast('Reflection saved'); refreshSummary();
      window.dispatchEvent(new Event('shanti:reflections'));
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <h3>Reflect</h3>
      <p className="sub">{verse ? 'What does this verse ask of you today?' : 'A private note, only for you.'}</p>
      {verse && <div className="quote"><div className="sa" lang="sa">{verse.sanskrit.split('\n')[0]}</div><span style={{ fontSize: 14, color: 'var(--soft)' }}>{verse.english}</span></div>}
      <textarea id="reflectText" placeholder="Write a line or two…" value={text} onChange={(e) => onChange(e.target.value)} maxLength={5000} />
      <button className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save reflection'}</button>
    </>
  );
}

export function ShareSheet({ text }: { text: string }) {
  return (<><h3>Share this verse</h3><p className="sub">Copy the text below.</p><textarea readOnly value={text} /></>);
}

export function SandhyaSheet() {
  const { closeSheet, toast, refreshSummary } = useStore();
  const eve = isEvening();
  const mark = async () => { await api.sandhya(sandhyaSlotNow(), true).catch(() => {}); closeSheet(); toast('Śubham — marked'); refreshSummary(); };
  return (
    <>
      <h3>{eve ? 'Sāyam sandhyā' : 'Prātaḥ sandhyā'}</h3>
      <p className="sub">{eve ? 'The time to light the evening lamp, around sunset.' : 'The time for morning prayer, around sunrise.'}</p>
      <button className="btn" onClick={mark}>{eve ? 'I’ve lit the lamp' : 'I’ve said my prayer'}</button>
    </>
  );
}

export function PlusSheet() {
  const { meta, user, setUser, openSheet, closeSheet, toast } = useStore();
  const isPlus = user.plan === 'plus';
  const start = async () => {
    if (user.isGuest) return openSheet(<AuthSheet reason="Create a free account to start your Plus trial. Your practice so far comes with you." then={<PlusSheet />} />);
    try { const r = await api.startTrial(); setUser(r.user); closeSheet(); toast(`Plus is on for ${meta.plus.trialDays} days`); window.dispatchEvent(new Event('shanti:plan')); }
    catch (e) { toast((e as Error).message); }
  };
  const cancel = async () => { const r = await api.cancelPlus(); setUser(r.user); closeSheet(); toast('Plus cancelled'); window.dispatchEvent(new Event('shanti:plan')); };
  return (
    <>
      <h3>Shānti Plus</h3>
      <p className="sub">Scrolling stays free. Plus is for going deeper.</p>
      <div className="list">{meta.plus.features.map((x) => <div key={x} className="box">{x}</div>)}</div>
      {isPlus ? <>
        <p className="sub" style={{ marginTop: 12 }}>Plus is active{user.plusUntil ? ` until ${new Date(user.plusUntil).toLocaleDateString()}` : ''}.</p>
        <button className="btn ghost" onClick={cancel}>Cancel Plus</button>
      </> : <>
        <button className="btn" onClick={start}>Try {meta.plus.trialDays} days free · then ₹{meta.plus.priceInr} a year</button>
        <p className="sub" style={{ marginTop: 10 }}>No payment is taken yet: the trial unlocks Plus on your account.</p>
      </>}
    </>
  );
}

export function AuthSheet({ reason, then }: { reason?: string; then?: React.ReactNode }) {
  const { setUser, openSheet, closeSheet, toast, user } = useStore();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = mode === 'register' ? await api.register(email, password, user.profile.name || undefined) : await api.login(email, password);
      setUser(r.user);
      toast(mode === 'register' ? 'Account created' : 'Welcome back');
      if (then) openSheet(then); else closeSheet();
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 400 ? 'Check your email, and use a password of at least 8 characters.' : (e as Error).message);
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit}>
      <h3>{mode === 'register' ? 'Create your account' : 'Sign in'}</h3>
      <p className="sub">{reason ?? (mode === 'register' ? 'Keep your verses, reflections and streak safe across devices.' : 'Signing in switches this device to your account.')}</p>
      <div className="list">
        <input className="field" type="email" required autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="field" type="password" required minLength={8} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {err && <p className="err">{err}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}</button>
      <button className="btn ghost" type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setErr(''); }}>
        {mode === 'register' ? 'I already have an account' : 'Create a new account instead'}
      </button>
    </form>
  );
}

export function DeitySheet() {
  const { meta, updateProfile, closeSheet, toast } = useStore();
  return (
    <>
      <h3>Japa mantra</h3>
      <p className="sub">Choose your iṣṭa devatā.</p>
      <div className="list">{meta.deities.map((x) => (
        <button key={x.id} className="res" onClick={() => { updateProfile({ deity: x.id }); closeSheet(); toast('Mantra updated'); }}>
          <span className="sa" lang="sa">{x.mantra}</span><span>{x.label} · {x.mantraTranslit}</span>
        </button>
      ))}</div>
    </>
  );
}

export function NameSheet() {
  const { user, updateProfile, closeSheet } = useStore();
  const [name, setName] = useState(user.profile.name);
  return (
    <>
      <h3>Your name</h3>
      <p className="sub">Shown on your profile.</p>
      <input className="obname" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} style={{ borderColor: 'var(--line)' }} />
      <button className="btn" onClick={() => { updateProfile({ name: name.trim() }); closeSheet(); }}>Save</button>
    </>
  );
}

export function JourneySheet({ journey, onChange }: { journey: JourneyWithProgress; onChange: () => void }) {
  const { openSheet, toast, refreshSummary } = useStore();
  const [done, setDone] = useState(journey.daysDone);
  const j = journey;
  if (j.locked) {
    return (
      <>
        <h3>{j.title}<span className="tag">Plus</span></h3>
        <p className="sub">{j.description}</p>
        <p>This journey is part of Shānti Plus.</p>
        <button className="btn" onClick={() => openSheet(<PlusSheet />)}>See Plus</button>
      </>
    );
  }
  const advance = async () => {
    try { const r = await api.advanceJourney(j.id); setDone(r.daysDone); onChange(); refreshSummary(); if (r.complete) toast('Journey complete — śubham'); }
    catch (e) { toast((e as Error).message); }
  };
  return (
    <>
      <h3>{j.title}</h3>
      <p className="sub">{j.description} · {done} of {j.days.length} done</p>
      <div className="list">
        {j.days.slice(0, Math.max(done + 6, 6)).map((d, i) => (
          <div key={i} className="box" style={{ display: 'flex', gap: 12, alignItems: 'center', opacity: i > done ? 0.55 : 1 }}>
            <b style={{ color: 'var(--acc)', minWidth: 28 }}>{i + 1}</b><span style={{ flex: 1 }}>{d}</span>{i < done ? '✓' : ''}
          </div>
        ))}
      </div>
      <button className="btn" onClick={advance} disabled={done >= j.days.length}>{done >= j.days.length ? 'Journey complete' : `Mark day ${done + 1} done`}</button>
    </>
  );
}
