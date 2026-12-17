import { useState } from 'react';
import type { Profile } from '@shanti/shared';
import { useStore } from '../store';

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { meta, user, updateProfile, toast } = useStore();
  const [i, setI] = useState(0);
  const [d, setD] = useState<Pick<Profile, 'name' | 'mood' | 'deity' | 'goal' | 'sandhyaAsk'>>({
    name: user.profile.name, mood: user.profile.mood, deity: user.profile.deity, goal: user.profile.goal, sandhyaAsk: user.profile.sandhyaAsk,
  });
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));

  const steps = [
    () => (
      <div className="obbody">
        <div className="fan"><div lang="sa">असतो मा<br />सद्गमय</div><div lang="sa">सर्वे भवन्तु<br />सुखिनः</div><div lang="sa">ॐ</div></div>
        <h1>Scroll with purpose</h1>
        <p>Trade mindless scrolling for a few quiet minutes with the Gītā, the Upaniṣads and the mantras — in Sanskrit, with English beside it.</p>
      </div>
    ),
    () => (
      <div className="obbody">
        <h1>Namaste</h1><p>What should we call you?</p>
        <input className="obname" placeholder="Your name" value={d.name} maxLength={40} autoComplete="given-name" onChange={(e) => set({ name: e.target.value })} />
      </div>
    ),
    () => (
      <div className="obbody">
        <h1>What’s on your heart?</h1><p>Pick one. We’ll shape your feed around it.</p>
        <div className="obgrid">{meta.moods.map((m) => <button key={m.id} className={d.mood === m.id ? 'on' : ''} onClick={() => set({ mood: m.id })}><span className="sa" lang="sa">{m.sanskrit}</span>{m.label}</button>)}</div>
      </div>
    ),
    () => (
      <div className="obbody">
        <h1>Your iṣṭa devatā</h1><p>Sets your japa mantra and the names you see.</p>
        <div className="obgrid">{meta.deities.map((x) => <button key={x.id} className={d.deity === x.id ? 'on' : ''} onClick={() => set({ deity: x.id })}><span className="sa" lang="sa">{x.sanskrit}</span>{x.label}</button>)}</div>
      </div>
    ),
    () => (
      <div className="obbody">
        <h1>Set a daily goal</h1><p>Small and steady — “abhyāsena”, by practice (Gītā 6.35).</p>
        <div className="oblist">{meta.goals.map((g) => <button key={g.perDay} className={d.goal === g.perDay ? 'on' : ''} onClick={() => set({ goal: g.perDay })}><span><b>{g.label}</b><small>{g.description}</small></span>{d.goal === g.perDay ? '●' : '○'}</button>)}</div>
      </div>
    ),
    () => (
      <div className="obbody">
        <h1>Keep your sandhyā</h1><p>Shānti pauses at sunrise and sunset with a gentle check-in.</p>
        <div className="oblist"><button className={d.sandhyaAsk ? 'on' : ''} onClick={() => set({ sandhyaAsk: !d.sandhyaAsk })}><span><b>Sunrise and sunset check-in</b><small>A card between verses, nothing loud</small></span>{d.sandhyaAsk ? '●' : '○'}</button></div>
      </div>
    ),
  ];
  const last = i === steps.length - 1;
  const finish = () => {
    updateProfile({ ...d, name: d.name.trim(), filter: 'foryou', onboarded: true });
    onDone();
    toast(d.name.trim() ? `Namaste, ${d.name.trim()}` : 'Namaste');
  };
  const next = () => (last ? finish() : setI(i + 1));

  return (
    <div id="ob" className="on" aria-label="Welcome">
      <div className="obtop">
        {i ? <button onClick={() => setI(i - 1)} aria-label="Back">‹ Back</button> : <span />}
        <div className="dots">{steps.map((_, k) => <i key={k} className={k <= i ? 'on' : ''} />)}</div>
        {last ? <span /> : <button onClick={next}>Skip</button>}
      </div>
      {steps[i]()}
      <div>
        <button className="obnext" style={{ width: '100%' }} onClick={next}>{i === 0 ? 'Get started' : last ? 'ॐ — begin' : 'Continue'}</button>
        {i === 0 && <p className="obfoot">Free to scroll, always · no account needed</p>}
      </div>
    </div>
  );
}
