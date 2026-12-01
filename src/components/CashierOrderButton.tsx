import { useRef, useState } from 'react';
import { getOrderWhatsappNumber } from '../utils/orderWhatsapp';

export const cashierUrl = import.meta.env.VITE_PABLOX_URL?.trim().replace(/\/$/, '');

export function CashierOrderButton({ ticket, onDelivered }: {
  ticket: string;
  onDelivered: (id: number) => void;
}) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function send() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const storageKey = await ticketKey(ticket);
      const key = sessionStorage.getItem(storageKey) || crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      const response = await fetch(cashierUrl + '/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, ticket }), signal: AbortSignal.timeout(15000),
      });
      if (response.status === 423) { setError('الطلبات بتفتح الساعة ١١ الصبح.'); return; }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!Number.isSafeInteger(result.id) || result.id < 1) throw new Error();
      onDelivered(result.id);
    } catch {
      setError('تعذر تأكيد الاستلام. اضغط إرسال للكاشير مرة تانية بنفس الطلب.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <div>
    <button type="button" disabled={pending || !getOrderWhatsappNumber()} onClick={send}
      className="rounded-lg bg-[#D4AF37] text-black px-5 py-3 font-bold disabled:opacity-50">
      {pending ? 'جاري الإرسال…' : 'إرسال الطلب للكاشير'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export async function forgetCashierTicket(ticket: string) {
  sessionStorage.removeItem(await ticketKey(ticket));
}

async function ticketKey(ticket: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ticket));
  const fingerprint = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  return 'pablox:qalyouby:' + fingerprint;
}
