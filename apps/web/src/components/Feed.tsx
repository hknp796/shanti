import { useEffect, useMemo, useRef, useState } from 'react';
import type { Verse } from '@shanti/shared';
import { api } from '../api';
import { useStore } from '../store';
import { Icon } from '../icons';
import { isEvening, sandhyaSlotNow } from '../lib/time';
import { MeaningSheet, ReflectSheet, SandhyaSheet, ShareSheet } from './Sheets';

export function Feed() {
  const { user, meta, feedKey, updateProfile, toast, focusVerse, clearFocus, summary, openSheet, refreshSummary } = useStore();
  const p = user.profile;
  const [verses, setVerses] = useState<Verse[] | null>(null);
  const [limitOff, setLimitOff] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api.feed(p.filter).then((r) => { if (live) { setVerses(r.verses); feedRef.current?.scrollTo({ top: 0 }); } }).catch((e) => toast(e.message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedKey]);

  useEffect(() => {
    if (!focusVerse || !verses) return;
    feedRef.current?.querySelector(`[data-id="${CSS.escape(focusVerse)}"]`)?.scrollIntoView();
    clearFocus();
  }, [focusVerse, verses, clearFocus]);

  // A verse counts as read once 60% of its card has been on screen.
  const reported = useRef(new Set<string>());
  const summaryTimer = useRef<ReturnType<typeof setTimeout>>();
  const onViewed = () => { clearTimeout(summaryTimer.current); summaryTimer.current = setTimeout(() => refreshSummary().catch(() => {}), 1500); };
  useEffect(() => {
    const root = feedRef.current; if (!root) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      const id = (e.target as HTMLElement).dataset.id;
      if (id && e.isIntersecting && !reported.current.has(id)) { reported.current.add(id); api.view(id).then(onViewed).catch(() => reported.current.delete(id)); }
    }), { root, threshold: 0.6 });
    root.querySelectorAll('.card[data-id]').forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [verses]);

  const items = useMemo(() => {
    if (!verses) return [];
    const limit = limitOff ? 0 : p.dailyLimit;
    const list = limit ? verses.slice(0, limit) : verses;
    const out: { key: string; node: JSX.Element }[] = [];
    list.forEach((v, i) => {
      const k = i + 1;
      out.push({ key: v.id, node: <VerseCard key={v.id} verse={v} /> });
      if (p.filter === 'foryou') {
        if (k === 3 || (k > 5 && k % 7 === 0)) out.push({ key: `japa${k}`, node: <JapaCard key={`japa${k}`} /> });
        if (k === 5 && p.sandhyaAsk) out.push({ key: 'check', node: <CheckCard key="check" /> });
      }
    });
    if (limit) out.push({ key: 'end', node: <EndCard key="end" limit={limit} onKeepReading={() => setLimitOff(true)} /> });
    return out;
  }, [verses, p.dailyLimit, p.filter, p.sandhyaAsk, limitOff]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '') && !document.querySelector('#sheet.on')) {
        const f = feedRef.current; if (!f || !f.offsetParent) return;
        e.preventDefault(); f.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * f.clientHeight, behavior: 'smooth' });
      }
    };
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey);
  }, []);

  const mood = meta.moods.find((m) => m.id === p.mood);
  return (
    <section id="home" className="view on">
      <div className="top">
        <div className="row1">
          <span className="logo">शान्ति<small>Shānti</small></span>
          <button className="pill" onClick={() => openSheet(<SandhyaSheet />)}><Icon.lamp /><span>{isEvening() ? 'Sāyam sandhyā' : 'Prātaḥ sandhyā'}</span></button>
          <button className="pill" aria-label="Streak" onClick={() => toast(`${summary?.streak ?? 0}-day streak · keep going`)}><Icon.flame /><span>{summary?.streak ?? 0}</span></button>
        </div>
        <div className="chips">
          {meta.filters.map((f) => <button key={f.id} className={`chip${p.filter === f.id ? ' on' : ''}`} onClick={() => updateProfile({ filter: f.id })}>{f.label}</button>)}
        </div>
        {p.filter === 'foryou' && mood && mood.id !== 'any' && (
          <div><button className="pill moodtag" onClick={() => updateProfile({ mood: 'any' })}>For when you feel {mood.label.toLowerCase()} ✕</button></div>
        )}
      </div>
      <div id="feed" ref={feedRef} aria-label="Verse feed" style={{ ['--sa' as string]: `${p.sanskritSize}px` }}>
        {verses === null ? <section className="card c-gita special" data-mark="ॐ"><div className="cin"><p>Loading…</p></div></section> : items.map((x) => x.node)}
      </div>
    </section>
  );
}

const br = (s: string) => s.split('\n').flatMap((l, i) => (i ? [<br key={i} />, l] : [l]));

let speaking: string | null = null;

function VerseCard({ verse: v }: { verse: Verse }) {
  const { meta, saved, toggleSave, openSheet, toast } = useStore();
  const cat = meta.categories.find((c) => c.id === v.category)!;
  const isSaved = saved.has(v.id);
  const [playing, setPlaying] = useState(false);
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);

  useEffect(() => () => { if (speaking === v.id) { window.speechSynthesis?.cancel(); speaking = null; } }, [v.id]);

  const listen = () => {
    const s = window.speechSynthesis;
    if (!s) return toast('Audio is not available in this browser');
    if (playing) { s.cancel(); speaking = null; setPlaying(false); return; }
    s.cancel();
    window.dispatchEvent(new Event('shanti:stop-audio'));
    const a = new SpeechSynthesisUtterance(v.sanskrit.replace(/[।॥]/g, ','));
    const b = new SpeechSynthesisUtterance(v.english);
    a.lang = 'hi-IN'; a.rate = 0.8; b.lang = 'en-IN'; b.rate = 0.95;
    b.onend = () => { speaking = null; setPlaying(false); };
    speaking = v.id; setPlaying(true); s.speak(a); s.speak(b);
  };
  useEffect(() => { const stop = () => setPlaying(false); window.addEventListener('shanti:stop-audio', stop); return () => window.removeEventListener('shanti:stop-audio', stop); }, []);

  const share = async () => {
    const txt = `${v.sanskrit}\n\n${v.translit}\n\n“${v.english}”\n— ${v.source}\n\nvia Shānti`;
    try {
      if (navigator.share) await navigator.share({ text: txt });
      else { await navigator.clipboard.writeText(txt); toast('Copied — paste it into WhatsApp'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') openSheet(<ShareSheet text={txt} />); }
  };

  const onCardClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const now = Date.now();
    if (now - lastTap.current < 320) { if (!isSaved) toggleSave(v.id); setBurst((b) => b + 1); }
    lastTap.current = now;
  };

  return (
    <section className={`card ${cat.cssClass}`} data-id={v.id} data-mark={cat.mark} onClick={onCardClick}>
      <div className="cin">
        <span className="cat">{cat.label}</span>
        <p className={`sa${v.isName ? ' big' : ''}`} lang="sa">{br(v.sanskrit)}</p>
        <p className="tr">{br(v.translit)}</p>
        <p className="en">{v.english}</p>
        <p className="src">{v.source}</p>
      </div>
      <div className="bar">
        <div className="player">
          <button className="pp" aria-label={playing ? 'Pause' : 'Listen'} onClick={listen}>{playing ? <Icon.pause /> : <Icon.play />}</button>
          <div><b>Listen</b><span>Sanskrit, then English · tap to play</span></div>
        </div>
        <div className="acts">
          <button className={isSaved ? 'saved' : ''} onClick={() => toggleSave(v.id)}><Icon.save />{isSaved ? 'Saved' : 'Save'}</button>
          <button onClick={() => openSheet(<ReflectSheet verse={v} />)}><Icon.pen />Reflect</button>
          <button onClick={() => openSheet(<MeaningSheet verse={v} />)}><Icon.book />{v.words ? 'Word by word' : 'Meaning'}</button>
          <button onClick={share}><Icon.share />Share</button>
        </div>
      </div>
      {burst > 0 && <span key={burst} className="burst">ॐ</span>}
    </section>
  );
}

function JapaCard() {
  const { user, meta, addJapa, toast } = useStore();
  const d = meta.deities.find((x) => x.id === user.profile.deity) ?? meta.deities[0];
  const n = user.japaCount % 108;
  const tap = () => {
    const total = addJapa();
    if (total % 108 === 0) toast('One mālā complete — 108');
    try { navigator.vibrate?.(8); } catch { /* not supported */ }
  };
  return (
    <section className="card c-mantra special" data-mark="ॐ">
      <div className="cin">
        <span className="kicker">Mindful break · japa</span>
        <h2>Pause. Breathe. Chant.</h2>
        <p>Tap the circle for each repetition</p>
        <button className="japa" aria-label="Count one repetition" onClick={tap}>
          <svg viewBox="0 0 220 220"><circle cx="110" cy="110" r="100" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="8" /><circle cx="110" cy="110" r="100" fill="none" stroke="#f2b23a" strokeWidth="8" strokeLinecap="round" strokeDasharray="628.3" strokeDashoffset={628.3 * (1 - n / 108)} /></svg>
          <span><span className="n">{n}</span><br /><span className="m sa" lang="sa">{d.mantra}</span></span>
        </button>
        <p className="tr">{d.mantraTranslit} · {n} of 108 · {Math.floor(user.japaCount / 108)} mālā done</p>
      </div>
    </section>
  );
}

function CheckCard() {
  const { updateProfile, toast, refreshSummary } = useStore();
  const [answered, setAnswered] = useState(false);
  const eve = isEvening();
  const answer = async (v: 'yes' | 'no' | 'off') => {
    setAnswered(true);
    if (v === 'off') { updateProfile({ sandhyaAsk: false }); toast('Check-ins turned off'); }
    else if (v === 'yes') { await api.sandhya(sandhyaSlotNow(), true).catch(() => {}); refreshSummary(); toast('Śubham — marked'); }
    else toast('We’ll ask again later');
  };
  return (
    <section className="card c-stotra special" data-mark="दीप">
      <div className="cin">
        <span className="kicker">{eve ? 'Sāyam sandhyā · sunset' : 'Prātaḥ sandhyā · sunrise'}</span>
        <h2>{eve ? 'Have you lit the evening lamp?' : 'Have you said your morning prayer?'}</h2>
        <p>A gentle check-in between verses.</p>
        <div className="choice">
          {answered ? <p>Swipe up to continue</p> : <>
            <button onClick={() => answer('yes')}>Yes, done</button>
            <button onClick={() => answer('no')}>Not yet</button>
            <button onClick={() => answer('off')}>Don’t ask me again</button>
          </>}
        </div>
      </div>
    </section>
  );
}

function EndCard({ limit, onKeepReading }: { limit: number; onKeepReading: () => void }) {
  return (
    <section className="card c-subh special" data-mark="॥">
      <div className="cin">
        <span className="kicker">Mindful daily limit</span>
        <h2>That’s {limit} for today</h2>
        <p>Close the app and carry one verse with you. Come back tomorrow.</p>
        <div className="choice"><button onClick={onKeepReading}>Keep reading</button></div>
      </div>
    </section>
  );
}
