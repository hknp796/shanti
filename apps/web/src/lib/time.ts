/** Afternoon to small hours counts as evening (sāyam sandhyā); the rest is morning (prātaḥ). */
export const isEvening = (d = new Date()) => { const h = d.getHours(); return h >= 15 || h < 4; };
export const sandhyaSlotNow = () => (isEvening() ? 'sayam' : 'pratah') as 'sayam' | 'pratah';

export function shortDateTime(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}
