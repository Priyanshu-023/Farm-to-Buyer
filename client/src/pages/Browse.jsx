// FR4: buyers search nearby produce by crop and distance.
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { List, Map as MapIcon, MapPin } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, useCrops } from '../lib/auth';
import { fmtDate, kg, rs } from '../lib/format';
import { CropThumb, Empty, ErrorBox, PriceVsMandi, Spinner, Stars } from '../components/ui';
import { MapView } from '../components/MapView';

export function ListingCard({ l }) {
  const { t } = useTranslation();
  const { name } = useCrops();
  return (
    <Link to={`/listing/${l._id}`} className="card group flex gap-4 p-3 transition hover:border-leaf-500 hover:shadow-md">
      <CropThumb crop={l.crop} photo={l.photos?.[0]?.url} size="h-24 w-24" text="text-5xl" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-lg font-bold">{name(l.crop)} {l.variety && <span className="text-sm font-normal text-soil-700">· {l.variety}</span>}</div>
            <div className="text-sm text-soil-700">{l.farmer?.name} · {l.village} {l.farmer?.verified && '✔'}</div>
          </div>
          <div className="text-right">
            <div className="display-title text-2xl font-bold text-leaf-700">{rs(l.pricePerKg)}</div>
            <div className="text-xs text-soil-700">/kg</div>
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {l.distanceKm !== undefined && <span className="inline-flex items-center gap-1 font-semibold"><MapPin className="h-4 w-4 text-harvest-600" />{l.distanceKm} {t('km')}</span>}
          <span>{kg(l.quantityAvailable)} {t('available')}</span>
          <span className="text-soil-700">{t('harvest')} {fmtDate(l.harvestDate)}</span>
          <Stars value={l.farmer?.ratingAvg} />
        </div>
        <PriceVsMandi pct={l.priceVsMandiPct} mandi={l.mandiRef} compact />
      </div>
    </Link>
  );
}

export default function Browse() {
  const { t } = useTranslation();
  const { crops, name, emoji } = useCrops();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [crop, setCrop] = useState(params.get('crop') || '');
  const [radiusKm, setRadius] = useState(25);
  const [sort, setSort] = useState('distance');
  const [view, setView] = useState('list');
  const q = useQuery({
    queryKey: ['listings', { crop, radiusKm, sort }],
    queryFn: () => api.get('/listings', { crop: crop || undefined, radiusKm, sort }),
    placeholderData: keepPreviousData,
  });
  const data = q.data;
  const loading = q.isFetching;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display-title text-3xl font-bold">{t('browseProduce')}</h1>
          <p className="text-sm text-soil-700">{user?.businessName ? `Near ${user.businessName}` : 'Near Bennett University, Greater Noida'}</p>
        </div>
        <div className="flex rounded-xl border border-soil-200 bg-white p-1">
          <button onClick={() => setView('list')} className={`btn py-1.5 ${view === 'list' ? 'bg-leaf-600 text-white' : ''}`}><List className="h-4 w-4" />{t('listView')}</button>
          <button onClick={() => setView('map')} className={`btn py-1.5 ${view === 'map' ? 'bg-leaf-600 text-white' : ''}`}><MapIcon className="h-4 w-4" />{t('mapView')}</button>
        </div>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <button className={`chip ${!crop ? 'chip-active' : ''}`} onClick={() => setCrop('')}>{t('allCrops')}</button>
        {crops.map((c) => (
          <button key={c.key} className={`chip ${crop === c.key ? 'chip-active' : ''}`} onClick={() => setCrop(c.key)}>{c.emoji} {name(c.key)}</button>
        ))}
      </div>

      <div className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
        <label className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
          <span className="text-sm font-semibold whitespace-nowrap">{t('within')} <b className="text-leaf-700">{radiusKm} {t('km')}</b></span>
          <input type="range" min="5" max="60" step="5" value={radiusKm} onChange={(e) => setRadius(Number(e.target.value))} className="w-full accent-leaf-600" />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          {t('sortBy')}
          <select className="input w-auto py-2" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="distance">{t('distance')}</option><option value="price">{t('price')}</option><option value="fresh">{t('freshness')}</option>
          </select>
        </label>
        <span className="flex items-center gap-2 text-sm text-soil-700">
          {loading ? <Spinner className="h-4 w-4" /> : null}
          {data ? `${data.count} ${t('results')} · ${data.queryMs} ms` : ''}
        </span>
      </div>

      {data && view === 'map' && (
        <div className="card overflow-hidden p-1">
          <MapView
            center={data.center}
            radiusKm={radiusKm}
            height="h-[28rem]"
            zoom={radiusKm > 30 ? 9 : radiusKm > 15 ? 10 : 11}
            markers={data.listings.map((l) => ({ id: l._id, coords: l.approxLocation.coordinates, emoji: emoji(l.crop), popup: `${name(l.crop)} · ₹${l.pricePerKg}/kg · ${l.distanceKm} km` }))}
            onMarkerClick={(id) => navigate(`/listing/${id}`)}
          />
        </div>
      )}

      {q.isError && <ErrorBox error={q.error} onRetry={q.refetch} />}
      {data && data.listings.length === 0 && <Empty icon="🔍" title={t('noResults')} />}
      {data && (view === 'list' || data.listings.length > 0) && (
        <div className="grid gap-3 lg:grid-cols-2">{data.listings.map((l) => <ListingCard key={l._id} l={l} />)}</div>
      )}
    </div>
  );
}
