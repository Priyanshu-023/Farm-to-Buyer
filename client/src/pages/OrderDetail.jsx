// FR5, FR6, FR9, FR10: negotiation, live status, Stripe payment and rating for one order.
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Check, CreditCard, MapPin, Phone } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, useCrops } from '../lib/auth';
import { kg, rs, timeAgo } from '../lib/format';
import { CropThumb, ErrorBox, PageLoader, StarInput, Stars, StatusBadge, Spinner } from '../components/ui';
import { MapView } from '../components/MapView';

const FLOW = ['placed', 'accepted', 'ready', 'delivered', 'completed'];
const ACTIONS = {
  farmer: {
    placed: ['accept', 'counter', 'reject'], offered: ['accept', 'counter', 'reject'], countered: ['reject'],
    accepted: ['ready', 'cancel'], ready: ['delivered'], delivered: ['mark_paid'], completed: ['mark_paid'],
  },
  buyer: { placed: ['cancel'], offered: ['cancel'], countered: ['accept_counter', 'cancel'], accepted: ['cancel'], delivered: ['complete'] },
};
const STYLE = { accept: 'btn-primary', accept_counter: 'btn-primary', complete: 'btn-primary', ready: 'btn-primary', delivered: 'btn-primary', reject: 'btn-danger', cancel: 'btn-danger' };

const counterSchema = z.object({ pricePerKg: z.coerce.number().positive('Enter a price') });
const disputeSchema = z.object({ reason: z.string().trim().min(5, 'Describe the problem') });
const rateSchema = z.object({ comment: z.string().max(300).optional() });

export default function OrderDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { t } = useTranslation();
  const { name, emoji } = useCrops();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showCounter, setShowCounter] = useState(false);
  const [showDispute, setShowDispute] = useState(false);
  const [stars, setStars] = useState(5);
  const q = useQuery({ queryKey: ['order', id], queryFn: () => api.get(`/orders/${id}`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['order', id] }); qc.invalidateQueries({ queryKey: ['orders'] }); };

  const act = useMutation({
    mutationFn: (body) => api.post(`/orders/${id}/action`, body),
    onSuccess: (_r, body) => { toast.success(t(`act_${body.action}`)); setShowCounter(false); setShowDispute(false); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const pay = useMutation({
    mutationFn: () => api.post('/payments/checkout', { orderId: id }),
    onSuccess: (r) => { window.location.href = r.url; },
    onError: (e) => toast.error(e.message),
  });
  const confirm = useMutation({
    mutationFn: (sessionId) => api.post('/payments/confirm', { sessionId }),
    onSuccess: (r) => { if (r.paid) toast.success('Payment received'); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const rate = useMutation({
    mutationFn: (v) => api.post(`/orders/${id}/rate`, { stars, ...v }),
    onSuccess: () => { toast.success(t('thanksRating')); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const counterForm = useForm({ resolver: zodResolver(counterSchema) });
  const disputeForm = useForm({ resolver: zodResolver(disputeSchema) });
  const rateForm = useForm({ resolver: zodResolver(rateSchema) });

  // Back from Stripe Checkout: verify the session with the server once.
  const confirmed = useRef(false);
  useEffect(() => {
    const sid = params.get('session_id');
    if (params.get('paid') === '1' && sid && !confirmed.current) {
      confirmed.current = true;
      confirm.mutate(sid);
      setParams({}, { replace: true });
    } else if (params.get('paid') === '0') {
      toast('Payment cancelled');
      setParams({}, { replace: true });
    }
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorBox error={q.error} onRetry={q.refetch} />;
  const o = q.data.order;
  const side = o.side;
  const actions = ACTIONS[side]?.[o.status]?.filter((a) => !(a === 'mark_paid' && (o.paymentMethod !== 'cod' || o.paymentStatus === 'paid'))) || [];
  const canPay = side === 'buyer' && o.paymentMethod === 'online' && o.paymentStatus !== 'paid' && ['accepted', 'ready', 'delivered', 'completed'].includes(o.status);
  const myRating = q.data.ratings.find((r) => String(r.rater) === String(user._id));
  const canDispute = side !== 'admin' && ['accepted', 'ready', 'delivered', 'completed'].includes(o.status) && !o.dispute?.status;
  const price = o.agreedPricePerKg || o.counterPricePerKg || o.offerPricePerKg;
  const stepIdx = FLOW.indexOf(['offered', 'countered'].includes(o.status) ? 'placed' : o.status);
  const otherPhone = side === 'farmer' ? o.contact?.buyerPhone : o.contact?.farmerPhone;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5">
        <div className="card flex items-center gap-4 p-5">
          <CropThumb crop={o.crop} photo={o.listing?.photo} size="h-20 w-20" text="text-5xl" />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="display-title text-2xl font-bold">{name(o.crop)}</h1>
              <StatusBadge status={o.status} />
              {o.paymentStatus === 'paid' && <StatusBadge status="paid" />}
            </div>
            <div className="text-soil-700">#{o._id.slice(-6).toUpperCase()} · {timeAgo(o.createdAt)}</div>
          </div>
          <div className="text-right">
            <div className="display-title text-3xl font-bold">{rs(o.total ?? price * o.quantityKg)}</div>
            <div className="text-sm text-soil-700">{kg(o.quantityKg)} × {rs(price)}</div>
          </div>
        </div>

        {!['rejected', 'cancelled'].includes(o.status) && (
          <div className="card p-5">
            <div className="flex items-center">
              {FLOW.map((s, i) => (
                <div key={s} className="flex flex-1 items-center last:flex-none">
                  <div className="flex flex-col items-center gap-1">
                    <span className={`grid h-9 w-9 place-items-center rounded-full border-2 ${i <= stepIdx ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-soil-200 bg-white text-soil-700'}`}>
                      {i < stepIdx || (i === stepIdx && s === 'completed') ? <Check className="h-4 w-4" /> : i + 1}
                    </span>
                    <span className="text-center text-xs font-semibold">{t(`status_${s}`)}</span>
                  </div>
                  {i < FLOW.length - 1 && <div className={`mx-1 mb-5 h-1 flex-1 rounded ${i < stepIdx ? 'bg-leaf-600' : 'bg-soil-200'}`} />}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="card p-5">
          <h2 className="mb-3 font-bold">Price</h2>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><div className="text-soil-700">Farmer asked</div><b>{rs(o.askPricePerKg)}/kg</b></div>
            <div><div className="text-soil-700">Buyer offered</div><b>{rs(o.offerPricePerKg)}/kg</b></div>
            {o.counterPricePerKg && <div><div className="text-soil-700">Counter</div><b>{rs(o.counterPricePerKg)}/kg</b></div>}
            {o.agreedPricePerKg && <div><div className="text-soil-700">Agreed</div><b className="text-leaf-700">{rs(o.agreedPricePerKg)}/kg</b></div>}
            {o.mandiRefAtOrder && <div><div className="text-soil-700">{t('mandiRate')}</div><b>{rs(o.mandiRefAtOrder)}/kg</b></div>}
          </div>
          <div className="mt-3 text-sm text-soil-700">
            {t('paymentMethod')}: <b>{o.paymentMethod === 'online' ? 'Online (Stripe)' : t('cod')}</b> · {t('delivery')}: <b>{t(o.deliveryMode === 'pickup' ? 'pickup' : 'dropoff')}</b>
            {o.payment?.paymentIntentId && <> · <code className="text-xs">{o.payment.paymentIntentId}</code></>}
          </div>
          {o.note && <p className="mt-2 rounded-xl bg-soil-100 p-3 text-sm">“{o.note}”</p>}
        </div>

        {(actions.length > 0 || canPay || canDispute) && (
          <div className="card space-y-3 border-leaf-600 p-5">
            <div className="flex flex-wrap gap-2">
              {canPay && (
                <button className="btn-harvest btn-lg" disabled={pay.isPending || confirm.isPending} onClick={() => pay.mutate()}>
                  {(pay.isPending || confirm.isPending) ? <Spinner className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />}Pay {rs(o.total)} with Stripe
                </button>
              )}
              {actions.map((a) => (
                <button key={a} className={`${STYLE[a] || 'btn-ghost'} btn-lg`} disabled={act.isPending}
                  onClick={() => (a === 'counter' ? setShowCounter(true) : act.mutate({ action: a }))}>
                  {act.isPending && act.variables?.action === a && <Spinner className="h-5 w-5" />}
                  {a === 'accept_counter' ? `${t('act_accept_counter')} ${rs(o.counterPricePerKg)}` : t(`act_${a}`)}
                </button>
              ))}
            </div>
            {showCounter && (
              <form onSubmit={counterForm.handleSubmit((v) => act.mutate({ action: 'counter', ...v }))} className="flex gap-2">
                <input className="input" type="number" step="0.5" placeholder={t('pricePerKg')} defaultValue={o.askPricePerKg} {...counterForm.register('pricePerKg')} />
                <button className="btn-harvest">{t('submit')}</button>
              </form>
            )}
            {canDispute && !showDispute && <button className="text-sm text-chili-500 underline" onClick={() => setShowDispute(true)}>{t('act_dispute')}</button>}
            {showDispute && (
              <form onSubmit={disputeForm.handleSubmit((v) => act.mutate({ action: 'dispute', ...v }))} className="space-y-1">
                <div className="flex gap-2">
                  <input className="input" placeholder="What went wrong?" {...disputeForm.register('reason')} />
                  <button className="btn-danger">{t('submit')}</button>
                </div>
                {disputeForm.formState.errors.reason && <span className="text-xs text-chili-500">{disputeForm.formState.errors.reason.message}</span>}
              </form>
            )}
          </div>
        )}

        {o.dispute?.status && (
          <div className={`card p-4 ${o.dispute.status === 'open' ? 'border-chili-500 bg-red-50' : 'bg-soil-100'}`}>
            <b>Dispute ({o.dispute.status})</b> by {o.dispute.by}: {o.dispute.reason}
            {o.dispute.resolution && <div className="mt-1 text-sm">Admin: {o.dispute.resolution}</div>}
          </div>
        )}

        {o.status === 'completed' && side !== 'admin' && (
          <div className="card p-5">
            {myRating ? (
              <div>{t('thanksRating')} <Stars value={myRating.stars} /> {myRating.comment}</div>
            ) : (
              <form onSubmit={rateForm.handleSubmit((v) => rate.mutate(v))} className="space-y-3">
                <h2 className="font-bold">{t('rateThis')}</h2>
                <StarInput value={stars} onChange={setStars} />
                <input className="input" placeholder="Comment (optional)" {...rateForm.register('comment')} />
                <button className="btn-primary" disabled={rate.isPending}>{t('submit')}</button>
              </form>
            )}
          </div>
        )}
      </div>

      <div className="space-y-5">
        <div className="card p-5">
          <h2 className="mb-3 font-bold">{t('contact')}</h2>
          <div className="space-y-2 text-sm">
            <div>👨‍🌾 <b>{o.farmer?.name}</b> <Stars value={o.farmer?.ratingAvg} /></div>
            <div>🏪 <b>{o.buyer?.businessName || o.buyer?.name}</b> <Stars value={o.buyer?.ratingAvg} /></div>
          </div>
          {o.contact ? (
            <div className="mt-4 space-y-2 text-sm">
              {side !== 'admin' && <a href={`tel:+91${otherPhone}`} className="btn-ghost w-full"><Phone className="h-4 w-4" /> +91 {otherPhone}</a>}
              <p className="flex gap-1"><MapPin className="h-4 w-4 shrink-0 text-harvest-600" />Farm: {o.contact.farmAddress}</p>
              <p className="flex gap-1"><MapPin className="h-4 w-4 shrink-0 text-leaf-600" />Buyer: {o.contact.buyerAddress}</p>
              {o.contact.farmLocation && (
                <>
                  <div className="overflow-hidden rounded-xl"><MapView center={o.contact.farmLocation.coordinates} height="h-48" zoom={13} markers={[{ id: 'f', coords: o.contact.farmLocation.coordinates, emoji: emoji(o.crop) }]} /></div>
                  <a className="text-leaf-700 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${o.contact.farmLocation.coordinates[1]},${o.contact.farmLocation.coordinates[0]}`}>Get directions</a>
                </>
              )}
            </div>
          ) : <p className="mt-3 rounded-xl bg-soil-100 p-3 text-sm">🔒 {t('contactHidden')}</p>}
        </div>

        <div className="card p-5">
          <h2 className="mb-3 font-bold">{t('orderTimeline')}</h2>
          <ol className="relative space-y-4 border-l-2 border-leaf-100 pl-5">
            {[...o.history].reverse().map((h, i) => (
              <li key={i} className="relative">
                <span className="absolute top-1 -left-[27px] h-3 w-3 rounded-full border-2 border-white bg-leaf-600" />
                <div className="flex items-center gap-2"><StatusBadge status={h.status} />{h.price ? <span className="text-sm">{rs(h.price)}/kg</span> : null}</div>
                <div className="text-xs text-soil-700">by {h.by} · {timeAgo(h.at)}{h.note ? ` · ${h.note}` : ''}</div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
