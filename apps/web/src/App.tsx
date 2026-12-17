import { useEffect, useState } from 'react';
import type { Meta, User } from '@shanti/shared';
import { api } from './api';
import { StoreProvider, useStore, type Tab } from './store';
import { Icon } from './icons';
import { Feed } from './components/Feed';
import { Explore } from './components/Explore';
import { Journeys } from './components/Journeys';
import { You } from './components/You';
import { Onboarding } from './components/Onboarding';
import { ReflectSheet, SheetHost } from './components/Sheets';

/** Loads the session (creating a guest profile on first visit) and the app metadata. */
export function App() {
  const [boot, setBoot] = useState<{ user: User; meta: Meta } | { error: string } | null>(null);
  const load = async () => {
    try {
      const [{ user }, meta] = await Promise.all([api.me(), api.meta()]);
      setBoot({ user: user ?? (await api.guest()).user, meta });
    } catch (e) { setBoot({ error: (e as Error).message }); }
  };
  useEffect(() => { load(); }, []);

  if (!boot) return <div id="app" className="splash"><span className="sa">ॐ</span></div>;
  if ('error' in boot) return <div id="app" className="splash"><p>Could not reach Shānti. {boot.error}</p><button className="btn" onClick={() => { setBoot(null); load(); }}>Try again</button></div>;
  return (
    <StoreProvider key={boot.user.id} initialUser={boot.user} meta={boot.meta}>
      <Shell onSignedOut={() => { setBoot(null); load(); }} />
    </StoreProvider>
  );
}

const TABS: [Tab, string, () => JSX.Element][] = [['home', 'Home', Icon.home], ['explore', 'Explore', Icon.explore]];
const TABS2: [Tab, string, () => JSX.Element][] = [['journeys', 'Journeys', Icon.journeys], ['you', 'You', Icon.you]];

function Shell({ onSignedOut }: { onSignedOut: () => void }) {
  const { user, tab, setTab, openSheet } = useStore();
  const [onboarding, setOnboarding] = useState(!user.profile.onboarded);
  useEffect(() => { document.body.classList.toggle('hidetr', !user.profile.showTranslit); }, [user.profile.showTranslit]);
  const navBtn = ([id, label, I]: [Tab, string, () => JSX.Element]) => (
    <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}><I />{label}</button>
  );
  return (
    <div id="app">
      <main>
        {tab === 'home' && <Feed />}
        {tab === 'explore' && <Explore />}
        {tab === 'journeys' && <Journeys />}
        {tab === 'you' && <You onSignedOut={onSignedOut} />}
      </main>
      <nav id="nav">
        {TABS.map(navBtn)}
        <button className="plus" aria-label="Write a reflection" onClick={() => openSheet(<ReflectSheet verse={null} />)}><Icon.plus /></button>
        {TABS2.map(navBtn)}
      </nav>
      <SheetHost />
      {onboarding && <Onboarding onDone={() => { setOnboarding(false); setTab('home'); }} />}
    </div>
  );
}
