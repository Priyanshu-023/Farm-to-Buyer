import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { useCrops } from '../lib/auth';
import { fmtDate, kg, rs, timeAgo } from '../lib/format';
import { CropThumb, Empty, ErrorBox, PageLoader } from '../components/ui';

const schema = z.object({
  pricePerKg: z.coerce.number().positive('Enter a price'),
  quantityKg: z.coerce.number().positive('Enter quantity'),
  message: z.string().max(300).optional(),
});

function DemandCard({ d }) {
  const { t } = useTranslation();
  const { name } = useCrops();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { pricePerKg: d.maxPricePerKg || '', quantityKg: d.quantityKg, message: '' } });
  const m = useMutation({
    mutationFn: (v) => api.post(`/demands/${d._id}/respond`, v),
    onSuccess: () => { toast.success('Buyer notified'); qc.invalidateQueries({ queryKey: ['demands'] }); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="card p-4">
      <div className="flex gap-4">
        <CropThumb crop={d.crop} size="h-20 w-20" text="text-4xl" />
        <div className="flex-1">
          <div className="text-lg font-bold">{kg(d.quantityKg)} {name(d.crop)}</div>
          <div className="text-sm">{d.buyer?.businessName || d.buyer?.name} · <b>{d.distanceKm} {t('km')}</b> {t('away')}</div>
          <div className="text-sm text-soil-700">{t('neededBy')} {fmtDate(d.neededBy)}{d.maxPricePerKg ? ` · up to ${rs(d.maxPricePerKg)}/kg` : ''}</div>
          {d.note && <p className="mt-1 text-sm italic">“{d.note}”</p>}
          <div className="mt-1 text-xs text-soil-700">{timeAgo(d.createdAt)} · {d.responseCount} responses</div>
        </div>
      </div>
      {d.myResponse ? (
        <div className="mt-3 rounded-xl bg-leaf-50 p-3 text-sm">✅ {t('responded')}: {kg(d.myResponse.quantityKg)} at {rs(d.myResponse.pricePerKg)}/kg</div>
      ) : open ? (
        <form onSubmit={handleSubmit((v) => m.mutate(v))} className="mt-3 grid grid-cols-2 gap-2">
          <div><input className="input" type="number" step="0.5" placeholder={t('pricePerKg')} {...register('pricePerKg')} />{errors.pricePerKg && <span className="text-xs text-chili-500">{errors.pricePerKg.message}</span>}</div>
          <div><input className="input" type="number" placeholder={t('quantity')} {...register('quantityKg')} />{errors.quantityKg && <span className="text-xs text-chili-500">{errors.quantityKg.message}</span>}</div>
          <input className="input col-span-2" placeholder={t('note')} {...register('message')} />
          <button className="btn-primary" disabled={m.isPending}>{t('submit')}</button>
          <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{t('cancel')}</button>
        </form>
      ) : (
        <button className="btn-harvest mt-3 w-full" onClick={() => setOpen(true)}>{t('respond')}</button>
      )}
    </div>
  );
}

export default function FarmerDemands() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['demands', 'nearby'], queryFn: () => api.get('/demands/nearby').then((r) => r.demands) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorBox error={q.error} onRetry={q.refetch} />;
  return (
    <div className="space-y-4">
      <h1 className="display-title text-3xl font-bold">{t('nearbyDemands')}</h1>
      <p className="text-soil-700">Buyers post what they need before harvest. Reply to sell before you cut the crop.</p>
      {q.data.length === 0 ? <Empty icon="📭" title="No open demand near your farm right now" /> : <div className="grid gap-3 lg:grid-cols-2">{q.data.map((d) => <DemandCard key={d._id} d={d} />)}</div>}
    </div>
  );
}
