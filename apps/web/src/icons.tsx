const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 2 } as const;

export const Icon = {
  play: () => <svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z" /></svg>,
  pause: () => <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>,
  save: () => <svg viewBox="0 0 24 24" {...s}><path d="M6 3h12v18l-6-4-6 4z" /></svg>,
  pen: () => <svg viewBox="0 0 24 24" {...s}><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>,
  book: () => <svg viewBox="0 0 24 24" {...s}><path d="M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-5a2 2 0 0 0-2 2" /></svg>,
  share: () => <svg viewBox="0 0 24 24" {...s}><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6" /></svg>,
  lamp: () => <svg viewBox="0 0 24 24" {...s}><path d="M12 3c2 3 3 5 0 8-3-3-2-5 0-8zM5 21h14M8 17h8l-1 4H9z" /></svg>,
  flame: () => <svg viewBox="0 0 24 24" {...s}><path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 2 1 3 3 3 3" /></svg>,
  home: () => <svg viewBox="0 0 24 24" {...s}><path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" /></svg>,
  explore: () => <svg viewBox="0 0 24 24" {...s}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></svg>,
  plus: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} width="22" height="22"><path d="M12 5v14M5 12h14" /></svg>,
  journeys: () => <svg viewBox="0 0 24 24" {...s}><path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z" /></svg>,
  you: () => <svg viewBox="0 0 24 24" {...s}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>,
  search: () => <svg viewBox="0 0 24 24" {...s}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>,
};
