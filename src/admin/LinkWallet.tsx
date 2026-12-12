import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AdminWallet, WalletPage } from '../../shared/wallets';
import { adminRequest } from '../auth/apiClient';
import { cardUrl, walletLookup } from '../config/qr';
import { qrImage } from './qrExport';

function Scanner({ found, close }: { found: (value: string) => void; close: () => void }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const onFound = useRef(found);
  onFound.current = found;
  useEffect(() => {
    let active = true;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    function stop() {
      active = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    }
    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!active || !video.current) { stop(); return; }
      const element = video.current;
      element.srcObject = stream;
      await element.play();
      const { default: decode } = await import('jsqr');
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw Error();
      function frame() {
        if (!active) return;
        try {
          if (element.readyState >= 2 && element.videoWidth) {
            canvas.width = Math.min(640, element.videoWidth);
            canvas.height = Math.max(1, Math.round(canvas.width * element.videoHeight / element.videoWidth));
            ctx!.drawImage(element,0,0,canvas.width,canvas.height);
            const pixels = ctx!.getImageData(0,0,canvas.width,canvas.height);
            const value = decode(pixels.data,pixels.width,pixels.height)?.data;
            if (value) { stop(); onFound.current(value); return; }
          }
          timer = window.setTimeout(frame,180);
        } catch { stop(); setFailed(true); }
      }
      frame();
    }
    void start().catch(() => { if (active) setFailed(true); stop(); });
    const hide = () => { stop(); setFailed(true); };
    window.addEventListener('pagehide', hide);
    return () => { stop(); window.removeEventListener('pagehide',hide); };
  }, []);
  return <div>{failed ? <p role="status">{t('orders.cameraUnavailable')}</p> :
    <video className="order-camera" aria-label={t('orders.scan')} muted autoPlay playsInline ref={video} />}
    <button className="button button-outline" type="button" onClick={close}>{t('admin.close')}</button></div>;
}

export function LinkWallet({ pending, imported = false, link }: { pending: boolean; imported?: boolean; link: (wallet: AdminWallet, credential?: { originalPin?: string; reissue?: boolean }, openWhatsApp?: boolean) => void }) {
  const { t } = useTranslation();
  const [available, setAvailable] = useState<AdminWallet[]>([]);
  const [cursor, setCursor] = useState<string | null>();
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(false);
  const listing = useRef<AbortController | null>(null);
  async function browse(next?: string) {
    listing.current?.abort();
    const controller = new AbortController();
    listing.current = controller;
    setLoading(true); setListError(false);
    try {
      const params = new URLSearchParams({ filter: 'lifecycleStatus', value: 'unactivated', limit: '25' });
      if (next) params.set('cursor', next);
      const page = await adminRequest<WalletPage>('/api/admin/wallets?' + params, { signal: controller.signal });
      if (!controller.signal.aborted) {
        const eligible = page.wallets.filter(wallet => wallet.isEnabled && !wallet.orderId &&
          wallet.lifecycleStatus === 'unactivated' && wallet.pinStatus !== 'consumed');
        setAvailable(prior => next ? [...new Map([...prior, ...eligible].map(wallet => [wallet.publicId, wallet])).values()] : eligible);
        setCursor(page.nextCursor);
      }
    } catch { if (!controller.signal.aborted) setListError(true); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  useEffect(() => { void browse(); return () => listing.current?.abort(); }, []);
  const [input,setInput] = useState('');
  const [originalPin, setOriginalPin] = useState('');
  const [reissue, setReissue] = useState(false);
  const [scan,setScan] = useState(false);
  const [preview,setPreview] = useState<{ wallet: AdminWallet; image: string }>();
  const [loaded,setLoaded] = useState(false);
  const [error,setError] = useState(false);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(),[]);
  function clear() { setOriginalPin(''); setReissue(false); operation.current?.abort(); setPreview(undefined); setLoaded(false); setError(false); }
  async function lookup(value: string) {
    clear(); setInput(value); setScan(false);
    const id = walletLookup(value);
    const url = id && cardUrl(id);
    if (!id || !url) { setError(true); return; }
    const controller = new AbortController();
    operation.current = controller;
    try {
      const wallet = await adminRequest<AdminWallet>('/api/admin/wallets/' + id, { signal: controller.signal });
      if (wallet.orderId || !wallet.isEnabled || wallet.lifecycleStatus !== 'unactivated' || wallet.pinStatus === 'consumed') throw Error();
      const image = await qrImage(url);
      if (!controller.signal.aborted) setPreview({ wallet, image });
    } catch { if (!controller.signal.aborted) setError(true); }
  }
  return <section className="admin-panel"><h2>{t('orders.link')}</h2>
    <label className="field">{t('orders.availableWallets')}
      <select value={preview?.wallet.publicId ?? ''} disabled={loading || pending}
        onChange={event => { if (event.target.value) void lookup(event.target.value); }}>
        <option value="">{t('orders.chooseWallet')}</option>
        {available.filter(wallet => !input || wallet.publicId.toLowerCase().includes(input.toLowerCase()) ||
          wallet.publicId === walletLookup(input)).map(wallet =>
          <option key={wallet.publicId} value={wallet.publicId}>{wallet.publicId} {wallet.batchLabel}</option>)}
      </select>
    </label>
    <div className="admin-actions">
      <button className="button button-outline" disabled={loading || pending || !available.length}
        onClick={() => void lookup(available[0]!.publicId)}>{t('orders.suggestWallet')}{available[0] && <> · <bdi>{available[0].publicId}</bdi></>}</button>
      {cursor && <button className="button button-outline" disabled={loading} onClick={() => void browse(cursor)}>{t('admin.next')}</button>}
      {listError && <button className="button button-outline" onClick={() => void browse()}>{t('orders.refresh')}</button>}
    </div>
    <form className="form-fields"  onSubmit={e => { e.preventDefault(); void lookup(input); }}>
      <label className="field">{t('orders.lookup')}<input dir="ltr" maxLength={512} autoComplete="off" value={input}
        onChange={e => { clear(); setInput(e.target.value); }} /></label>
      <div className="admin-actions"><button className="button button-outline" disabled={!input.trim()}>{t('admin.previewQr')}</button>
        {!scan && <button className="button button-outline" type="button" onClick={() => { clear(); setScan(true); }}>{t('orders.scan')}</button>}</div>
    </form>
    {scan && <Scanner found={value => void lookup(value)} close={() => setScan(false)} />}
    {error && <p role="alert">{t('orders.ineligible')}</p>}
    {preview && <div className="order-preview"><img src={preview.image} width={180} height={180} alt={t('admin.qrAlt')} onLoad={() => setLoaded(true)} />
      <bdi dir="ltr">{preview.wallet.publicId}</bdi>{!imported && preview.wallet.pinStatus === 'issued' && <p>{t('orders.withdraw')}</p>}
      {imported && preview.wallet.pinStatus === 'issued' && <details className="form-fields"><summary>{t('orders.legacyOptions')}</summary>
        <label className="field">{t('orders.originalPin')}<input type="password" inputMode="numeric" autoComplete="off"
          maxLength={8} value={originalPin} disabled={reissue} onChange={event => setOriginalPin(event.target.value)} /></label>
        <label><input type="checkbox" checked={reissue} onChange={event => { setReissue(event.target.checked); setOriginalPin(''); }} />
          {t('orders.confirmReissue')}</label>
      </details>}
      <button className="button button-primary" disabled={pending || !loaded} onClick={() => link(preview.wallet,
        imported ? { ...(originalPin && { originalPin }), ...(reissue && { reissue: true }) } : undefined, true)}>{t(imported ? 'orders.linkWhatsApp' : 'orders.confirmLink')}</button>
      {imported && <button className="button button-outline" disabled={pending || !loaded}
        onClick={() => link(preview.wallet, { ...(originalPin && { originalPin }), ...(reissue && { reissue: true }) }, false)}>
        {t('orders.linkOnly')}</button>}</div>}
  </section>;
}
