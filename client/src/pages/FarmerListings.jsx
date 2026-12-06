import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Plus } from 'lucide-react';
import { api } from '../lib/api';
import { useCrops } from '../lib/auth';
import { fmtDate, kg, rs, todayStr } from '../lib/format';
import { CropThumb, Empty, PageLoader, PriceVsMandi, StatusBadge } from '../components/ui';

function ListingRow({ l }) {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { name } = useCrops();
  const [edit, setEdit] = useState(false);
  const [price, setPrice] = useState(l.pricePerKg);
  const [qty, setQty] = useState(l.quantityAvailable);
  const expired = l.availableUntil.slice(0, 10) < todayStr();

  const m = useMutation({
    mutationFn: (body) => api.patch(`/listings/${l._id}`, body),
    onSuccess: () => { toast.success('Saved'); setEdit(false); qc.invalidateQueries({ queryKey: ['listings'] }); },
    onError: (e) => toast.error(e.message),
  });
  const patch = (body) => m.mutate(body);

  return (
    <div className="card p-4">
      <div className="flex gap-4">
        <CropThumb crop={l.crop} photo={l.photos?.[0]?.url} size="h-20 w-20" text="text-4xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold">{name(l.crop)}</span>
            {l.variety && <span className="text-sm text-soil-700">{l.variety}</span>}
            <StatusBadge status={expired && l.status === 'active' ? 'closed' : l.status} />
          </div>
          <div className="mt-1 text-sm">
            <b>{rs(l.pricePerKg)}/kg</b> · {kg(l.quantityAvailable)} of {kg(l.quantityKg)} left · Grade {l.grade}
          </div>
          <div className="text-xs text-soil-700">{t('harvest')} {fmtDate(l.harvestDate)} · {t('availableUntil')} {fmtDate(l.availableUntil)}{expired ? ` (${t('expired')})` : ''}</div>
          <PriceVsMandi pct={l.priceVsMandiPct} mandi={l.mandiRef} />
        </div>
      </div>
      {edit ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input className="input" type="number" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={t('pricePerKg')} />
          <input className="input" type="number" value={qty} onChange={(e) => setQty(e.target.value)} aria-label={t('quantity')} />
          <button className="btn-primary" onClick={() => patch({ pricePerKg: Number(price), quantityAvailable: Number(qty), ...(expired ? { availableUntil: todayStr(5), status: 'active' } : {}) })}>{t('save')}</button>
          <button className="btn-ghost" onClick={() => setEdit(false)}>{t('cancel')}</button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-ghost py-1.5 text-sm" onClick={() => setEdit(true)}>{t('edit')}</button>
          {l.status === 'active' && <button className="btn-ghost py-1.5 text-sm" onClick={() => patch({ status: 'paused' })}>{t('pause')}</button>}
          {l.status === 'paused' && <button className="btn-ghost py-1.5 text-sm" onClick={() => patch({ status: 'active' })}>{t('resume')}</button>}
          {l.status !== 'closed' && <button className="btn-danger py-1.5 text-sm" onClick={() => patch({ status: 'closed' })}>{t('closeListing')}</button>}
        </div>
      )}
    </div>
  );
}

export default function FarmerListings() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['listings', 'mine'], queryFn: () => api.get('/listings/mine').then((r) => r.listings) });
  if (q.isLoading) return <PageLoader />;
  const rows = q.data || [];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="display-title text-3xl font-bold">{t('listings')}</h1>
        <Link to="/farmer/new" className="btn-harvest"><Plus className="h-5 w-5" /> {t('newListing')}</Link>
      </div>
      {rows.length === 0 ? <Empty title="No listings yet" /> : <div className="grid gap-3 lg:grid-cols-2">{rows.map((l) => <ListingRow key={l._id} l={l} />)}</div>}
    </div>
  );
}
