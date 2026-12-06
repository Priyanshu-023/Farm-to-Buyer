// FR2 + FR13: admin dashboard: verification, disputes, platform and pilot metrics.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { useCrops } from '../lib/auth';
import { kg, rs, timeAgo } from '../lib/format';
import { Empty, PageLoader, Spinner, StatCard, StatusBadge } from '../components/ui';

export default function Admin() {
  const { t } = useTranslation();
  const { name } = useCrops();
  const qc = useQueryClient();
  const [resolution, setResolution] = useState({});
  const [tab, setTab] = useState('users');
  const statsQ = useQuery({ queryKey: ['admin', 'stats'], queryFn: () => api.get('/admin/stats'), refetchInterval: 30_000 });
  const pendingQ = useQuery({ queryKey: ['admin', 'users', 'pending'], queryFn: () => api.get('/admin/users', { status: 'pending' }).then((r) => r.users) });
  const usersQ = useQuery({ queryKey: ['admin', 'users'], queryFn: () => api.get('/admin/users').then((r) => r.users) });
  const disputesQ = useQuery({ queryKey: ['admin', 'disputes'], queryFn: () => api.get('/admin/disputes').then((r) => r.orders) });
  const ordersQ = useQuery({ queryKey: ['orders'], queryFn: () => api.get('/orders').then((r) => r.orders) });
  const s = statsQ.data;
  const pending = pendingQ.data || [];
  const users = usersQ.data || [];
  const disputes = disputesQ.data || [];
  const orders = ordersQ.data || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });

  const statusM = useMutation({
    mutationFn: ({ id, status }) => api.post(`/admin/users/${id}/status`, { status }),
    onSuccess: (_r, v) => { toast.success(`User ${v.status}`); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const setStatus = (id, status) => statusM.mutate({ id, status });
  const resolveM = useMutation({
    mutationFn: (id) => api.post(`/admin/orders/${id}/resolve`, { resolution: resolution[id] || '' }),
    onSuccess: () => { toast.success('Resolved'); refresh(); qc.invalidateQueries({ queryKey: ['orders'] }); },
    onError: (e) => toast.error(e.message),
  });
  const resolve = (id) => resolveM.mutate(id);
  const syncM = useMutation({
    mutationFn: () => api.post('/admin/mandi/sync'),
    onSuccess: (r) => { toast.success(r.skipped ? 'DATA_GOV_IN_API_KEY is not set' : 'Mandi prices synced'); qc.invalidateQueries({ queryKey: ['mandi'] }); },
    onError: (e) => toast.error(e.message),
  });

  if (!s) return <PageLoader />;
  const o = s.outcomes;
  return (
    <div className="space-y-8">
      <h1 className="display-title text-3xl font-bold">{t('dashboard')}</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard accent label={t('tradeValue')} value={rs(s.tradeValue)} sub={`${t('kgTraded')}: ${kg(s.kgTraded)}`} />
        <StatCard label={t('users')} value={s.users.total} sub={`${s.users.byRole.farmer || 0} farmers · ${s.users.byRole.buyer || 0} buyers`} />
        <StatCard label={t('activeListings')} value={s.listings.byStatus.active || 0} sub={`${s.listings.total} total`} />
        <StatCard label={t('orders')} value={s.orders.total} sub={`${s.orders.byStatus.completed || 0} completed · ${s.orders.disputesOpen} disputes`} />
      </div>

      <section>
        <h2 className="mb-3 text-xl font-bold">{t('outcomes')}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t('premium')} value={o.avgPremiumVsMandiPct === null ? '—' : `${o.avgPremiumVsMandiPct > 0 ? '+' : ''}${o.avgPremiumVsMandiPct}%`} sub="Target: ≥ +15% (SDG 2.3)" />
          <StatCard label={t('timeToSale')} value={o.medianHoursListingToAccept === null ? '—' : `${o.medianHoursListingToAccept} h`} sub="Target: < 24 h (SDG 12.3)" />
          <StatCard label={t('unsold')} value={o.expiredUnsoldPct === null ? '—' : `${o.expiredUnsoldPct}%`} sub="Target: < 10%" />
          <StatCard label="Active traders" value={`${o.activeFarmers} / ${o.activeBuyers}`} sub="farmers / buyers with orders" />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold">{t('pendingUsers')} ({pending.length})</h2>
        {pending.length === 0 ? <Empty icon="✅" title="All caught up" /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {pending.map((u) => (
              <div key={u._id} className="card p-4">
                <div className="flex items-center gap-2"><b>{u.name}</b><span className="chip py-0.5">{t(u.role)}</span></div>
                <div className="text-sm text-soil-700">{u.businessName || u.village} · {u.district} · +91 {u.phone}</div>
                <div className="text-xs text-soil-700">{u.address} · joined {timeAgo(u.createdAt)}</div>
                <div className="mt-3 flex gap-2">
                  <button className="btn-primary py-1.5" onClick={() => setStatus(u._id, 'verified')}>{t('approve')}</button>
                  <button className="btn-danger py-1.5" onClick={() => setStatus(u._id, 'rejected')}>{t('rejectUser')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {disputes.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">{t('disputes')} ({disputes.length})</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {disputes.map((d) => (
              <div key={d._id} className="card border-chili-500 p-4">
                <Link to={`/orders/${d._id}`} className="font-bold underline">{name(d.crop)} · #{d._id.slice(-6).toUpperCase()}</Link>
                <p className="text-sm">By {d.dispute.by}: {d.dispute.reason}</p>
                <div className="mt-2 flex gap-2">
                  <input className="input py-2" placeholder="Resolution note" value={resolution[d._id] || ''} onChange={(e) => setResolution({ ...resolution, [d._id]: e.target.value })} />
                  <button className="btn-primary" onClick={() => resolve(d._id)}>{t('resolve')}</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex gap-2">
          {['users', 'orders'].map((k) => <button key={k} className={`chip ${tab === k ? 'chip-active' : ''}`} onClick={() => setTab(k)}>{t(k)}</button>)}
        </div>
        <div className="card overflow-x-auto">
          {tab === 'users' ? (
            <table className="w-full text-sm">
              <thead className="bg-soil-100 text-left"><tr><th className="p-3">Name</th><th>Role</th><th>Area</th><th>Phone</th><th>Status</th><th /></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id} className="border-t border-soil-100">
                    <td className="p-3 font-semibold">{u.name}<div className="text-xs font-normal text-soil-700">{u.businessName}</div></td>
                    <td>{t(u.role)}</td><td>{u.village || u.district}</td><td>{u.phone}</td><td><StatusBadge status={u.status} /></td>
                    <td className="pr-3 text-right">{u.role !== 'admin' && u.status === 'verified' && <button className="text-xs text-chili-500" onClick={() => setStatus(u._id, 'blocked')}>{t('block')}</button>}
                      {u.role !== 'admin' && ['blocked', 'rejected'].includes(u.status) && <button className="text-xs text-leaf-700" onClick={() => setStatus(u._id, 'verified')}>{t('approve')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-soil-100 text-left"><tr><th className="p-3">Order</th><th>Farmer → Buyer</th><th>Qty</th><th>Value</th><th>Status</th></tr></thead>
              <tbody>
                {orders.map((x) => (
                  <tr key={x._id} className="border-t border-soil-100">
                    <td className="p-3"><Link className="font-semibold underline" to={`/orders/${x._id}`}>{name(x.crop)}</Link><div className="text-xs text-soil-700">{timeAgo(x.updatedAt)}</div></td>
                    <td>{x.farmer?.name} → {x.buyer?.businessName || x.buyer?.name}</td><td>{kg(x.quantityKg)}</td><td>{rs(x.total)}</td><td><StatusBadge status={x.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
