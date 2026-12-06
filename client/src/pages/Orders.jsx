import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useAuth, useCrops } from '../lib/auth';
import { kg, rs, timeAgo } from '../lib/format';
import { CropThumb, Empty, PageLoader, StatusBadge } from '../components/ui';

const PAST = ['completed', 'rejected', 'cancelled'];

export default function Orders() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { name } = useCrops();
  const [tab, setTab] = useState('active');
  const q = useQuery({ queryKey: ['orders'], queryFn: () => api.get('/orders').then((r) => r.orders) });
  if (q.isLoading) return <PageLoader />;
  const orders = q.data || [];
  const shown = orders.filter((o) => (tab === 'active' ? !PAST.includes(o.status) : PAST.includes(o.status)));
  return (
    <div className="space-y-4">
      <h1 className="display-title text-3xl font-bold">{t('orders')}</h1>
      <div className="flex gap-2">
        {['active', 'past'].map((k) => (
          <button key={k} className={`chip ${tab === k ? 'chip-active' : ''}`} onClick={() => setTab(k)}>
            {t(k === 'active' ? 'activeOrders' : 'pastOrders')} ({orders.filter((o) => (k === 'active' ? !PAST.includes(o.status) : PAST.includes(o.status))).length})
          </button>
        ))}
      </div>
      {shown.length === 0 ? <Empty icon="🧾" title={t('noOrders')} /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {shown.map((o) => {
            const other = user.role === 'farmer' ? o.buyer?.businessName || o.buyer?.name : user.role === 'buyer' ? o.farmer?.name : `${o.farmer?.name} → ${o.buyer?.businessName || o.buyer?.name}`;
            const price = o.agreedPricePerKg || o.counterPricePerKg || o.offerPricePerKg;
            return (
              <Link key={o._id} to={`/orders/${o._id}`} className="card flex items-center gap-4 p-4 hover:border-leaf-500">
                <CropThumb crop={o.crop} photo={o.listing?.photo} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>{name(o.crop)}</b><StatusBadge status={o.status} />
                    {o.paymentStatus === 'paid' && <StatusBadge status="paid" />}
                    {o.dispute?.status === 'open' && <StatusBadge status="disputed" />}
                  </div>
                  <div className="truncate text-sm text-soil-700">{other}</div>
                  <div className="text-sm">{kg(o.quantityKg)} × {rs(price)} = <b>{rs(o.total ?? price * o.quantityKg)}</b></div>
                </div>
                <span className="text-xs text-soil-700">{timeAgo(o.updatedAt)}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
