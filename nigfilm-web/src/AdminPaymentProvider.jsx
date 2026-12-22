import { useEffect, useState } from 'react';
import Icon from './Icons';
import './AdminPaymentProvider.css';

const names = { paystack: 'Paystack', flutterwave: 'Flutterwave', billstack: 'Billstack', silpay: 'SilPay' };
const options = [
  { id: 'silpay', icon: 'bank', text: 'Account number na musamman ga kowane saye, fim yana buɗewa kai tsaye' },
  { id: 'flutterwave', icon: 'globe', text: 'Transfer ta Flutterwave' },
  { id: 'paystack', icon: 'creditCard', text: 'Biya ta Paystack' },
];

export default function AdminPaymentProvider({ apiUrl, token }) {
  const [settings, setSettings] = useState(null);
  const [selection, setSelection] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${apiUrl}/api/admin/payment-provider`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: 'no-store',
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.success) throw Error(data?.message || `An kasa loda saitin biyan kuɗi (${response.status}).`);
        setSettings(data);
        setSelection(data.provider === 'billstack' ? '' : data.provider);
      } catch (err) {
        if (err.name !== 'AbortError') setError(err.message || 'An kasa loda saitin biyan kuɗi.');
      }
    }
    load();
    return () => controller.abort();
  }, [apiUrl, token]);

  async function save() {
    if (!settings?.available?.[selection]) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`${apiUrl}/api/admin/payment-provider`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: selection }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) throw Error(data?.message || `An kasa adana zaɓi (${response.status}).`);
      setSettings(data);
      setSelection(data.provider);
      setNotice(`An adana: ${names[data.provider] || data.provider}`);
    } catch (err) {
      setError(err.message === 'Failed to fetch'
        ? 'Babu haɗin intanet ko server bai amsa ba. Sake gwadawa.'
        : err.message || 'An kasa adana zaɓi.');
    } finally {
      setSaving(false);
    }
  }

  const active = settings?.provider;
  const unchanged = settings?.source === 'admin' && selection === active;

  return <section className="pp-panel" aria-labelledby="pp-title">
    <div className="pp-head">
      <span className="pp-head-icon"><Icon name="creditCard" /></span>
      <div>
        <h2 id="pp-title">Hanyar biyan kuɗi</h2>
        <p>Zaɓin nan zai shafi sabbin sayayyar fim da Premium a web da app.</p>
      </div>
    </div>

    {!settings && !error && <p className="pp-loading" role="status">Ana loda saitin...</p>}

    {settings && <>
      <div className="pp-current">
        <span className="pp-current-label">Mai aiki yanzu</span>
        <strong>{names[active] || active}</strong>
        {settings.source === 'environment' && <small>Daga saitin server</small>}
      </div>

      <div className="pp-list" role="radiogroup" aria-label="Zaɓi hanyar biya">
        {options.map(option => {
          const ready = !!settings.available?.[option.id];
          const isActive = option.id === active;
          const selected = option.id === selection;
          const status = isActive ? 'Mai aiki yanzu' : ready ? 'A shirye' : 'Ba a gama saitawa ba';
          const tone = isActive ? 'active' : ready ? 'ready' : 'off';
          return <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!ready || saving}
            className={`pp-card${selected ? ' is-selected' : ''}${ready ? '' : ' is-off'}`}
            onClick={() => { setSelection(option.id); setNotice(''); setError(''); }}
          >
            <span className="pp-card-icon"><Icon name={option.icon} /></span>
            <span className="pp-card-body">
              <span className="pp-card-top">
                <span className="pp-card-name">{names[option.id]}</span>
                <span className={`pp-pill pp-pill-${tone}`}>{status}</span>
              </span>
              <span className="pp-card-text">{option.text}</span>
            </span>
            <span className="pp-radio" aria-hidden="true">{selected && <Icon name="check" strokeWidth={3} />}</span>
          </button>;
        })}
      </div>

      <button type="button" className="pp-save" onClick={save}
        disabled={saving || !settings.available?.[selection] || unchanged}>
        {saving ? <><span className="pp-spinner" aria-hidden="true" />Ana adanawa...</> : 'Adana'}
      </button>
      {unchanged && !notice && <p className="pp-hint">{names[selection]} ne ke aiki yanzu. Zaɓi wata hanya don canzawa.</p>}
    </>}

    {error && <p className="pp-msg pp-msg-error" role="alert"><Icon name="shield" />{error}</p>}
    {notice && <p className="pp-msg pp-msg-ok" role="status"><Icon name="check" strokeWidth={3} />{notice}</p>}
  </section>;
}
