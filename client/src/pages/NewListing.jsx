// FR3 + NFR1: 3-step listing form; photos are compressed in the browser and uploaded to Cloudinary.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Camera, Lightbulb, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, useCrops } from '../lib/auth';
import { compressImage, rs, todayStr } from '../lib/format';
import { Field, Spinner } from '../components/ui';

const schema = z.object({
  crop: z.string().min(1),
  quantityKg: z.coerce.number({ message: 'Enter quantity' }).positive('Enter quantity').max(100000),
  pricePerKg: z.coerce.number({ message: 'Enter price' }).positive('Enter price').max(1000),
  minOrderKg: z.coerce.number().positive(),
  grade: z.enum(['A', 'B', 'C']),
  harvestDate: z.string().min(10),
  availableUntil: z.string().min(10),
  variety: z.string().max(40).optional(),
  description: z.string().max(500).optional(),
}).refine((v) => v.minOrderKg <= v.quantityKg, { path: ['minOrderKg'], message: 'More than total quantity' })
  .refine((v) => v.availableUntil >= v.harvestDate, { path: ['availableUntil'], message: 'Must be on or after harvest date' });

export default function NewListing() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { crops, name } = useCrops();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [photos, setPhotos] = useState([]);
  const [uploading, setUploading] = useState(0);
  const { register, handleSubmit, watch, setValue, trigger, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { crop: '', quantityKg: '', pricePerKg: '', minOrderKg: 10, grade: 'A', harvestDate: todayStr(0), availableUntil: todayStr(5), variety: '', description: '' },
  });
  const [crop, grade, quantityKg, pricePerKg, harvestDate] = watch(['crop', 'grade', 'quantityKg', 'pricePerKg', 'harvestDate']);

  const hint = useQuery({
    queryKey: ['price-suggestion', crop],
    queryFn: () => api.get('/listings/price-suggestion', { crop }),
    enabled: !!crop,
  });

  const addPhotos = async (files) => {
    for (const file of [...files].slice(0, 3 - photos.length)) {
      try {
        setUploading(1);
        const blob = await compressImage(file);
        const res = await api.upload('/uploads/image', new File([blob], 'photo.jpg', { type: 'image/jpeg' }), (p) => setUploading(Math.max(p, 1)));
        setPhotos((p) => [...p, res].slice(0, 3));
      } catch (e) {
        toast.error(e.message);
      } finally {
        setUploading(0);
      }
    }
  };

  const m = useMutation({
    mutationFn: (v) => api.post('/listings', { ...v, photos }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['listings'] }); toast.success('Listing published'); navigate('/farmer/listings'); },
    onError: (e) => toast.error(e.message),
  });

  if (user.status !== 'verified') return <div className="card p-6">{t('pendingBody')}</div>;

  return (
    <form onSubmit={handleSubmit((v) => m.mutate(v))} className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center gap-2">
        {[1, 2, 3].map((n) => <div key={n} className={`h-2 flex-1 rounded-full ${n <= step ? 'bg-leaf-600' : 'bg-soil-200'}`} />)}
      </div>

      {step === 1 && (
        <div>
          <h1 className="display-title text-3xl font-bold">{t('chooseCrop')}</h1>
          <div className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {crops.map((c) => (
              <button type="button" key={c.key} onClick={() => { setValue('crop', c.key); setStep(2); }}
                className={`card flex flex-col items-center gap-1 p-4 transition hover:border-leaf-500 ${crop === c.key ? 'border-leaf-600 ring-4 ring-leaf-100' : ''}`}>
                <span className="text-4xl">{c.emoji}</span>
                <span className="text-center text-sm font-semibold">{name(c.key)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <h1 className="display-title text-3xl font-bold">{name(crop)}</h1>
          {hint.data?.suggestion ? (
            <div className="card flex gap-3 border-harvest-500 bg-harvest-400/10 p-4">
              <Lightbulb className="h-6 w-6 shrink-0 text-harvest-600" />
              <div className="text-sm">
                <div><b>{t('suggested')}: {rs(hint.data.suggestion.low)} – {rs(hint.data.suggestion.high)}/kg</b></div>
                <div className="text-soil-700">{t('mandiRate')} {rs(hint.data.reference?.modalPrice)}/kg ({hint.data.reference?.date}, {hint.data.reference?.scope}). Based on {hint.data.suggestion.samples} mandi prices from the last 14 days.</div>
                <button type="button" className="mt-1 font-semibold text-leaf-700" onClick={() => setValue('pricePerKg', hint.data.suggestion.low, { shouldValidate: true })}>Use {rs(hint.data.suggestion.low)}</button>
              </div>
            </div>
          ) : hint.isSuccess && <p className="text-sm text-soil-700">No recent mandi prices for this crop yet, so no suggestion.</p>}
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('quantity')} error={errors.quantityKg?.message}><input className="input text-lg" type="number" {...register('quantityKg')} /></Field>
            <Field label={t('pricePerKg')} error={errors.pricePerKg?.message}><input className="input text-lg" type="number" step="0.5" {...register('pricePerKg')} /></Field>
            <Field label={t('minOrder')} error={errors.minOrderKg?.message}><input className="input" type="number" {...register('minOrderKg')} /></Field>
            <Field label={t('grade')}>
              <div className="flex gap-2">
                {['A', 'B', 'C'].map((g) => (
                  <button type="button" key={g} onClick={() => setValue('grade', g)} className={`btn flex-1 border ${grade === g ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-soil-200 bg-white'}`}>{g}</button>
                ))}
              </div>
            </Field>
            <Field label={t('harvestDate')} error={errors.harvestDate?.message}><input className="input" type="date" {...register('harvestDate')} /></Field>
            <Field label={t('availableUntil')} error={errors.availableUntil?.message}><input className="input" type="date" min={harvestDate} {...register('availableUntil')} /></Field>
          </div>
          <div className="flex gap-3">
            <button type="button" className="btn-ghost btn-lg" onClick={() => setStep(1)}>{t('back')}</button>
            <button type="button" className="btn-primary btn-lg flex-1" onClick={async () => { if (await trigger(['quantityKg', 'pricePerKg', 'minOrderKg', 'harvestDate', 'availableUntil'])) setStep(3); }}>{t('next')}</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-5">
          <h1 className="display-title text-3xl font-bold">{t('photos')}</h1>
          <div className="flex flex-wrap gap-3">
            {photos.map((p) => (
              <div key={p.url} className="relative">
                <img src={p.url} alt="" className="h-28 w-28 rounded-xl object-cover" />
                <button type="button" className="absolute -top-2 -right-2 grid h-7 w-7 place-items-center rounded-full bg-chili-500 text-white" onClick={() => setPhotos((x) => x.filter((y) => y.url !== p.url))}><X className="h-4 w-4" /></button>
              </div>
            ))}
            {photos.length < 3 && (
              <label className={`grid h-28 w-28 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-soil-200 bg-white text-soil-700 ${uploading ? 'pointer-events-none opacity-60' : ''}`}>
                <div className="text-center text-sm">{uploading ? <><Spinner className="mx-auto h-6 w-6" />{uploading}%</> : <><Camera className="mx-auto h-7 w-7" />{t('addPhoto')}</>}</div>
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple hidden onChange={(e) => addPhotos(e.target.files)} />
              </label>
            )}
          </div>
          <Field label={t('variety')}><input className="input" {...register('variety')} placeholder="e.g. Desi, Hybrid" /></Field>
          <Field label={t('description')}><textarea className="input" rows={3} {...register('description')} /></Field>
          <div className="card bg-leaf-50 p-4 text-sm">
            <b>{name(crop)}</b> · {quantityKg} kg · {rs(pricePerKg)}/kg · Grade {grade} · {t('harvest')} {harvestDate}
            <div className="text-soil-700">📍 {user.village || 'Your farm'}: buyers see only the approximate area until they order.</div>
          </div>
          <div className="flex gap-3">
            <button type="button" className="btn-ghost btn-lg" onClick={() => setStep(2)}>{t('back')}</button>
            <button className="btn-harvest btn-lg flex-1" disabled={m.isPending || uploading > 0}>{m.isPending && <Spinner className="h-5 w-5" />}{t('publish')}</button>
          </div>
        </div>
      )}
    </form>
  );
}
