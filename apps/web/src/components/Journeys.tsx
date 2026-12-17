import { useCallback, useEffect, useState } from 'react';
import type { JourneyWithProgress } from '@shanti/shared';
import { api } from '../api';
import { useStore } from '../store';
import { JourneySheet } from './Sheets';

export function Journeys() {
  const { openSheet, user } = useStore();
  const [list, setList] = useState<JourneyWithProgress[]>([]);
  const load = useCallback(() => { api.journeys().then((r) => setList(r.journeys)).catch(() => {}); }, []);
  useEffect(load, [load, user.plan, user.id]);
  useEffect(() => { window.addEventListener('shanti:plan', load); return () => window.removeEventListener('shanti:plan', load); }, [load]);

  return (
    <section id="journeys" className="view on">
      <div className="page">
        <h1>Journeys</h1>
        <p className="lead">Short guided paths. A few verses a day, with a gentle “what’s next”.</p>
        <div>
          {list.map((j) => {
            const tot = j.days.length;
            return (
              <button key={j.id} className="jr" onClick={() => openSheet(<JourneySheet journey={j} onChange={load} />)}>
                <span className="ic" style={{ background: j.color }}>{j.icon}</span>
                <div>
                  <b>{j.title}{j.isPlus && <span className="tag">Plus</span>}</b>
                  <span>{j.description}</span>
                  {j.daysDone > 0 && tot > 0 && <div className="prog"><i style={{ width: `${Math.round((j.daysDone / tot) * 100)}%` }} /></div>}
                </div>
                <span className="go">{j.locked ? 'Preview' : j.daysDone >= tot && tot ? 'Done' : j.daysDone ? `Day ${j.daysDone + 1}` : 'Start'}</span>
              </button>
            );
          })}
        </div>
        <div className="h3">Coming soon</div>
        <p className="soon">Navarātri · 9 nights · Karkidakam Rāmāyaṇa month · Śivarātri vigil · Sabarimala pilgrimage guide</p>
      </div>
    </section>
  );
}
