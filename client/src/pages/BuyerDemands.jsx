// FR7: buyer posts pre-harvest demand and sees farmer responses.
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { useAuth, useCrops } from '../lib/auth';
import { fmtDate, kg, rs, timeAgo, todayStr } from '../lib/format';
import { CropThumb, Empty, Field, PageLoader, Spinner, Stars, StatusBadge } from '../components/ui';

const schema = z.object({
  crop: z.string().min(1),
  quantityKg: z.coerce.number().positive('Enter quantity'),
  neededBy: z.string().min(10).refine((v) => v >= todayStr(), 'Date is in the past'),
  maxPricePerKg: z.union([z.literal(''), z.coerce.number().positive()]).optional(),
  radiusKm: z.coerce.number().min(1).max(100),
  note: z.string().max(300).optional(),
});

export default function BuyerDemands() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { crops, name } = useCrops();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['demands', 'mine'], queryFn: () => api.get('/demands/mine').then((r) => r.demands) });
  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { crop: 'potato', quantityKg: 100, neededBy: todayStr(3), maxPricePerKg: '', radiusKm: 25, note: '' },
  });
  const post = useMutation({
    mutationFn: (v) => api.post('/demands', { ...v, maxPricePerKg: v.maxPricePerKg || undefined }),
    onSuccess: (r) => { toast.success(`Posted. ${r.notifiedFarmers} nearby farmers notified.`); reset(); qc.invalidateQueries({ queryKey: ['demands'] }); },
    onError: (e) => toast.error(e.message),
  });
  const close = useMutation({ mutationFn: (id) => api.post(`/demands/${id}/close`), onSuccess: () => qc.invalidateQueries({ queryKey: ['demands'] }) });

  if (q.isLoading) return <PageLoader />;
  const rows = q.data || [];
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <form onSubmit={handleSubmit((v) => post.mutate(v))} className="card h-fit space-y-4 p-5">
        <h1 className="display-title text-2xl font-bold">{t('postDemand')}</h1>
        <p className="text-sm text-soil-700">Tell nearby farmers what you need before they harvest.</p>
        {user.status !== 'verified' ? <p>{t('pendingBody')}</p> : (
          <>
            <Field label={t('crop')}>
              <select className="input" {...register('crop')}>{crops.map((c) => <option key={c.key} value={c.key}>{c.emoji} {name(c.key)}</option>)}</select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('quantity')} error={errors.quantityKg?.message}><input className="input" type="number" {...register('quantityKg')} /></Field>
              <Field label={t('neededBy')} error={errors.neededBy?.message}><input className="input" type="date" min={todayStr()} {...register('neededBy')} /></Field>
              <Field label={t('maxPrice')} error={errors.maxPricePerKg?.message}><input className="input" type="number" step="0.5" {...register('maxPricePerKg')} /></Field>
              <Field label={t('radius')} error={errors.radiusKm?.message}><input className="input" type="number" {...register('radiusKm')} /></Field>
            </div>
            <Field label={t('note')}><input className="input" {...register('note')} /></Field>
            <button className="btn-primary btn-lg w-full" disabled={post.isPending}>{post.isPending && <Spinner className="h-5 w-5 text-white" />}{t('postDemand')}</button>
          </>
        )}
      </form>

      <div className="space-y-3">
        <h2 className="text-xl font-bold">{t('myDemands')}</h2>
        {rows.length === 0 && <Empty icon="📣" title="No demands posted yet" />}
        {rows.map((d) => (
          <div key={d._id} className="card p-4">
            <div className="flex gap-4">
              <CropThumb crop={d.crop} />
              <div className="flex-1">
                <div className="flex items-center gap-2"><b>{kg(d.quantityKg)} {name(d.crop)}</b><StatusBadge status={d.status} /></div>
                <div className="text-sm text-soil-700">{t('neededBy')} {fmtDate(d.neededBy)} · {d.radiusKm} {t('km')}{d.maxPricePerKg ? ` · ≤ ${rs(d.maxPricePerKg)}/kg` : ''}</div>
                <div className="text-xs text-soil-700">{timeAgo(d.createdAt)}</div>
              </div>
              {d.status === 'open' && <button className="btn-ghost h-fit py-1.5 text-sm" onClick={() => close.mutate(d._id)}>{t('closeDemand')}</button>}
            </div>
            <div className="mt-3 border-t border-soil-100 pt-3">
              <div className="mb-2 text-sm font-semibold">{t('responses')} ({d.responses?.length || 0})</div>
              {(d.responses || []).length === 0 && <p className="text-sm text-soil-700">Waiting for farmers…</p>}
              {(d.responses || []).map((r) => (
                <div key={r.farmer?._id} className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-leaf-50 p-3 text-sm">
                  <div>
                    <b>{r.farmer?.name}</b> · {r.farmer?.village} <Stars value={r.farmer?.ratingAvg} />
                    <div>{kg(r.quantityKg)} at <b>{rs(r.pricePerKg)}/kg</b>{r.message ? ` — “${r.message}”` : ''}</div>
                  </div>
                  <Link to={`/browse?crop=${d.crop}`} className="btn-ghost shrink-0 py-1.5 text-xs">See listings</Link>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
