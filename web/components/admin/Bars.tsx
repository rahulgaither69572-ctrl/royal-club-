'use client';
// The house's result per day. The table with the same numbers is under "Reports"
import { useState } from 'react';
import { chips } from '@/lib/admin';

export interface Day { day: string; house: number; bet: number; players: number }
const W = 700;
const H = 180;
const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const signed = (n: number) => `${n < 0 ? '−' : ''}${chips(Math.abs(n))}`;

export function Bars({ days }: { days: Day[] }) {
    const [at, setAt] = useState<number | null>(null);
    const top = Math.max(0, ...days.map(d => d.house));
    const bottom = Math.min(0, ...days.map(d => d.house));
    const y = (value: number) => 10 + (top - value) / (top - bottom || 1) * (H - 20);
    const zero = top === bottom ? H - 10 : y(0);
    const step = W / days.length;
    const width = Math.min(48, step - 8);
    const day = at === null ? null : days[at];
    return (
        <figure className="a-chart">
            <figcaption aria-live="polite">{day ? `${short(day.day)}: ${signed(day.house)} · lagaya ${chips(day.bet)} · ${day.players} players` : `7 din mein kul ${signed(days.reduce((sum, d) => sum + d.house, 0))}`}</figcaption>
            <svg viewBox={`0 0 ${W} ${H + 24}`} role="group" aria-label="Har din house ka fayda" onMouseLeave={() => setAt(null)}>
                <line x1="0" x2={W} y1={zero} y2={zero} className="a-axis" />
                {days.map((d, i) => {
                    const x = i * step + (step - width) / 2;
                    const end = d.house ? y(d.house) : zero;
                    const size = Math.abs(end - zero);
                    const r = Math.min(4, size);
                    const s = Math.sign(end - zero); // -1: a profit, drawn upwards
                    return (
                        <g key={d.day} tabIndex={0} role="img" aria-label={`${short(d.day)}: ${signed(d.house)}`} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} className={at === null || at === i ? '' : 'faded'}>
                            <rect x={i * step} y="0" width={step} height={H + 24} fill="transparent" />
                            {size > 0 && <path className="a-bar" d={`M${x} ${zero}V${end - s * r}Q${x} ${end} ${x + r} ${end}H${x + width - r}Q${x + width} ${end} ${x + width} ${end - s * r}V${zero}Z`} />}
                            <text x={i * step + step / 2} y={H + 18} textAnchor="middle">{short(d.day)}</text>
                        </g>
                    );
                })}
            </svg>
        </figure>
    );
}
