import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, useCrops } from '../lib/auth';
import { kg, rs, timeAgo } from '../lib/format';
import { CropThumb, Empty, PageLoader, StatCard, Stars, StatusBadge } from '../components/ui';

export default function FarmerHome() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { name } = useCrops();
  const orders = useQuery({ queryKey: ['orders'], queryFn: () => api.get('/orders').then((r) => r.orders) });
  const listings = useQuery({ queryKey: ['listings', 'mine'], queryFn: () => api.get('/listings/mine').then((r) => r.listings) });
  const demands = useQuery({ queryKey: ['demands', 'nearby'], queryFn: () => api.get('/demands/nearby').then((r) => r.demands) });

  if (orders.isLoading || listings.isLoading || demands.isLoading) return <PageLoader />;
  const data = { orders: orders.data || [], listings: listings.data || [], demands: demands.data || [] };
  const needAction = data.orders.filter((o) => ['placed', 'offered', 'accepted', 'ready'].includes(o.status));
  const completed = data.orders.filter((o) => o.status === 'completed');
  const active = data.listings.filter((l) => l.status === 'active');

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-soil-700">Namaste,</p>
          <h1 className="display-title text-3xl font-bold">{user.name} 🙏</h1>
        </div>
        <Link to="/farmer/new" className="btn-harvest btn-lg"><Plus className="h-5 w-5" /> {t('newListing')}</Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard accent label={t('earnings')} value={rs(completed.reduce((s, o) => s + (o.total || 0), 0))} sub={`${completed.length} ${t('orders')}`} />
        <StatCard label={t('todaysOrders')} value={needAction.length} />
        <StatCard label={t('activeListings')} value={active.length} />
        <StatCard label={t('rating')} value={<Stars value={user.ratingAvg} count={user.ratingCount} size="h-6 w-6" />} />
      </div>

      <section>
        <h2 className="mb-3 text-xl font-bold">{t('todaysOrders')}</h2>
        {needAction.length === 0 ? <Empty title={t('noOrders')} /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {needAction.map((o) => (
              <Link key={o._id} to={`/orders/${o._id}`} className="card flex items-center gap-4 p-4 hover:border-leaf-500">
                <CropThumb crop={o.crop} photo={o.listing?.photo} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="font-bold">{name(o.crop)}</span><StatusBadge status={o.status} /></div>
                  <div className="truncate text-sm text-soil-700">{o.buyer?.businessName || o.buyer?.name}</div>
                  <div className="text-sm">{kg(o.quantityKg)} · {rs(o.counterPricePerKg || o.offerPricePerKg)}/kg</div>
                </div>
                <span className="text-xs text-soil-700">{timeAgo(o.updatedAt)}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {data.demands.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-bold">{t('nearbyDemands')}</h2>
            <Link to="/farmer/demands" className="text-sm font-semibold text-leaf-700">View all →</Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {data.demands.slice(0, 2).map((d) => (
              <Link key={d._id} to="/farmer/demands" className="card flex items-center gap-4 border-dashed border-harvest-500 p-4">
                <CropThumb crop={d.crop} />
                <div>
                  <div className="font-bold">{kg(d.quantityKg)} {name(d.crop)}</div>
                  <div className="text-sm text-soil-700">{d.buyer?.businessName} · {d.distanceKm} {t('km')}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold">{t('activeListings')}</h2>
          <Link to="/farmer/listings" className="text-sm font-semibold text-leaf-700">{t('listings')} →</Link>
        </div>
        {active.length === 0 ? <Empty title="No active listings" /> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {active.slice(0, 6).map((l) => (
              <div key={l._id} className="card flex gap-3 p-3">
                <CropThumb crop={l.crop} photo={l.photos?.[0]?.url} />
                <div>
                  <div className="font-bold">{name(l.crop)}</div>
                  <div className="text-sm">{rs(l.pricePerKg)}/kg · {kg(l.quantityAvailable)} {t('available')}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
