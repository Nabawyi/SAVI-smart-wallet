import { IntegrationSettingsPanel } from './IntegrationSettings';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Grid2X2, KeyRound, Link2, Package, Plus, QrCode, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import type { AdminWallet, WalletPage, WalletStats } from '../../shared/wallets';
import type { OrderCounts } from '../../shared/orders';
import { walletIdPattern } from '../../shared/wallets';
import { adminRequest, ApiClientError } from '../auth/apiClient';
import { cardUrl, qrEnvironment, walletLookup } from '../config/qr';
import { AdminStatus, CopyButton, Modal, QrPreview, useAdminResource, WalletTable } from './ui';

const moreMetrics = ['unactivated', 'personal', 'lost', 'disabled', 'pinsIssued'] as const;

export function AdminOverviewPage() {
  const { t, i18n } = useTranslation();
  const stats = useAdminResource<WalletStats>('/api/admin/stats');
  const orders = useAdminResource<OrderCounts>('/api/admin/orders/summary');
  const recent = useAdminResource<WalletPage>('/api/admin/wallets?limit=5');
  const format = new Intl.NumberFormat(i18n.resolvedLanguage);
  const metrics = [
    { label: 'admin.metrics.total', count: stats.data?.total, icon: Grid2X2, to: '/admin/wallets' },
    { label: 'admin.metrics.activated', count: stats.data?.activated, icon: ShieldCheck, to: '/admin/wallets?view=activated' },
    { label: 'orders.counts.awaitingDelivery', count: orders.data?.awaitingDelivery, icon: Package, to: '/admin/activation?state=awaitingDelivery' },
    { label: 'orders.counts.awaitingPin', count: orders.data?.awaitingPin, icon: KeyRound, to: '/admin/activation?state=awaitingPin' },
  ] as const;
  return <>
    <div className="admin-page-heading"><h1>{t('admin.overview')}</h1></div>
    <div className="admin-metrics">
      {metrics.map(({ label, count, icon: Icon, to }) => <Link to={to} className="admin-panel admin-metric" key={label}>
        <Icon size={20} aria-hidden="true" />
        <h2>{t(label)}</h2>
        <strong>{count === undefined ? '—' : format.format(count)}</strong>
      </Link>)}
    </div>
    {stats.error && <AdminStatus error={stats.error} retry={stats.refresh} />}
    {orders.error && <AdminStatus error={orders.error} retry={orders.refresh} />}
    {!stats.data && !orders.data && !stats.error && !orders.error && <span className="sr-only" role="status">{t('auth.working')}</span>}
    <div className="admin-overview-grid">
      <section className="admin-panel">
        <h2>{t('admin.attention')}</h2>
        <div className="admin-queue">
          {([
            { key: 'orders.states.awaitingPin', to: '/admin/activation?state=awaitingPin', count: orders.data?.awaitingPin },
            { key: 'orders.states.issued', to: '/admin/activation?state=issued', count: undefined },
            { key: 'orders.counts.awaitingDelivery', to: '/admin/activation?state=awaitingDelivery', count: orders.data?.awaitingDelivery },
            { key: 'admin.metrics.disabled', to: '/admin/wallets?view=disabled', count: stats.data?.disabled },
          ] as const).map(({ key, to, count }) => <Link key={key} to={to}>
            <span>{t(key)}</span>
            {count !== undefined && <strong>{format.format(count)}</strong>}
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>)}
        </div>
      </section>
      <section className="admin-panel">
        <h2>{t('admin.quickActions')}</h2>
        <div className="admin-queue">
          <Link to="/admin/orders?action=new"><Plus size={19} aria-hidden="true" /><span>{t('orders.create')}</span><ArrowUpRight size={16} aria-hidden="true" /></Link>
          <Link to="/admin/generate"><QrCode size={19} aria-hidden="true" /><span>{t('admin.generate')}</span><ArrowUpRight size={16} aria-hidden="true" /></Link>
          <Link to="/admin/orders?action=link"><Link2 size={19} aria-hidden="true" /><span>{t('orders.link')}</span><ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
      </section>
    </div>
    <section className="admin-panel admin-list">
      <h2 className="admin-list-heading">{t('admin.recent')}</h2>
      {recent.data ? <WalletTable wallets={recent.data.wallets} /> : <AdminStatus error={recent.error} retry={recent.refresh} />}
    </section>
    {stats.data && <details className="admin-panel admin-disclosure">
      <summary>{t('admin.moreMetrics')}</summary>
      <dl className="admin-details">{moreMetrics.map(metric => <div key={metric}>
        <dt>{t(`admin.metrics.${metric}`)}</dt>
        <dd>{format.format(metric === 'personal' ? stats.data!.personal ?? Math.max(0, stats.data!.total - stats.data!.lost) : stats.data![metric])}</dd>
      </div>)}</dl>
      {orders.data && <dl className="admin-details">{(['sent', 'activated'] as const).map(metric => <div key={metric}>
        <dt>{t(`orders.counts.${metric}`)}</dt><dd>{format.format(orders.data![metric])}</dd>
      </div>)}</dl>}
    </details>}
  </>;
}

const filters = {
  batchId: [],
  lifecycleStatus: ['unactivated', 'activated'],
  mode: ['personal', 'lost'],
  isEnabled: ['enabled', 'disabled'],
  pinStatus: ['notIssued', 'issued', 'consumed'],
} as const;
type Filter = '' | keyof typeof filters;

export function AdminWalletsPage() {
  const { search } = useLocation();
  return <WalletWorkspace key={search} view={new URLSearchParams(search).get('view')} />;
}

function WalletWorkspace({ view }: { view: string | null }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>(view === 'disabled' ? 'isEnabled' : view === 'activated' ? 'lifecycleStatus' : '');
  const [value, setValue] = useState(view === 'disabled' || view === 'activated' ? view : '');
  const [query, setQuery] = useState(view === 'disabled' ? 'filter=isEnabled&value=false' : view === 'activated' ? 'filter=lifecycleStatus&value=activated' : '');
  const [invalid, setInvalid] = useState(false);
  const [cursors, setCursors] = useState<string[]>([]);
  const params = new URLSearchParams(query);
  const cursor = cursors.at(-1);
  if (cursor) params.set('cursor', cursor);
  const wallets = useAdminResource<WalletPage>(`/api/admin/wallets?${params}`);
  return <>
    <div className="admin-page-heading"><h1>{t('admin.wallets')}</h1></div>
    <section className="admin-panel">
      <form className="admin-filter" onSubmit={(event) => {
        event.preventDefault();
        const next = new URLSearchParams();
        if (search.trim()) {
          const id = walletLookup(search);
          if (!id) { setInvalid(true); return; }
          next.set('id', id);
        } else if (filter) {
          const input = value.trim();
          if (!input || (filter === 'batchId' && !walletIdPattern.test(input))) { setInvalid(true); return; }
          next.set('filter', filter);
          next.set('value', filter === 'isEnabled' ? String(input === 'enabled') : input);
        }
        setInvalid(false);
        setQuery(next.toString());
        setCursors([]);
      }}>
        <label className="field"><span>{t('admin.lookup')}</span><input dir="ltr" value={search} maxLength={2048} onChange={(event) => {
          setSearch(event.currentTarget.value);
          setInvalid(false);
        }} /></label>
        <label className="field"><span>{t('admin.filterBy')}</span><select value={filter} disabled={Boolean(search.trim())}
          onChange={(event) => { setFilter(event.currentTarget.value as Filter); setValue(''); setInvalid(false); }}>
          <option value="">{t('admin.all')}</option>
          {(Object.keys(filters) as (keyof typeof filters)[]).map((key) => <option key={key} value={key}>{t(`admin.filters.${key}`)}</option>)}
        </select></label>
        {filter === 'batchId' ? <label className="field"><span>{t('admin.batchId')}</span>
          <input dir="ltr" maxLength={22} disabled={Boolean(search.trim())} value={value} onChange={(event) => setValue(event.currentTarget.value)} />
        </label> : filter && <label className="field"><span>{t('admin.filterValue')}</span>
          <select value={value} disabled={Boolean(search.trim())} onChange={(event) => setValue(event.currentTarget.value)}>
            <option value="">{t('admin.choose')}</option>
            {filters[filter].map((item) => <option key={item} value={item}>{t(`admin.${item}`)}</option>)}
          </select>
        </label>}
        <div className="admin-actions">
          <button className="button button-primary" type="submit">{t('admin.apply')}</button>
          <button className="button button-outline" type="button" onClick={() => {
            setSearch(''); setFilter(''); setValue(''); setQuery(''); setCursors([]); setInvalid(false);
          }}>{t('admin.clear')}</button>
        </div>
      </form>
      {invalid && <p role="alert">{t('admin.invalidLookup')}</p>}
    </section>
    <section className="admin-panel admin-list">
      {wallets.data ? <>
        <WalletTable wallets={wallets.data.wallets} />
        <nav className="admin-actions admin-pagination" aria-label={t('admin.pagination')}>
          <button disabled={!cursors.length} className="button button-outline" onClick={() => setCursors(cursors.slice(0, -1))}>{t('admin.previous')}</button>
          <button disabled={!wallets.data.nextCursor} className="button button-outline" onClick={() => {
            if (wallets.data?.nextCursor) setCursors([...cursors, wallets.data.nextCursor]);
          }}>{t('admin.next')}</button>
        </nav>
      </> : <div className="admin-list-status"><AdminStatus error={wallets.error} retry={wallets.refresh} /></div>}
    </section>
  </>;
}

export function AdminSettingsPage() {
  const { t } = useTranslation();
  const environment = qrEnvironment();
  return <>
    <h1>{t('admin.settings')}</h1>
    <IntegrationSettingsPanel />
    <div className="admin-panel">
      <dl className="admin-details">
        <div><dt>{t('admin.environmentLabel')}</dt><dd>{t(`admin.environment.${environment.key}`)}</dd></div>
        <div><dt>{t('admin.qrOrigin')}</dt><dd>{environment.base ? <bdi dir="ltr">{environment.base}</bdi> : '—'}</dd></div>
      </dl>
      <p>{t('admin.settingsNotice')}</p>
    </div>
  </>;
}

export function AdminWalletDetailsRoute() {
  const { id = '' } = useParams();
  return walletIdPattern.test(id) ? <AdminWalletDetails id={id} key={id} /> : <AdminStatus error="NOT_FOUND" />;
}

type Operation = 'generate-pin' | 'regenerate-pin' | 'availability';
type OperationError = 'rateLimited' | 'availabilityFailed' | 'issuanceUncertain' | 'statusUnknown';

function AdminWalletDetails({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const path = `/api/admin/wallets/${id}`;
  const resource = useAdminResource<AdminWallet>(path);
  const [updated, setUpdated] = useState<AdminWallet>();
  const [pending, setPending] = useState(false);
  const [checked, setChecked] = useState(true);
  const [confirm, setConfirm] = useState<Operation | null>(null);
  const [pin, setPin] = useState('');
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<OperationError | ''>('');
  const operation = useRef<AbortController | null>(null);
  useEffect(() => {
    const clear = () => setPin('');
    window.addEventListener('pagehide', clear);
    return () => {
      operation.current?.abort();
      window.removeEventListener('pagehide', clear);
    };
  }, []);

  const wallet = updated ?? resource.data;
  if (!wallet) return <AdminStatus error={resource.error} retry={resource.refresh} />;
  const url = cardUrl(id);
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' });
  const dateText = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : '—';
  const mayIssue = !wallet.orderId && wallet.lifecycleStatus === 'unactivated' && wallet.isEnabled && wallet.pinStatus !== 'consumed';
  const availabilityLabel = wallet.isEnabled ? 'disableWallet' : 'enableWallet';
  const confirmLabel = confirm === 'availability' ? availabilityLabel : 'regeneratePin';

  async function run(action: Operation) {
    if (operation.current || !wallet || !checked) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setConfirm(null);
    setError('');
    setPin('');
    try {
      if (action === 'availability') {
        setUpdated(await adminRequest<AdminWallet>(`${path}/availability`, {
          method: 'PATCH', body: { isEnabled: !wallet.isEnabled, confirm: true }, signal: controller.signal,
        }));
      } else {
        const response = await adminRequest<{ pin: string; pinStatus: 'issued'; pinVersion: number }>(`${path}/${action}`, {
          method: 'POST', body: action === 'regenerate-pin' ? { confirm: true, pinVersion: wallet.pinVersion } : {}, signal: controller.signal,
        });
        if (!/^[0-9]{8}$/.test(response.pin) || response.pinStatus !== 'issued' || !Number.isSafeInteger(response.pinVersion)) throw new Error('invalid_response');
        setUpdated({ ...wallet, pinStatus: response.pinStatus, pinVersion: response.pinVersion });
        setPin(response.pin);
      }
    } catch (problem) {
      if (controller.signal.aborted) return;
      setError(problem instanceof ApiClientError && problem.status === 429 ? 'rateLimited'
        : action === 'availability' ? 'availabilityFailed' : 'issuanceUncertain');
      setChecked(false);
      try {
        setUpdated(await adminRequest<AdminWallet>(path, { signal: controller.signal }));
        setChecked(true);
      } catch {
        if (!controller.signal.aborted) setError('statusUnknown');
      }
    } finally {
      if (!controller.signal.aborted) setPending(false);
      operation.current = null;
    }
  }

  return <>
    <div className="admin-page-heading"><div><Link className="text-link" to="/admin/wallets">{t('admin.wallets')}</Link><h1>{t('admin.details')}</h1></div>
      <button className="button button-outline" onClick={() => setPreview(true)} disabled={!url}>{t('admin.previewQr')}</button></div>
    <section className="admin-panel">
      <dl className="admin-details">
        <div><dt>{t('admin.walletId')}</dt><dd><bdi dir="ltr">{id}</bdi></dd></div>
        <div><dt>{t('admin.batch')}</dt><dd><bdi>{wallet.batchLabel}</bdi>{wallet.batchId && <><br /><bdi dir="ltr">{wallet.batchId}</bdi></>}{!wallet.batchId && '—'}</dd></div>
        <div><dt>{t('admin.created')}</dt><dd>{dateText(wallet.createdAt)}</dd></div>
        <div><dt>{t('admin.activatedOn')}</dt><dd>{dateText(wallet.activatedAt)}</dd></div>
        <div><dt>{t('admin.lifecycle')}</dt><dd>{t(`admin.${wallet.lifecycleStatus}`)}</dd></div>
        <div><dt>{t('admin.mode')}</dt><dd>{t(`admin.${wallet.mode}`)}</dd></div>
        <div><dt>{t('admin.availability')}</dt><dd>{t(wallet.isEnabled ? 'admin.enabled' : 'admin.disabled')}</dd></div>
        <div><dt>{t('admin.pinState')}</dt><dd>{t(`admin.${wallet.pinStatus}`)}</dd></div>
      </dl>
      <div className="admin-actions"><CopyButton value={id} label={t('admin.copyId')} /></div>
    </section>
    <section className="admin-panel"><h2>{t('admin.qrTitle')}</h2><QrPreview id={id} lifecycle={wallet.lifecycleStatus} /></section>
    <section className="admin-panel">
      <h2>{t('admin.actions')}</h2>
      {wallet.orderId ? <Link className="text-link" to={'/admin/orders/' + wallet.orderId}>{t('admin.orders')}</Link> : !mayIssue && <p>{t('admin.pinEligibility')}</p>}
      <div className="admin-actions">
        {mayIssue && wallet.pinStatus === 'notIssued' && <button className="button button-primary" disabled={pending || !checked}
          onClick={() => void run('generate-pin')}>{t('admin.issuePin')}</button>}
        {mayIssue && wallet.pinStatus === 'issued' && <button className="button button-primary" disabled={pending || !checked}
          onClick={() => setConfirm('regenerate-pin')}>{t('admin.regeneratePin')}</button>}
        <button className="button button-outline" disabled={pending || !checked} onClick={() => setConfirm('availability')}>{t(`admin.${availabilityLabel}`)}</button>
        {!checked && !pending && <button className="button button-outline" onClick={() => {
          setUpdated(undefined); setChecked(true); setError(''); resource.refresh();
        }}>{t('auth.adminRetry')}</button>}
      </div>
      {pending && <p role="status">{t('auth.working')}</p>}
      {error && <p className="notice" role="alert">{t(`admin.${error}`)}</p>}
    </section>
    {preview && <Modal title={t('admin.previewQr')} close={() => setPreview(false)}><QrPreview id={id} lifecycle={wallet.lifecycleStatus} /></Modal>}
    {confirm && <Modal title={t(`admin.${confirmLabel}`)} close={() => setConfirm(null)}>
      <p>{t(`admin.confirm.${confirmLabel}`)}</p>
      <button className="button button-primary" onClick={() => void run(confirm)}>{t('admin.confirmAction')}</button>
    </Modal>}
    {pin && <PinModal pin={pin} close={() => setPin('')} />}
  </>;
}

function normalizePhone(input: string) {
  const stripped = input.trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16))
    .replace(/[\s()-]/g, '').replace(/^(?:\+|00)/, '');
  return /^[1-9][0-9]{6,14}$/.test(stripped) ? stripped : null;
}

function PinModal({ pin, close }: { pin: string; close: () => void }) {
  const { t, i18n } = useTranslation();
  const [language, setLanguage] = useState(i18n.resolvedLanguage === 'ar' ? 'ar' : 'en');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState(false);
  const message = t('admin.message', { pin, lng: language });
  return <Modal title={t('admin.pinTitle')} close={close}>
    <output className="admin-pin" dir="ltr">{pin}</output>
    <p>{t('admin.pinOnce')}</p>
    <div className="admin-actions"><CopyButton value={pin} label={t('admin.copyPin')} /></div>
    <label className="field"><span>{t('admin.messageLanguage')}</span><select value={language} onChange={(event) => setLanguage(event.currentTarget.value)}>
      <option value="en" lang="en">English</option><option value="ar" lang="ar">العربية</option>
    </select></label>
    <div className="admin-actions"><CopyButton value={message} label={t('admin.copyMessage')} /></div>
    <label className="field"><span>{t('admin.whatsappNumber')}</span><input type="tel" value={phone} maxLength={35} dir="ltr" inputMode="tel"
      autoComplete="off" onChange={(event) => { setPhone(event.currentTarget.value); setPhoneError(false); }} /></label>
    {phoneError && <p role="alert">{t('admin.phoneError')}</p>}
    <button className="button button-outline" onClick={() => {
      const number = phone.trim() ? normalizePhone(phone) : '';
      if (number === null) { setPhoneError(true); return; }
      window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    }}>{t('admin.whatsapp')}</button>
    <p className="small-copy">{t('admin.whatsappNotice')}</p>
  </Modal>;
}
