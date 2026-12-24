import { FormEvent, useState } from 'react'
import { api } from '../lib/api.js'
import { cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from './ui.js'

/** Public "Report this business" — on invoice/receipt/proof pages,
 *  including gated/frozen links. Reporter contact is admin-only. */
export default function ReportBusiness({ kind, token }: {
  kind: 'invoices' | 'receipts' | 'proof'
  token: string
}) {
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState('fraud')
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const r = await api.reportBusiness(kind, token, {
        category, message, reporterContact: contact || null, website,
      })
      setDone(r.message); setOpen(false)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  if (done)
    return (
      <p className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" role="status">
        {done}
      </p>
    )
  if (!open)
    return (
      <button className={`${ghostBtn} mt-4 w-full`} onClick={() => setOpen(true)}>
        Report this business
      </button>
    )
  return (
    <form className={`${cardCls} mt-4`} onSubmit={submit}>
      <h2 className="font-bold">Report this business</h2>
      <p className="mt-1 text-sm text-slate-600">
        Tell Biyani admin what happened. Your contact (if you add it) is seen
        only by admin, never by the seller.
      </p>
      <label className={`${labelCls} mt-3`} htmlFor="report-category">What happened?</label>
      <select id="report-category" className={inputCls} value={category}
        onChange={(e) => setCategory(e.target.value)}>
        <option value="fraud">Fraud / scam</option>
        <option value="fake_business">Fake business</option>
        <option value="paid_no_goods">I paid but got no goods/service</option>
        <option value="impersonation">Impersonating another business</option>
        <option value="other">Other</option>
      </select>
      <label className={`${labelCls} mt-3`} htmlFor="report-message">
        Details (what, when, how much — do not share bank PIN/OTP)
      </label>
      <textarea id="report-message" className={`${inputCls} min-h-24`} required
        minLength={10} maxLength={1000} value={message}
        onChange={(e) => setMessage(e.target.value)} />
      <label className={`${labelCls} mt-3`} htmlFor="report-contact">
        Your phone or email (optional, admin only)
      </label>
      <input id="report-contact" className={inputCls} value={contact}
        onChange={(e) => setContact(e.target.value)} />
      <input type="text" value={website} onChange={(e) => setWebsite(e.target.value)}
        className="hidden" tabIndex={-1} autoComplete="off" aria-hidden />
      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" className={ghostBtn} onClick={() => setOpen(false)}>Cancel</button>
        <button className={primaryBtn} disabled={busy}>
          {busy ? 'Sending…' : 'Send report'}
        </button>
      </div>
    </form>
  )
}
