import { AU_KM, C_KM_S, LY_KM } from './sim/units';

export function distanceText(km: number): string {
  if (km < 0) km = 0;
  if (km < 1) return `${(km * 1000).toFixed(0)} m`;
  if (km < 1e6) return `${km.toLocaleString('en', { maximumFractionDigits: km < 100 ? 1 : 0 })} km`;
  if (km < 0.1 * AU_KM) return `${(km / 1e6).toFixed(2)} million km`;
  if (km < 0.05 * LY_KM) return `${(km / AU_KM).toFixed(2)} AU`;
  const ly = km / LY_KM;
  if (ly >= 1e6) return `${(ly / 1e6).toFixed(2)} million light years`;
  return ly < 1000 ? `${ly.toFixed(2)} light years` : `${Math.round(ly).toLocaleString('en')} light years`;
}

/** True speed in km/s, then in multiples of the speed of light once that says more. */
export function speedText(v: number): string {
  if (v < 0.1 * C_KM_S) return `${v < 1 ? v.toFixed(3) : v < 100 ? v.toFixed(2) : Math.round(v).toLocaleString('en')} km/s`;
  const c = v / C_KM_S;
  if (c >= 1e15) return `${(c / 1e15).toFixed(2)} million billion c`;
  if (c >= 1e12) return `${(c / 1e12).toFixed(2)} trillion c`;
  if (c >= 1e9) return `${(c / 1e9).toFixed(2)} billion c`;
  if (c >= 1e6) return `${(c / 1e6).toFixed(2)} million c`;
  return `${c < 10 ? c.toFixed(2) : c < 100 ? c.toFixed(1) : Math.round(c).toLocaleString('en')} c`;
}

export function timeText(s: number): string {
  if (s < 0.1) return `${(s * 1000).toFixed(s < 0.01 ? 1 : 0)} ms`;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;
  if (s < 172800) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  if (s < 86400 * 730) return `${(s / 86400).toFixed(0)} days`;
  const y = s / 86400 / 365.25;
  return y < 1000 ? `${y.toFixed(1)} years` : y < 1e6 ? `${Math.round(y).toLocaleString('en')} years` : `${(y / 1e6).toFixed(2)} million years`;
}
export const lightTimeText = (km: number): string => timeText(Math.max(0, km) / C_KM_S);

/** A world's name as it stands in a sentence. */
export const named = (b: { id: string; name: string }): string => (['moon', 'sun', 'milkyway', 'lmc'].includes(b.id) ? `the ${b.name}` : b.name);
