import { useTranslation } from 'react-i18next';
import { Loader2, Star, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { useCrops } from '../lib/auth';
import { rs } from '../lib/format';

export function Spinner({ className = '' }) {
  return <Loader2 className={`animate-spin text-leaf-600 ${className}`} />;
}

export function PageLoader() {
  return (
    <div className="grid place-items-center py-24">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

export function Empty({ icon = '🌾', title, children }) {
  return (
    <div className="card furrows px-6 py-12 text-center">
      <div className="text-4xl">{icon}</div>
      <p className="mt-3 font-semibold">{title}</p>
      {children && <div className="mt-2 text-sm text-soil-700">{children}</div>}
    </div>
  );
}

export function CropThumb({ crop, photo, size = 'h-16 w-16', text = 'text-3xl' }) {
  const { emoji } = useCrops();
  if (photo) return <img src={photo} alt="" className={`${size} shrink-0 rounded-xl object-cover`} />;
  return <div className={`${size} ${text} grid shrink-0 place-items-center rounded-xl bg-leaf-50`}>{emoji(crop)}</div>;
}

const STATUS_STYLE = {
  placed: 'bg-harvest-400/20 text-harvest-600', offered: 'bg-harvest-400/20 text-harvest-600', countered: 'bg-purple-100 text-purple-700',
  accepted: 'bg-leaf-100 text-leaf-700', ready: 'bg-sky-100 text-sky-700', delivered: 'bg-sky-100 text-sky-700',
  completed: 'bg-leaf-600 text-white', rejected: 'bg-red-100 text-chili-500', cancelled: 'bg-soil-100 text-soil-700',
  paid: 'bg-leaf-100 text-leaf-700', disputed: 'bg-red-100 text-chili-500',
  active: 'bg-leaf-100 text-leaf-700', paused: 'bg-soil-100 text-soil-700', sold_out: 'bg-soil-200 text-soil-900', closed: 'bg-soil-100 text-soil-700',
  pending: 'bg-harvest-400/20 text-harvest-600', verified: 'bg-leaf-100 text-leaf-700', blocked: 'bg-red-100 text-chili-500', open: 'bg-harvest-400/20 text-harvest-600',
};

export function StatusBadge({ status }) {
  const { t } = useTranslation();
  const label = t(`status_${status}`, { defaultValue: status.replace('_', ' ') });
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${STATUS_STYLE[status] || 'bg-soil-100'}`}>{label}</span>;
}

export function PriceVsMandi({ pct, mandi, compact = false }) {
  const { t } = useTranslation();
  if (pct === null || pct === undefined || !mandi) return null;
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus;
  const tone = pct > 15 ? 'text-chili-500' : pct >= 0 ? 'text-leaf-700' : 'text-sky-700';
  const word = pct > 0 ? t('aboveMandi') : pct < 0 ? t('belowMandi') : t('atMandi');
  return (
    <span className={`inline-flex items-center gap-1 text-sm ${tone}`}>
      <Icon className="h-4 w-4" />
      {compact ? `${Math.abs(pct)}% ${word}` : `${t('mandiRate')} ${rs(mandi.modalPrice)}/kg · ${Math.abs(pct)}% ${word}`}
    </span>
  );
}

export function Stars({ value, count, size = 'h-4 w-4' }) {
  if (!value) return <span className="text-xs text-soil-700">New</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold">
      <Star className={`${size} fill-harvest-500 text-harvest-500`} />
      {value}
      {count !== undefined && <span className="font-normal text-soil-700">({count})</span>}
    </span>
  );
}

export function StarInput({ value, onChange }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} onClick={() => onChange(n)} aria-label={`${n} stars`}>
          <Star className={`h-8 w-8 ${n <= value ? 'fill-harvest-500 text-harvest-500' : 'text-soil-200'}`} />
        </button>
      ))}
    </div>
  );
}

export function StatCard({ label, value, sub, accent = false }) {
  return (
    <div className={`card p-4 ${accent ? 'border-leaf-600 bg-leaf-600 text-white' : ''}`}>
      <div className={`text-sm ${accent ? 'text-leaf-100' : 'text-soil-700'}`}>{label}</div>
      <div className="display-title mt-1 text-3xl font-bold">{value}</div>
      {sub && <div className={`mt-1 text-xs ${accent ? 'text-leaf-100' : 'text-soil-700'}`}>{sub}</div>}
    </div>
  );
}

export function Field({ label, children, hint, error }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-chili-500">{error}</span> : hint && <span className="mt-1 block text-xs text-soil-700">{hint}</span>}
    </label>
  );
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="card border-chili-500/40 bg-red-50 p-5 text-sm">
      <b>Could not load this.</b> {error?.message}
      {onRetry && <button className="ml-2 font-semibold text-leaf-700 underline" onClick={onRetry}>Try again</button>}
    </div>
  );
}
