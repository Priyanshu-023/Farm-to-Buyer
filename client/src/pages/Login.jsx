import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { LocateFixed } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Field, Spinner } from '../components/ui';
import { LocationPicker, useGeolocate } from '../components/MapView';

const homeFor = (role) => (role === 'farmer' ? '/farmer' : role === 'buyer' ? '/browse' : '/admin');
const phoneSchema = z.object({ phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number') });
const otpSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'OTP is 6 digits') });
const registerSchema = z.object({
  role: z.enum(['farmer', 'buyer'], { message: 'Choose farmer or buyer' }),
  name: z.string().trim().min(2, 'Enter your name'),
  businessName: z.string().trim().max(80).optional(),
  village: z.string().trim().max(60).optional(),
  district: z.string().min(1),
  address: z.string().trim().max(200).optional(),
  coords: z.array(z.number()).length(2, 'Tap the map to set your location'),
});

function Register({ registrationToken }) {
  const { t, i18n } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const { register, handleSubmit, control, watch, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: undefined, name: '', businessName: '', village: '', district: 'Gautam Buddh Nagar', address: '', coords: [] },
  });
  const role = watch('role');
  const geolocate = useGeolocate((c) => setValue('coords', c, { shouldValidate: true }), (m) => toast.error(m));
  const m = useMutation({
    mutationFn: ({ coords, ...v }) => api.post('/auth/register', { ...v, registrationToken, lng: coords[0], lat: coords[1], language: i18n.language }),
    onSuccess: (r) => { login(r.token, r.user); toast.success('Account created'); navigate(homeFor(r.user.role)); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <form onSubmit={handleSubmit((v) => m.mutate(v))} className="mx-auto max-w-2xl space-y-5">
      <h1 className="display-title text-3xl font-bold">{t('register')}</h1>
      <div>
        <span className="label">{t('iAm')}</span>
        <div className="grid gap-3 sm:grid-cols-2">
          {[['farmer', '👨‍🌾', t('farmerDesc')], ['buyer', '🏪', t('buyerDesc')]].map(([r, icon, desc]) => (
            <button type="button" key={r} onClick={() => setValue('role', r, { shouldValidate: true })}
              className={`card p-5 text-left transition ${role === r ? 'border-leaf-600 ring-4 ring-leaf-100' : ''}`}>
              <div className="text-4xl">{icon}</div>
              <div className="mt-2 text-lg font-bold">{t(r)}</div>
              <div className="text-sm text-soil-700">{desc}</div>
            </button>
          ))}
        </div>
        {errors.role && <p className="mt-1 text-sm text-chili-500">{errors.role.message}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('fullName')} error={errors.name?.message}><input className="input" {...register('name')} /></Field>
        {role === 'buyer'
          ? <Field label={t('businessName')}><input className="input" {...register('businessName')} placeholder="e.g. Sharma Kirana Store" /></Field>
          : <Field label={t('village')}><input className="input" {...register('village')} /></Field>}
        <Field label={t('district')}>
          <select className="input" {...register('district')}>
            <option>Gautam Buddh Nagar</option><option>Ghaziabad</option><option>Bulandshahr</option><option>Hapur</option><option>Meerut</option><option>Other</option>
          </select>
        </Field>
        <Field label={t('address')}><input className="input" {...register('address')} /></Field>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="label mb-0">{t('location')}</span>
          <button type="button" onClick={geolocate} className="btn-ghost py-1.5 text-sm"><LocateFixed className="h-4 w-4" /> {t('useMyLocation')}</button>
        </div>
        <Controller control={control} name="coords" render={({ field }) => (
          <>
            <div className="card overflow-hidden p-1"><LocationPicker value={field.value?.length ? field.value : null} onChange={(c) => field.onChange(c)} /></div>
            <p className={`mt-1 text-xs ${errors.coords ? 'text-chili-500' : 'text-soil-700'}`}>{field.value?.length ? `📍 ${field.value[1]}, ${field.value[0]}` : errors.coords?.message || t('tapMap')}</p>
          </>
        )} />
      </div>
      <button className="btn-primary btn-lg w-full" disabled={m.isPending}>{m.isPending && <Spinner className="h-5 w-5 text-white" />}{t('createAccount')}</button>
    </form>
  );
}

export default function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [regToken, setRegToken] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!cooldown) return undefined;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const phoneForm = useForm({ resolver: zodResolver(phoneSchema), defaultValues: { phone: '' } });
  const otpForm = useForm({ resolver: zodResolver(otpSchema), defaultValues: { code: '' } });

  const send = useMutation({
    mutationFn: (p) => api.post('/auth/otp/request', { phone: p }),
    onSuccess: (_r, p) => { setPhone(p); setCooldown(45); toast.success(`OTP sent to +91 ${p}`); },
    onError: (e) => toast.error(e.message),
  });
  const verify = useMutation({
    mutationFn: ({ code }) => api.post('/auth/otp/verify', { phone, code }),
    onSuccess: (r) => {
      if (r.isNew) return setRegToken(r.registrationToken);
      login(r.token, r.user);
      toast.success(`Namaste, ${r.user.name}!`);
      return navigate(homeFor(r.user.role));
    },
    onError: (e) => toast.error(e.message),
  });

  if (regToken) return <Register registrationToken={regToken} />;

  return (
    <div className="mx-auto max-w-md">
      <div className="card p-6">
        <h1 className="display-title text-3xl font-bold">{t('login')}</h1>
        <p className="mt-1 text-sm text-soil-700">Farmers and buyers log in with their mobile number. No password needed.</p>
        {!phone ? (
          <form onSubmit={phoneForm.handleSubmit((v) => send.mutate(v.phone))} className="mt-6 space-y-4">
            <Field label={t('phone')} error={phoneForm.formState.errors.phone?.message}>
              <div className="flex">
                <span className="grid place-items-center rounded-l-xl border border-r-0 border-soil-200 bg-soil-100 px-3 font-semibold">+91</span>
                <input className="input rounded-l-none text-lg tracking-wider" inputMode="numeric" maxLength={10} autoComplete="tel-national" placeholder="98XXXXXXXX"
                  {...phoneForm.register('phone', { setValueAs: (v) => v.replace(/\D/g, '') })} />
              </div>
            </Field>
            <button className="btn-primary btn-lg w-full" disabled={send.isPending}>{send.isPending && <Spinner className="h-5 w-5 text-white" />}{t('sendOtp')}</button>
          </form>
        ) : (
          <form onSubmit={otpForm.handleSubmit((v) => verify.mutate(v))} className="mt-6 space-y-4">
            <p className="text-sm text-soil-700">SMS sent to <b>+91 {phone}</b></p>
            <Field label={t('enterOtp')} error={otpForm.formState.errors.code?.message}>
              <input className="input text-center text-2xl tracking-[0.5em]" inputMode="numeric" maxLength={6} autoComplete="one-time-code" autoFocus
                {...otpForm.register('code', { setValueAs: (v) => v.replace(/\D/g, '') })} />
            </Field>
            <button className="btn-primary btn-lg w-full" disabled={verify.isPending}>{verify.isPending && <Spinner className="h-5 w-5 text-white" />}{t('verify')}</button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-leaf-700" onClick={() => { setPhone(''); otpForm.reset(); }}>{t('changeNumber')}</button>
              <button type="button" className="text-leaf-700 disabled:text-soil-700/50" disabled={cooldown > 0 || send.isPending} onClick={() => send.mutate(phone)}>
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
