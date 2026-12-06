import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, MapPin, IndianRupee, Truck, Sprout } from 'lucide-react';
import { api } from '../lib/api';
import { useCrops } from '../lib/auth';
import { rs } from '../lib/format';

export default function Landing() {
  const { t } = useTranslation();
  const { name, emoji } = useCrops();
  const { data } = useQuery({ queryKey: ['mandi'], queryFn: () => api.get('/mandi') });
  const prices = data?.prices || [];

  const steps = [
    { icon: Sprout, text: t('step1') },
    { icon: MapPin, text: t('step2') },
    { icon: IndianRupee, text: t('step3') },
    { icon: Truck, text: t('step4') },
  ];

  return (
    <div className="space-y-12">
      <section className="furrows relative overflow-hidden rounded-3xl border border-soil-200 bg-gradient-to-br from-leaf-50 via-soil-50 to-harvest-400/20 px-6 py-12 md:px-12 md:py-16">
        <div className="max-w-2xl">
          <span className="chip border-leaf-600/30 text-leaf-700">🌾 {t('tagline')}</span>
          <h1 className="display-title mt-5 text-4xl leading-tight font-bold text-leaf-900 md:text-6xl">{t('heroTitle')}</h1>
          <p className="mt-5 text-lg text-soil-700">{t('heroSub')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/login" className="btn-primary btn-lg">{t('getStarted')} <ArrowRight className="h-5 w-5" /></Link>
            <Link to="/browse" className="btn-ghost btn-lg">{t('browseProduce')}</Link>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-6 -bottom-6 hidden text-[180px] leading-none opacity-90 md:block">🧺</div>
      </section>

      <section>
        <h2 className="display-title text-2xl font-bold">{t('howItWorks')}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ icon: Icon, text }, i) => (
            <div key={text} className="card p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-leaf-600 text-white"><Icon className="h-5 w-5" /></span>
                <span className="display-title text-3xl font-bold text-soil-200">0{i + 1}</span>
              </div>
              <p className="mt-3 font-semibold">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {prices.length > 0 && (
        <section>
          <div className="flex items-end justify-between">
            <h2 className="display-title text-2xl font-bold">{t('mandi')}</h2>
            <Link to="/mandi" className="text-sm font-semibold text-leaf-700">View all →</Link>
          </div>
          <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
            {prices.slice(0, 10).map((p) => (
              <div key={p.crop} className="card min-w-36 p-4">
                <div className="text-2xl">{emoji(p.crop)}</div>
                <div className="mt-1 font-semibold">{name(p.crop)}</div>
                <div className="display-title text-xl font-bold text-leaf-700">{rs(p.modalPrice)}<span className="text-sm font-normal text-soil-700">/kg</span></div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-soil-700">{t('referenceOnly')} · {prices[0]?.source}</p>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ['33%', 'Farmer’s share of the consumer price for tomato today (RBI 2024)'],
          ['25 km', 'Search radius: buyers only see farms within reach'],
          ['₹0', 'No commission agents, no warehouses. Pay on delivery by default'],
        ].map(([n, s]) => (
          <div key={n} className="card p-6">
            <div className="display-title text-4xl font-bold text-harvest-600">{n}</div>
            <p className="mt-2 text-soil-700">{s}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
