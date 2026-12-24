/**
 * Legal / trust pages: /terms, /privacy, /refunds.
 * Plain-language, honest about what Biyani is today: a record-keeping
 * toolkit that never holds seller or customer money. Support contact is
 * support@biyani.com.ng. Last updated date is shown on every page.
 */
const UPDATED = '24 December 2026 (KYB privacy update)'
const SUPPORT = 'support@biyani.com.ng'

type Section = { heading: string; body: string[] }
const PAGES: Record<string, { title: string; intro: string; sections: Section[] }> = {
  terms: {
    title: 'Terms of Service',
    intro: 'Biyani is a business toolkit for small businesses: invoices, part-payment tracking, receipts, books, stock and proof packs. By creating an account you agree to these terms.',
    sections: [
      { heading: 'Biyani never holds your money', body: [
        'Payments from your customers go straight to your own bank account or your own Paystack/Flutterwave payment link. Biyani does not receive, hold, escrow or transfer customer funds, and is not a bank or payment provider.',
        'You are responsible for confirming money has actually arrived in your bank or payment dashboard before recording a payment or releasing goods. Biyani records what you enter; it does not verify bank alerts.',
      ] },
      { heading: 'Your account and records', body: [
        'Keep your sign-in details private. You are responsible for the accuracy of the business, customer, price and payment records you enter, and for having your customers\u2019 permission to store their names and WhatsApp numbers.',
        'Invoice and receipt links are unguessable, but anyone you share a link with can view that invoice. Share links only with the customer concerned.',
      ] },
      { heading: 'Business verification (KYB)', body: [
        'Anyone may sign up and use private books, stock and draft invoices. Sharing public invoice or receipt links, payment details, or proof packs requires business verification approved by Biyani admin. Verified businesses carry a Verified Business badge on those public pages.',
        'Verification checks the documents you submit (owner ID plus CAC certificate, or shop evidence) and that your bank account name matches you or your business. It is a trust check, not a guarantee: customers should still confirm who they are paying, and Biyani does not guarantee any seller, goods, or payment.',
        'If you change your business name or where customers pay you after verification, public sharing pauses until admin re-reviews. False documents or details may lead to rejection or freezing.',
        'We will never ask for your BVN. Upload only your own documents; you may cover unrelated numbers, but your ID name, photo and ID number must be readable. By ticking the consent box and submitting, you consent to Biyani using the documents only for verification, fraud prevention and legal compliance, as explained in the Privacy Notice.',
      ] },
      { heading: 'Acceptable use, reports and freezing', body: [
        'Do not use Biyani for fraud, fake invoices, impersonation, spam, or anything unlawful in Nigeria. Customers can report a business from its public invoice, receipt or proof-pack page.',
        'We may freeze accounts and disable public links immediately where fraud or abuse is suspected, while we review. Freezing does not move or hold any money; disputes about money already paid remain between buyer and seller, and buyers should also contact their bank promptly.',
      ] },
      { heading: 'Free plan and Pro', body: [
        'Biyani is free for everyone until February 2027. From February 2027, monthly charging begins (Pro ₦5,000/month planned). Until then no card is charged. We will tell you clearly before the first charge and before any pricing change, and you may export your data and delete your account at any time.',
      ] },
      { heading: 'Availability and liability', body: [
        'Biyani is provided as-is. We work to keep it available and your records safe, but we cannot guarantee uninterrupted service. To the extent allowed by law, Biyani is not liable for losses from records you entered incorrectly, payments you confirmed wrongly, or disputes between you and your customers.',
        'Export your data regularly from Business → Your data. That export is your backup.',
      ] },
      { heading: 'Changes and contact', body: [
        `We may update these terms; material changes will be announced in the app or by email. Questions: ${SUPPORT}.`,
      ] },
    ],
  },
  privacy: {
    title: 'Privacy Notice',
    intro: 'This notice explains what Biyani stores and your rights under the Nigeria Data Protection Act 2023 (NDPA).',
    sections: [
      { heading: 'What we store', body: [
        'Account: your email and sign-in identity (via Supabase Auth). Business profile: business name, WhatsApp number, and the bank details or payment link you choose to show customers.',
        'Business records you create: customers (name, WhatsApp number), invoices, payments, sales, expenses, products/stock, day closes, receipt photos, proof packs and feedback messages.',
        'Verification (only if you apply): owner name and phone, business name, address and category, bank account name, and the documents you upload (government ID plus CAC certificate, or shop photo with utility bill / association letter). We never ask for your BVN. You may cover unrelated numbers on a document, but ID name, photo and ID number must be readable. These are stored privately, seen only by Biyani admin, and used only for verification, fraud prevention and legal compliance/traceability if a business is reported. They are never shown to customers, sold, or given a public link. Upload only your own documents. We record your consent, its time and the consent version shown to you.',
        'Business reports: if someone reports a business, we store the report, its category and message, an optional reporter contact (admin-only, never shown to the seller), and a hashed IP address for spam protection.',
        'Technical: sign-in/activity timestamps and a hashed IP address on feedback submissions for spam protection. We do not sell your data or your customers\u2019 data.',
        'Voice input: if you tap “Say the sale”, speech recognition is done by your own browser. Biyani does not record, receive or store your audio — only the resulting text, exactly as if you typed it.',
      ] },
      { heading: 'Why and who sees it', body: [
        'Your records are used only to run your toolkit: invoices, reminders you send, books, proof packs you choose to share. Public invoice/receipt/proof links show only that document, to whoever holds the link.',
        'Lawful bases under the NDPA: your consent (for example KYB documents and optional features), performing our contract with you (running your account and toolkit), and legitimate interests in preventing fraud and keeping the platform safe, balanced against your rights. Where the law requires processing, we rely on that legal obligation.',
        'Service providers (processors) that process data for us: Supabase (database/auth), Vercel (hosting), Resend (transactional email), Zoho (support inbox). Admin access is limited to named operators for support, verification review and abuse handling, and verification document views are audit-logged.',
        'We do not sell personal data. We disclose verification or account records only where required by a lawful request from a court, regulator or law-enforcement agency, or to protect people from fraud or harm, and only the minimum necessary.',
      ] },
      { heading: 'Your rights', body: [
        'Export: download all your business data any time from Business → Your data (JSON and CSV).',
        'Delete: delete your account and business data from Business → Your data. Deletion is permanent and includes verification documents; export first if you need a copy (exports exclude document images). Feedback you sent is deleted with your account. Records we must keep for fraud or legal reasons may be retained where the law allows or requires.',
        `Access, correction, objection, restriction or questions: email ${SUPPORT} and we will respond within a reasonable time. Withdrawing KYB consent stops future verification use, but may mean public sharing stays disabled and records already needed for fraud or legal reasons may be kept where the law allows. You may also complain to the Nigeria Data Protection Commission.`,
      ] },
      { heading: 'Retention and security', body: [
        'Business records are kept while your account exists. Verification document images are auto-deleted 30 days after a final approval or rejection decision. If your account is frozen or a business report is under investigation, deletion is held until that is resolved, then the 30-day period runs. After deletion we keep only verification metadata (status, submission/decision dates, reviewer, document types, consent record, reasons and audit log) for fraud prevention and legal traceability. Resubmitting replaces your previous documents immediately.',
        'Passwords are handled by Supabase Auth and never stored by Biyani. Access is ownership-checked on every request; admin roles are restricted, verification documents have no public URLs, and reviews, document views, freezes, reports and document deletions are audit-logged.',
        'If we become aware of a personal-data breach likely to risk your rights, we will assess it promptly, notify the Nigeria Data Protection Commission within 72 hours where the NDPA requires, and inform affected users where required.',
      ] },
    ],
  },
  refunds: {
    title: 'Refunds & Cancellation',
    intro: 'How refunds work when Biyani never touches the money.',
    sections: [
      { heading: 'Customer payments', body: [
        'Your customers pay you directly, so refunds to customers are made by you, from your own bank or payment provider. Biyani cannot refund money it never held.',
        'If an invoice was created by mistake and no payment was recorded, cancel it in the app (invoice → Cancel invoice). Cancelled invoices show as cancelled to the customer and leave your books.',
      ] },
      { heading: 'Biyani subscriptions', body: [
        'Biyani is free for everyone until February 2027 and does not charge cards before then. Monthly charging begins in February 2027; cancellation and refund terms for paid plans will be published here before the first charge, and you will be able to cancel future renewals from your account.',
      ] },
      { heading: 'Help', body: [`Stuck on a payment dispute or a record you cannot fix? Email ${SUPPORT}.`] },
    ],
  },
}

export default function LegalPage({ page }: { page: 'terms' | 'privacy' | 'refunds' }) {
  const doc = PAGES[page]
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-20 pt-8">
      <a href="/" className="font-semibold text-emerald-700 underline">← Biyani home</a>
      <h1 className="mt-4 text-3xl font-extrabold">{doc.title}</h1>
      <p className="mt-1 text-sm text-slate-500">Last updated {UPDATED} · Biyani (biyani.com.ng)</p>
      <p className="mt-4 leading-relaxed text-slate-700">{doc.intro}</p>
      {doc.sections.map((section) => (
        <section key={section.heading} className="mt-6">
          <h2 className="text-lg font-bold">{section.heading}</h2>
          {section.body.map((paragraph) => (
            <p key={paragraph.slice(0, 40)} className="mt-2 leading-relaxed text-slate-700">{paragraph}</p>
          ))}
        </section>
      ))}
      <nav aria-label="Legal" className="mt-10 flex flex-wrap gap-4 border-t border-slate-200 pt-4 text-sm font-semibold">
        <a className="text-emerald-700 underline" href="/terms">Terms</a>
        <a className="text-emerald-700 underline" href="/privacy">Privacy</a>
        <a className="text-emerald-700 underline" href="/refunds">Refunds</a>
        <a className="text-emerald-700 underline" href={`mailto:${SUPPORT}`}>{SUPPORT}</a>
      </nav>
    </main>
  )
}
