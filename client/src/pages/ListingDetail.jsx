import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { MapPin, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, useCrops } from '../lib/auth';
import { fmtDate, kg, rs } from '../lib/format';
import { ErrorBox, Field, PageLoader, PriceVsMandi, Spinner, Stars } from '../components/ui';
import { MapView } from '../components/MapView';

function OrderForm({ l }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const schema = z.object({
    quantityKg: z.coerce.number().min(l.minOrderKg, `Minimum ${l.minOrderKg} kg`).max(l.quantityAvailable, `Only ${l.quantityAvailable} kg available`),
    offerPricePerKg: z.coerce.number().positive('Enter a price').max(l.pricePerKg * 2),
    paymentMethod: z.enum(['cod', 'online']),
    deliveryMode: z.enum(['pickup', 'delivery']),
    note: z.string().max(300).optional(),
  });
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { quantityKg: Math.min(l.quantityAvailable, Math.max(l.minOrderKg, 50)), offerPricePerKg: l.pricePerKg, paymentMethod: 'cod', deliveryMode: 'pickup', note: '' },
  });
  const [qty, price, pay, mode] = watch(['quantityKg', 'offerPricePerKg', 'paymentMethod', 'deliveryMode']);
  const isOffer = Number(price) < l.pricePerKg;
  const m = useMutation({
    mutationFn: (v) => api.post('/orders', { listingId: l._id, ...v }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['orders'] }); toast.success(t('orderPlaced')); navigate(`/orders/${r.order._id}`); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <form onSubmit={handleSubmit((v) => m.mutate(v))} className="space-y-4">
      <h2 className="text-xl font-bold">{isOffer ? t('makeOffer') : t('placeOrder')}</h2>
      <Field label={t('quantity')} hint={`${kg(l.minOrderKg)} – ${kg(l.quantityAvailable)}`} error={errors.quantityKg?.message}>
        <input className="input text-lg" type="number" {...register('quantityKg')} />
      </Field>
      <Field label={t('yourOffer')} hint={t('offerHint')} error={errors.offerPricePerKg?.message}>
        <input className="input text-lg" type="number" step="0.5" {...register('offerPricePerKg')} />
      </Field>
      <div>
        <span className="label">{t('paymentMethod')}</span>
        <div className="grid grid-cols-2 gap-2">
          {[['cod', t('cod')], ['online', 'Pay online (Stripe)']].map(([v, label]) => (
            <button type="button" key={v} onClick={() => setValue('paymentMethod', v)} className={`btn border text-sm ${pay === v ? 'border-leaf-600 bg-leaf-50 text-leaf-700' : 'border-soil-200 bg-white'}`}>{label}</button>
          ))}
        </div>
      </div>
      <div>
        <span className="label">{t('delivery')}</span>
        <div className="grid grid-cols-2 gap-2">
          {[['pickup', t('pickup')], ['delivery', t('dropoff')]].map(([v, label]) => (
            <button type="button" key={v} onClick={() => setValue('deliveryMode', v)} className={`btn border text-sm ${mode === v ? 'border-leaf-600 bg-leaf-50 text-leaf-700' : 'border-soil-200 bg-white'}`}>{label}</button>
          ))}
        </div>
      </div>
      <Field label={t('note')}><input className="input" {...register('note')} /></Field>
      <div className="flex items-center justify-between border-t border-soil-100 pt-3">
        <span className="text-soil-700">{t('total')}</span><span className="display-title text-2xl font-bold">{rs((Number(price) || 0) * (Number(qty) || 0))}</span>
      </div>
      <button className={`${isOffer ? 'btn-harvest' : 'btn-primary'} btn-lg w-full`} disabled={m.isPending}>{m.isPending && <Spinner className="h-5 w-5" />}{isOffer ? t('makeOffer') : t('placeOrder')}</button>
    </form>
  );
}

export default function ListingDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { name, emoji } = useCrops();
  const [photo, setPhoto] = useState(0);
  const q = useQuery({ queryKey: ['listing', id], queryFn: () => api.get(`/listings/${id}`).then((r) => r.listing) });

  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorBox error={q.error} onRetry={q.refetch} />;
  const l = q.data;
  const photos = l.photos || [];

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <div className="space-y-5">
        <div className="card overflow-hidden">
          {photos.length ? (
            <div>
              <img src={photos[photo].url} alt={name(l.crop)} className="h-72 w-full object-cover" />
              {photos.length > 1 && (
                <div className="flex gap-2 p-2">
                  {photos.map((p, i) => <button key={p.url} onClick={() => setPhoto(i)}><img src={p.url} alt="" className={`h-14 w-14 rounded-lg object-cover ${i === photo ? 'ring-2 ring-leaf-600' : ''}`} /></button>)}
                </div>
              )}
            </div>
          ) : <div className="furrows grid h-56 place-items-center bg-leaf-50 text-8xl">{emoji(l.crop)}</div>}
        </div>

        <div>
          <h1 className="display-title text-4xl font-bold">{name(l.crop)}</h1>
          <p className="text-soil-700">{[l.variety, `Grade ${l.grade}`].filter(Boolean).join(' · ')}</p>
          <div className="mt-3 flex items-baseline gap-2"><span className="display-title text-4xl font-bold text-leaf-700">{rs(l.pricePerKg)}</span><span className="text-soil-700">/kg</span></div>
          {l.mandiRef ? (
            <div className="card mt-3 bg-soil-100/60 p-3">
              <PriceVsMandi pct={l.priceVsMandiPct} mandi={l.mandiRef} />
              <div className="text-xs text-soil-700">{t('referenceOnly')} · {l.mandiRef.source} · {l.mandiRef.scope} · {l.mandiRef.date}</div>
            </div>
          ) : <p className="mt-3 text-xs text-soil-700">No recent mandi price for this crop.</p>}
          {l.description && <p className="mt-4">{l.description}</p>}
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div className="card p-3"><div className="text-soil-700">{t('available')}</div><b>{kg(l.quantityAvailable)}</b></div>
            <div className="card p-3"><div className="text-soil-700">{t('minOrder')}</div><b>{kg(l.minOrderKg)}</b></div>
            <div className="card p-3"><div className="text-soil-700">{t('harvest')}</div><b>{fmtDate(l.harvestDate)}</b></div>
            <div className="card p-3"><div className="text-soil-700">{t('availableUntil')}</div><b>{fmtDate(l.availableUntil)}</b></div>
          </div>
        </div>

        <div className="card flex items-center gap-4 p-4">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-leaf-600 text-lg font-bold text-white">{l.farmer?.name?.[0]}</span>
          <div className="flex-1">
            <div className="flex items-center gap-1 font-bold">{l.farmer?.name}{l.farmer?.verified && <ShieldCheck className="h-4 w-4 text-leaf-600" />}</div>
            <div className="text-sm text-soil-700">{[l.village, l.district].filter(Boolean).join(', ')}</div>
          </div>
          <Stars value={l.farmer?.ratingAvg} count={l.farmer?.ratingCount} />
        </div>

        <div className="card overflow-hidden p-1">
          <MapView center={l.approxLocation.coordinates} height="h-56" zoom={12} markers={[{ id: l._id, coords: l.approxLocation.coordinates, emoji: emoji(l.crop) }]} />
          <p className="flex items-center gap-1 p-2 text-xs text-soil-700"><MapPin className="h-3 w-3" />Approximate area{l.distanceKm !== undefined ? ` · ${l.distanceKm} km from you` : ''}. Exact farm address is shared after the order is accepted.</p>
        </div>
      </div>

      <div>
        <div className="card sticky top-24 p-5">
          {user?.role === 'buyer'
            ? (user.status !== 'verified' ? <p>{t('pendingBody')}</p> : l.status !== 'active' ? <p>This listing is not available right now.</p> : <OrderForm l={l} />)
            : (
              <div className="space-y-3 text-center">
                <p>{t('loginToOrder')}</p>
                {!user && <Link to="/login" className="btn-primary w-full">{t('login')}</Link>}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
