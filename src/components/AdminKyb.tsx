import { useCallback, useEffect, useState } from 'react'
import {
  api, type AdminVerification, type BusinessReport,
} from '../lib/api.js'

/** Admin KYB queue: review applications + private documents, approve /
 *  reject / request clearer documents, freeze/unfreeze, handle reports.
 *  Every action is audit-logged server-side. Documents are fetched
 *  admin-only on demand and never have public URLs. */

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : '—'

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  verified: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
  frozen: 'bg-slate-800 text-white',
  unverified: 'bg-slate-100 text-slate-700',
}

export default function AdminKyb() {
  const [verifications, setVerifications] = useState<AdminVerification[]>([])
  const [reports, setReports] = useState<BusinessReport[]>([])
  const [audit, setAudit] = useState<{ id: string; action: string;
    detail: string | null; createdAt: string }[]>([])
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<{ label: string; dataUrl: string;
    mimeType: string } | null>(null)

  const load = useCallback(async () => {
    const r = await api.adminVerifications()
    setVerifications(r.verifications); setReports(r.reports); setAudit(r.audit)
  }, [])
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])

  async function act(fn: () => Promise<string>) {
    setBusy(true); setError(''); setNote('')
    try { setNote(await fn()); await load() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  async function viewDocument(id: string, label: string) {
    setError('')
    try {
      const { document: doc } = await api.adminVerificationDocument(id)
      setViewing({ label: `${label} · ${doc.fileName}`, dataUrl: doc.dataUrl,
        mimeType: doc.mimeType })
    } catch (e) { setError((e as Error).message) }
  }

  const pending = verifications.filter((v) => v.status === 'pending').length
  const newReports = reports.filter((r) => r.status === 'new').length

  return (
    <section aria-label="Business verification" className="mt-10">
      <h2 className="font-display text-2xl font-semibold">
        Business verification (KYB)
        {pending > 0 && <span className="ml-2 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-800">{pending} pending</span>}
        {newReports > 0 && <span className="ml-2 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-extrabold text-rose-800">{newReports} new reports</span>}
      </h2>
      <p className="mt-1 text-sm text-[#5a655e]">
        Sellers keep private books without verification. Approving here unlocks
        public invoice/receipt/proof sharing and the Verified Business badge.
        Check: owner ID name, CAC or shop evidence, address, and that the bank
        account name matches the owner/business. Freezing disables all public
        links immediately. Document images auto-delete 30 days after a final
        approve/reject decision (held while frozen or a report is open);
        verification metadata and audit log are kept.
      </p>
      {error && <p role="alert" className="mt-3 rounded-2xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
      {note && <p role="status" className="mt-3 rounded-2xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{note}</p>}

      {viewing && (
        <div className="mt-4 rounded-3xl border border-[#e6e4dc] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">{viewing.label}</p>
            <button type="button" onClick={() => setViewing(null)}
              className="min-h-11 rounded-full border border-slate-200 px-4 text-sm font-bold">
              Close document
            </button>
          </div>
          {viewing.mimeType === 'application/pdf'
            ? <a className="mt-3 inline-flex min-h-11 items-center rounded-full bg-[#0a7c5c] px-5 font-bold text-white"
                href={viewing.dataUrl} target="_blank" rel="noreferrer">Open PDF</a>
            : <img src={viewing.dataUrl} alt={viewing.label}
                className="mt-3 max-h-[32rem] w-full rounded-2xl bg-slate-50 object-contain" />}
          <p className="mt-2 text-xs text-[#5a655e]">
            Private verification document — admin only, view is audit-logged.
          </p>
        </div>
      )}

      {verifications.length === 0 && (
        <p className="mt-4 text-[#5a655e]">No verification applications yet.</p>
      )}
      <ul className="mt-4 grid gap-3">
        {verifications.map((v) => (
          <li key={v.id} className="rounded-3xl border border-[#e6e4dc] bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold leading-snug">
                  {v.businessName ?? v.profileBusinessName ?? 'Business'}
                </p>
                <p className="break-all text-sm text-[#5a655e]">{v.email}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ${STATUS_STYLE[v.status]}`}>
                {v.status}
              </span>
            </div>
            <dl className="mt-3 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-[#5a655e]">Owner</dt>
                <dd className="font-semibold">{v.ownerFullName ?? '—'}</dd></div>
              <div><dt className="text-xs text-[#5a655e]">Phone</dt>
                <dd className="font-semibold">{v.phone ?? '—'}</dd></div>
              <div><dt className="text-xs text-[#5a655e]">Address</dt>
                <dd className="font-semibold">{v.address ?? '—'}</dd></div>
              <div><dt className="text-xs text-[#5a655e]">Category</dt>
                <dd className="font-semibold">{v.category ?? '—'}</dd></div>
              <div><dt className="text-xs text-[#5a655e]">Bank account name (attested)</dt>
                <dd className="font-semibold">{v.bankAccountName ?? '—'}</dd></div>
              <div><dt className="text-xs text-[#5a655e]">Evidence / submitted</dt>
                <dd className="font-semibold">{v.evidenceType ?? '—'} · {when(v.submittedAt)}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-[#5a655e]">
              Consent: {v.consentAt ? `${when(v.consentAt)} (${v.consentVersion ?? 'recorded'})` : 'not recorded (pre-consent application)'}
              {' · '}Decided: {when(v.decidedAt)}
              {' · '}Documents: {v.documentsDeletedAt
                ? `deleted ${when(v.documentsDeletedAt)} (kinds kept: ${v.documentKinds ?? '—'})`
                : v.decidedAt ? 'retained until 30 days after decision' : 'retained pending final decision'}
              {v.legalHoldAt && <> · <strong className="text-rose-700">Legal hold: {v.legalHoldReason ?? when(v.legalHoldAt)}</strong></>}
            </p>
            {v.reviewNote && <p className="mt-2 text-sm text-[#5a655e]">Note: {v.reviewNote}</p>}
            {v.frozenReason && <p className="mt-2 text-sm font-semibold text-rose-700">Frozen: {v.frozenReason}</p>}
            {v.reportCount > 0 && (
              <p className="mt-2 text-sm font-bold text-rose-700">
                {v.reportCount} report{v.reportCount === 1 ? '' : 's'} against this business
              </p>
            )}
            {v.documents.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {v.documents.map((d) => (
                  <button key={d.id} type="button"
                    onClick={() => void viewDocument(d.id, d.kind.replaceAll('_', ' '))}
                    className="min-h-11 rounded-full border border-emerald-200 px-4 text-sm font-bold text-emerald-800">
                    View {d.kind.replaceAll('_', ' ')}
                  </button>
                ))}
              </div>
            )}
            <label className="mt-4 block text-sm font-semibold" htmlFor={`kyb-note-${v.id}`}>
              Review note / freeze reason (shown to seller for reject, request or freeze)
            </label>
            <input id={`kyb-note-${v.id}`} value={notes[v.id] ?? ''}
              onChange={(e) => setNotes({ ...notes, [v.id]: e.target.value })}
              placeholder="e.g. CAC name does not match bank account name"
              className="landing-input mt-1 w-full" />
            <div className="mt-3 flex flex-wrap gap-2">
              {v.status !== 'verified' && v.status !== 'frozen' && (
                <button type="button" disabled={busy}
                  onClick={() => void act(async () => {
                    await api.reviewVerification(v.ownerId, 'approve', notes[v.id] ?? '')
                    return `${v.businessName ?? v.email} verified — public sharing unlocked.`
                  })}
                  className="min-h-11 rounded-full bg-[#0a7c5c] px-5 font-bold text-white disabled:opacity-50">
                  Approve
                </button>
              )}
              {v.status !== 'frozen' && (
                <>
                  <button type="button" disabled={busy}
                    onClick={() => void act(async () => {
                      await api.reviewVerification(v.ownerId, 'request_documents', notes[v.id] ?? '')
                      return 'Seller asked for clearer documents.'
                    })}
                    className="min-h-11 rounded-full border border-amber-300 px-4 font-bold text-amber-800 disabled:opacity-50">
                    Request clearer docs
                  </button>
                  <button type="button" disabled={busy}
                    onClick={() => void act(async () => {
                      await api.reviewVerification(v.ownerId, 'reject', notes[v.id] ?? '')
                      return 'Application rejected with reason.'
                    })}
                    className="min-h-11 rounded-full border border-rose-200 px-4 font-bold text-rose-700 disabled:opacity-50">
                    Reject
                  </button>
                  <button type="button" disabled={busy}
                    onClick={() => void act(async () => {
                      await api.freezeSeller(v.ownerId, notes[v.id] ?? '')
                      return 'Seller frozen — public links disabled.'
                    })}
                    className="min-h-11 rounded-full bg-slate-800 px-4 font-bold text-white disabled:opacity-50">
                    Freeze
                  </button>
                </>
              )}
              {v.status === 'frozen' && (
                <button type="button" disabled={busy}
                  onClick={() => void act(async () => {
                    await api.unfreezeSeller(v.ownerId)
                    return 'Seller unfrozen.'
                  })}
                  className="min-h-11 rounded-full bg-[#0a7c5c] px-5 font-bold text-white disabled:opacity-50">
                  Unfreeze
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <h3 className="font-display mt-8 text-xl font-semibold">Business reports</h3>
      {reports.length === 0 && <p className="mt-2 text-[#5a655e]">No reports yet.</p>}
      <ul className="mt-3 grid gap-3">
        {reports.map((r) => (
          <li key={r.id} className="rounded-3xl border border-[#e6e4dc] bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-bold">{r.businessName ?? r.email ?? 'Business'}</p>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ${r.status === 'new' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>
                {r.status}
              </span>
            </div>
            <p className="mt-1 text-sm text-[#5a655e]">
              {r.category.replaceAll('_', ' ')} · via {r.source} · {when(r.createdAt)}
              {' · seller status: '}{r.verificationStatus ?? 'unverified'}
            </p>
            <p className="mt-2 whitespace-pre-wrap text-sm">{r.message}</p>
            {r.reporterContact && (
              <p className="mt-2 text-sm text-[#5a655e]">
                Reporter contact (admin only): {r.reporterContact}
              </p>
            )}
            <label className="mt-3 block text-sm font-semibold" htmlFor={`report-freeze-${r.id}`}>
              Freeze reason (if freezing from this report)
            </label>
            <input id={`report-freeze-${r.id}`} value={notes[`report-${r.id}`] ?? ''}
              onChange={(e) => setNotes({ ...notes, [`report-${r.id}`]: e.target.value })}
              placeholder="e.g. Multiple paid-no-goods reports under review"
              className="landing-input mt-1 w-full" />
            <div className="mt-3 flex flex-wrap gap-2">
              {r.status === 'new' && (
                <button type="button" disabled={busy}
                  onClick={() => void act(async () => {
                    await api.reviewReport(r.id); return 'Report marked reviewed.'
                  })}
                  className="min-h-11 rounded-full border border-slate-300 px-4 font-bold disabled:opacity-50">
                  Mark reviewed
                </button>
              )}
              <button type="button" disabled={busy}
                onClick={() => void act(async () => {
                  await api.freezeFromReport(r.id, notes[`report-${r.id}`] ?? '')
                  return 'Seller frozen from report — public links disabled.'
                })}
                className="min-h-11 rounded-full bg-slate-800 px-4 font-bold text-white disabled:opacity-50">
                Freeze seller
              </button>
            </div>
          </li>
        ))}
      </ul>

      {audit.length > 0 && (
        <>
          <h3 className="font-display mt-8 text-xl font-semibold">Verification audit log</h3>
          <ul className="mt-2 divide-y divide-[#e6e4dc] rounded-3xl border border-[#e6e4dc] bg-white px-5 shadow-sm">
            {audit.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 py-3 text-sm">
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">
                  {a.action}
                </span>
                <span className="min-w-0 flex-1 break-all text-[#5a655e]">{a.detail ?? ''}</span>
                <time className="text-xs font-semibold text-[#5a655e]">{when(a.createdAt)}</time>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
