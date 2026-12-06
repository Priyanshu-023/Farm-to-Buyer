import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { LocateFixed } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import { Field, Spinner, StatusBadge, Stars } from '../components/ui';
import { LocationPicker, useGeolocate } from '../components/MapView';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your name'),
  businessName: z.string().max(80).optional(),
  village: z.string().max(60).optional(),
  district: z.string().max(60).optional(),
  address: z.string().max(200).optional(),
  coords: z.array(z.number()).optional(),
});

export default function Profile() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const ratings = useQuery({ queryKey: ['ratings', user._id], queryFn: () => api.get(`/users/${user._id}`).then((r) => r.ratings) });
  const { register, handleSubmit, control, setValue, formState: { errors, isDirty } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: user.name, businessName: user.businessName || '', village: user.village || '', district: user.district || '', address: user.address || '', coords: user.location?.coordinates || [] },
  });
  const geolocate = useGeolocate((c) => setValue('coords', c, { shouldDirty: true }), (m) => toast.error(m));
  const save = useMutation({
    mutationFn: ({ coords, ...v }) => api.patch('/auth/me', { ...v, ...(coords?.length === 2 ? { lng: coords[0], lat: coords[1] } : {}) }),
    onSuccess: (r) => { setUser(r.user); toast.success('Saved'); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="card space-y-4 p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-leaf-600 text-2xl font-bold text-white">{user.name?.[0]}</span>
          <div>
            <h1 className="text-2xl font-bold">{user.name}</h1>
            <div className="flex items-center gap-2 text-sm text-soil-700">+91 {user.phone} · {t(user.role)} <StatusBadge status={user.status} /></div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('fullName')} error={errors.name?.message}><input className="input" {...register('name')} /></Field>
          {user.role === 'buyer'
            ? <Field label={t('businessName')}><input className="input" {...register('businessName')} /></Field>
            : <Field label={t('village')}><input className="input" {...register('village')} /></Field>}
          <Field label={t('district')}><input className="input" {...register('district')} /></Field>
          <Field label={t('address')}><input className="input" {...register('address')} /></Field>
        </div>
        {user.role !== 'admin' && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">{t('location')}</span>
              <button type="button" onClick={geolocate} className="btn-ghost py-1.5 text-sm"><LocateFixed className="h-4 w-4" />{t('useMyLocation')}</button>
            </div>
            <Controller control={control} name="coords" render={({ field }) => (
              <div className="overflow-hidden rounded-xl"><LocationPicker value={field.value?.length ? field.value : null} onChange={field.onChange} /></div>
            )} />
          </div>
        )}
        <button className="btn-primary btn-lg" disabled={save.isPending || !isDirty}>{save.isPending && <Spinner className="h-5 w-5 text-white" />}{t('save')}</button>
      </form>
      <div className="card h-fit p-5">
        <div className="flex items-center justify-between"><h2 className="font-bold">{t('rating')}</h2><Stars value={user.ratingAvg} count={user.ratingCount} /></div>
        <div className="mt-3 space-y-3">
          {ratings.data?.length === 0 && <p className="text-sm text-soil-700">No ratings yet.</p>}
          {ratings.data?.map((r) => (
            <div key={r._id} className="rounded-xl bg-soil-100/60 p-3 text-sm">
              <div className="text-harvest-600">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</div>
              {r.comment && <p>{r.comment}</p>}
              <div className="text-xs text-soil-700">{timeAgo(r.createdAt)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
