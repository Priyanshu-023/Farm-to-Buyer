// FR8: mandi reference prices with a 30-day trend.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useCrops } from '../lib/auth';
import { rs } from '../lib/format';
import { PageLoader } from '../components/ui';

function Trend({ rows }) {
  // rows: [{ date, modalPrice }] already averaged per day by the server
  const pts = rows.map((r) => [r.date, r.modalPrice]);
  if (pts.length < 2) return <p className="py-6 text-center text-sm text-soil-700">The trend appears after at least two days of prices are synced.</p>;
  const W = 640; const H = 180; const P = 28;
  const ys = pts.map((p) => p[1]);
  const min = Math.min(...ys) * 0.95; const max = Math.max(...ys) * 1.05;
  const x = (i) => P + (i / (pts.length - 1)) * (W - 2 * P);
  const y = (v) => H - P - ((v - min) / (max - min)) * (H - 2 * P);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="30 day price trend">
      {[min, (min + max) / 2, max].map((v) => (
        <g key={v}>
          <line x1={P} x2={W - P} y1={y(v)} y2={y(v)} stroke="#e2d3b1" strokeDasharray="3 4" />
          <text x={4} y={y(v) + 4} fontSize="11" fill="#6b5533">₹{v.toFixed(0)}</text>
        </g>
      ))}
      <path d={`${path} L${x(pts.length - 1)},${H - P} L${x(0)},${H - P} Z`} fill="#3f8a4c" opacity="0.08" />
      <path d={path} fill="none" stroke="#2f6b3a" strokeWidth="2.5" />
      <circle cx={x(pts.length - 1)} cy={y(last[1])} r="4.5" fill="#e8a33d" stroke="white" strokeWidth="2" />
      <text x={P} y={H - 6} fontSize="11" fill="#6b5533">{pts[0][0]}</text>
      <text x={W - P} y={H - 6} fontSize="11" fill="#6b5533" textAnchor="end">{last[0]}</text>
    </svg>
  );
}

export default function Mandi() {
  const { t } = useTranslation();
  const { name, emoji } = useCrops();
  const [crop, setCrop] = useState('tomato');
  const all = useQuery({ queryKey: ['mandi'], queryFn: () => api.get('/mandi') });
  const one = useQuery({ queryKey: ['mandi', crop], queryFn: () => api.get('/mandi', { crop }) });
  if (all.isLoading) return <PageLoader />;
  const prices = all.data?.prices || [];
  const detail = one.data;
  if (!prices.length) {
    return (
      <div className="card p-6">
        <h1 className="display-title text-2xl font-bold">{t('mandi')}</h1>
        <p className="mt-2 text-soil-700">No mandi prices synced yet. Add DATA_GOV_IN_API_KEY to the server and run <code>npm run sync:mandi</code>, or use “Sync mandi prices” on the admin dashboard.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="display-title text-3xl font-bold">{t('mandi')}</h1>
        <p className="text-sm text-soil-700">{t('referenceOnly')} · {t('source')}: {prices[0]?.source} · updated {all.data.lastSyncedAt ? new Date(all.data.lastSyncedAt).toLocaleString() : '—'}</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
        <div className="card divide-y divide-soil-100">
          {prices.map((p) => (
            <button key={p.crop} onClick={() => setCrop(p.crop)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soil-50 ${crop === p.crop ? 'bg-leaf-50' : ''}`}>
              <span className="text-2xl">{emoji(p.crop)}</span>
              <span className="flex-1 font-semibold">{name(p.crop)}</span>
              <span className="display-title text-lg font-bold">{rs(p.modalPrice)}<span className="text-xs font-normal text-soil-700">/kg</span></span>
            </button>
          ))}
        </div>
        {detail?.reference && (
          <div className="card h-fit p-5">
            <div className="flex items-center gap-3">
              <span className="text-4xl">{emoji(crop)}</span>
              <div>
                <h2 className="text-2xl font-bold">{name(crop)}</h2>
                <p className="text-sm text-soil-700">Average modal price · {detail.reference.scope} · {detail.reference.date}</p>
              </div>
              <div className="display-title ml-auto text-3xl font-bold text-leaf-700">{rs(detail.reference.modalPrice)}</div>
            </div>
            <div className="mt-4"><Trend rows={detail.history} /></div>
            <table className="mt-4 w-full text-sm">
              <thead><tr className="text-left text-soil-700"><th className="py-2">Market</th><th>Variety</th><th>Min</th><th>Modal</th><th>Max</th></tr></thead>
              <tbody>
                {detail.reference.markets.map((m) => (
                  <tr key={`${m.market}-${m.variety}`} className="border-t border-soil-100"><td className="py-2 font-semibold">{m.market}<div className="text-xs font-normal text-soil-700">{m.district}</div></td><td>{m.variety}</td><td>{rs(m.minPrice)}</td><td><b>{rs(m.modalPrice)}</b></td><td>{rs(m.maxPrice)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
