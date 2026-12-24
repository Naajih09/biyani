import { FormEvent, useEffect, useState } from 'react'
import {
  api, type Profile, type Verification, type VerificationDocumentMeta,
} from '../lib/api.js'
import { cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from './ui.js'
import type { Lang } from '../../shared/templates.js'

/**
 * KYB verification (seller side). Private books stay open; admin
 * verification unlocks public invoice/receipt/proof sharing + badge.
 * Documents go to private DB storage, admin-only — never public URLs.
 * Translations: EN + Pidgin/Hausa/Yoruba/Igbo (native review still needed).
 */

const S: Record<Lang, Record<string, string>> = {
  en: {
    title: 'Business verification', verified: 'Verified Business',
    verifiedBody: 'Admin has verified your business. Your public invoices, receipts and proof packs carry the Verified Business badge.',
    pending: 'Verification pending',
    pendingBody: 'Admin is reviewing your documents. Keep using your books — public sharing unlocks after approval.',
    rejected: 'Verification needs attention', frozen: 'Account frozen',
    frozenBody: 'Public links are disabled. Contact support@biyani.com.ng.',
    unverified: 'Verify to share public links',
    intro: 'You can use books, stock and draft invoices now. To share public invoice/receipt links, payment details or proof packs, Biyani admin must verify your business first. This protects customers and your brand from fake businesses.',
    owner: 'Owner full name', phone: 'Owner phone number (WhatsApp)',
    business: 'Business name', address: 'Business address / location',
    category: 'Business category (e.g. fabrics, provisions, salon)',
    bankName: 'Bank account name (name on the account customers pay)',
    attest: 'I confirm this bank account name matches me or my business, and the documents are true.',
    evidence: 'Business evidence', cac: 'I have CAC registration',
    alternative: 'No CAC — shop photo + utility bill / association letter',
    govId: 'Government ID photo/PDF (owner)',
    cacDoc: 'CAC certificate photo/PDF',
    shopPhoto: 'Shop / stall photo',
    utility: 'Utility bill photo/PDF (optional if association letter added)',
    association: 'Market association letter photo/PDF (optional if utility bill added)',
    privacy: 'Privacy: documents are stored privately and seen only by Biyani admin for verification, fraud prevention and legal traceability. They are never shown to customers or made public. Document images are auto-deleted 30 days after a final decision; verification metadata is kept for fraud/legal traceability.',
    submit: 'Submit for verification', resubmit: 'Resubmit documents',
    submitting: 'Submitting…', choose: 'Take / choose file', chosen: 'Chosen',
    submittedDocs: 'Documents submitted',
    consent: 'I consent to Biyani collecting and using these documents only for business verification, fraud prevention and legal compliance. Only Biyani admin can see them. Document images are auto-deleted 30 days after a final decision (kept longer only if my account is frozen or a report is under investigation).',
    minimise: 'We never ask for your BVN. You may cover unrelated numbers on a document, but your ID name, photo and ID number must be readable for review. Upload only your own documents.',
    docsDeleted: 'Document images deleted for privacy. Verification record kept.',
    docsUntil: 'Document images auto-delete after',
  },
  pcm: {
    title: 'Business verification', verified: 'Verified Business',
    verifiedBody: 'Admin don verify your business. Your public invoice, receipt and proof pack go carry Verified Business badge.',
    pending: 'Verification dey pending',
    pendingBody: 'Admin dey check your documents. Continue dey use your books — public sharing go open after approval.',
    rejected: 'Verification need attention', frozen: 'Account don freeze',
    frozenBody: 'Public links no dey work. Contact support@biyani.com.ng.',
    unverified: 'Verify before you share public links',
    intro: 'You fit use books, stock and draft invoice now. To share public invoice/receipt link, payment details or proof pack, Biyani admin must verify your business first. Na to protect customers and your brand from fake business.',
    owner: 'Owner full name', phone: 'Owner phone number (WhatsApp)',
    business: 'Business name', address: 'Business address / location',
    category: 'Business category (e.g. fabrics, provisions, salon)',
    bankName: 'Bank account name (name for account wey customers dey pay)',
    attest: 'I confirm say this bank account name na me or my business, and documents na true.',
    evidence: 'Business evidence', cac: 'I get CAC registration',
    alternative: 'No CAC — shop photo + utility bill / association letter',
    govId: 'Government ID photo/PDF (owner)',
    cacDoc: 'CAC certificate photo/PDF',
    shopPhoto: 'Shop / stall photo',
    utility: 'Utility bill photo/PDF (optional if association letter dey)',
    association: 'Market association letter photo/PDF (optional if utility bill dey)',
    privacy: 'Privacy: documents dey private, na only Biyani admin go see am for verification, fraud prevention and legal traceability. Customers no go ever see am. No upload document wey no be your own.',
    submit: 'Submit for verification', resubmit: 'Resubmit documents',
    submitting: 'Dey submit…', choose: 'Take / choose file', chosen: 'Don choose',
    submittedDocs: 'Documents wey you submit',
    consent: 'I agree make Biyani collect and use these documents only for business verification, fraud prevention and legal compliance. Na only Biyani admin go see am. Document images go auto-delete 30 days after final decision (except if account freeze or report dey under investigation).',
    minimise: 'We no go ever ask your BVN. You fit cover numbers wey no concern, but ID name, photo and ID number must clear for review. Upload only your own documents.',
    docsDeleted: 'Document images don delete for privacy. Verification record still dey.',
    docsUntil: 'Document images go auto-delete after',
  },
  ha: {
    title: 'Tabbatar da kasuwanci', verified: 'Kasuwanci da aka tabbatar',
    verifiedBody: 'Admin ya tabbatar da kasuwancinka. Rasitoci da proof pack dinka za su nuna alamar Verified Business.',
    pending: 'Ana jiran tabbatarwa',
    pendingBody: 'Admin yana duba takardunka. Ci gaba da amfani da littafin kudi — raba link zai bude bayan amincewa.',
    rejected: 'Tabbatarwa na bukatar kulawa', frozen: 'An daskarar da asusu',
    frozenBody: 'Link din jama\'a ba sa aiki. Tuntubi support@biyani.com.ng.',
    unverified: 'Tabbatar kafin raba link din jama\'a',
    intro: 'Za ka iya amfani da littafin kudi, kaya da rasiti na sirri yanzu. Don raba rasiti, bayanan biya ko proof pack ga jama\'a, dole admin na Biyani ya tabbatar da kasuwancinka tukuna.',
    owner: 'Cikakken sunan mai kasuwanci', phone: 'Lambar wayar mai kasuwanci (WhatsApp)',
    business: 'Sunan kasuwanci', address: 'Adireshin kasuwanci / wuri',
    category: 'Nau\'in kasuwanci (misali yadi, kayan abinci, salon)',
    bankName: 'Sunan asusun banki (sunan da abokan ciniki ke biya)',
    attest: 'Na tabbatar sunan asusun banki nawa ne ko na kasuwancina, takardun kuma gaskiya ne.',
    evidence: 'Shaidar kasuwanci', cac: 'Ina da rajistar CAC',
    alternative: 'Babu CAC — hoton shago + takardar wuta / wasikar kungiya',
    govId: 'Hoton/PDF na katin shaida na gwamnati (mai kasuwanci)',
    cacDoc: 'Hoton/PDF na takardar CAC',
    shopPhoto: 'Hoton shago / rumfa',
    utility: 'Hoton/PDF na takardar wuta (zabi idan akwai wasikar kungiya)',
    association: 'Hoton/PDF na wasikar kungiyar kasuwa (zabi idan akwai takardar wuta)',
    privacy: 'Sirri: takardu na sirri ne, admin na Biyani kadai zai gani don tabbatarwa da hana zamba. Ba za a nuna wa abokan ciniki ba.',
    submit: 'Aika don tabbatarwa', resubmit: 'Sake aika takardu',
    submitting: 'Ana aikawa…', choose: 'Dauki / zabi fayil', chosen: 'An zaba',
    submittedDocs: 'Takardun da aka aika',
    consent: 'Na amince Biyani ya karbi wadannan takardu don tabbatar da kasuwanci, hana zamba da bin doka kawai. Admin kadai zai gani. Hotunan takardu za a goge bayan kwana 30 da hukunci na karshe (sai idan an daskarar ko ana binciken rahoton zamba).',
    minimise: 'Ba za mu taba neman BVN dinka ba. Za ka iya rufe lambobi marasa alaka, amma suna, hoto da lambar ID dole su bayyana. Ka aika takardunka kawai.',
    docsDeleted: 'An goge hotunan takardu don sirri. Bayanan tabbatarwa na nan.',
    docsUntil: 'Za a goge hotunan takardu bayan',
  },
  yo: {
    title: 'Ijẹrisi isowo', verified: 'Isowo ti a ti jẹrisi',
    verifiedBody: 'Admin ti jẹrisi isowo re. Iwe owo, risiti ati proof pack re yoo ni ami Verified Business.',
    pending: 'Ijẹrisi n duro',
    pendingBody: 'Admin n ye awon iwe re wo. Ma lo iwe akosile re — pinpin link yoo si lẹhin ifọwọsi.',
    rejected: 'Ijẹrisi nilo akiyesi', frozen: 'A ti di akanti duro',
    frozenBody: 'Awon link gbangba ko sise. Kan si support@biyani.com.ng.',
    unverified: 'Jẹrisi ki o to pin link gbangba',
    intro: 'O le lo iwe akosile, oja ati iwe owo ikọkọ bayi. Lati pin iwe owo/risiti, alaye isanwo tabi proof pack, admin Biyani gbodo jẹrisi isowo re koko.',
    owner: 'Oruko kikun eni to ni isowo', phone: 'Nomba foonu eni to ni isowo (WhatsApp)',
    business: 'Oruko isowo', address: 'Adiresi isowo / ipo',
    category: 'Iru isowo (fun apere aso, ounje, salon)',
    bankName: 'Oruko akanti banki (oruko ti awon onibara n san si)',
    attest: 'Mo jẹrisi pe oruko akanti banki yii je temi tabi ti isowo mi, awon iwe naa si je otito.',
    evidence: 'Eri isowo', cac: 'Mo ni iforukosile CAC',
    alternative: 'Ko si CAC — foto ile itaja + iwe ina / leta egbe oja',
    govId: 'Foto/PDF ID ijoba (eni to ni isowo)',
    cacDoc: 'Foto/PDF iwe eri CAC',
    shopPhoto: 'Foto ile itaja / ibuduro',
    utility: 'Foto/PDF iwe ina (aṣayan ti leta egbe ba wa)',
    association: 'Foto/PDF leta egbe oja (aṣayan ti iwe ina ba wa)',
    privacy: 'Asiri: awon iwe wa ni ikọkọ, admin Biyani nikan ni yoo ri won fun ijẹrisi ati idena jegudujera. A ko ni fi won han awon onibara.',
    submit: 'Fi sile fun ijẹrisi', resubmit: 'Tun fi awon iwe sile',
    submitting: 'N fi sile…', choose: 'Ya / yan faili', chosen: 'Ti yan',
    submittedDocs: 'Awon iwe ti a fi sile',
    consent: 'Mo gba pe Biyani le gba awon iwe wonyi fun ijẹrisi isowo, idena jegudujera ati ibamu ofin nikan. Admin Biyani nikan ni yoo ri won. A o pa foto iwe re laifọwọyi ojo 30 lẹhin ipinnu ikẹhin (ayafi ti akanti ba di tabi iwadii ijabọ n lọ).',
    minimise: 'A ko ni beere BVN re lailai. O le bo awon nomba ti ko kan, sugbon oruko, foto ati nomba ID gbodo han kedere. Fi awon iwe tire nikan sile.',
    docsDeleted: 'A ti pa foto iwe re fun asiri. Akosile ijẹrisi wa.',
    docsUntil: 'Foto iwe yoo pare laifọwọyi lẹhin',
  },
  ig: {
    title: 'Nkwenye azumahia', verified: 'Azumahia akwenyere',
    verifiedBody: 'Admin akwenyela azumahia gi. Akwukwo ugwo, risiti na proof pack gi ga-enwe akara Verified Business.',
    pending: 'Nkwenye na-eche',
    pendingBody: 'Admin na-enyocha akwukwo gi. Jiri akwukwo ego gi — ikesa link ga-emepe mgbe akwenyere.',
    rejected: 'Nkwenye choro nlebara anya', frozen: 'Akwusila akauntu',
    frozenBody: 'Link ndi oha anaghi aru oru. Kpọtụrụ support@biyani.com.ng.',
    unverified: 'Kwenye tupu ikesa link ndi oha',
    intro: 'I nwere ike iji akwukwo ego, ngwa ahia na akwukwo ugwo nzuzo ugbu a. Iji kesa akwukwo ugwo/risiti, nkowa ugwo ma obu proof pack, admin Biyani ga-ekwenye azumahia gi mbu.',
    owner: 'Aha zuru ezu nke onye nwe azumahia', phone: 'Nomba ekwentị onye nwe ya (WhatsApp)',
    business: 'Aha azumahia', address: 'Adreesị azumahia / ebe',
    category: 'Udi azumahia (dika akwa, nri, salon)',
    bankName: 'Aha akauntu bank (aha ndi ahia na-akwu ugwo)',
    attest: 'Ekwenyere m na aha akauntu bank a bu nke m ma obu azumahia m, akwukwo ndi a bu eziokwu.',
    evidence: 'Ihe akaebe azumahia', cac: 'Enwere m ndebanye CAC',
    alternative: 'Enweghi CAC — foto ulo ahia + akwukwo oku / leta otu ahia',
    govId: 'Foto/PDF ID gọọmentị (onye nwe ya)',
    cacDoc: 'Foto/PDF asambodo CAC',
    shopPhoto: 'Foto ulo ahia / ebe ahia',
    utility: 'Foto/PDF akwukwo oku (nhọrọ ma leta otu di)',
    association: 'Foto/PDF leta otu ahia (nhọrọ ma akwukwo oku di)',
    privacy: 'Nzuzo: akwukwo di na nzuzo, naanị admin Biyani ga-ahu ha maka nkwenye na igbochi aghugho. Agaghi egosi ndi ahia ha.',
    submit: 'Zipu maka nkwenye', resubmit: 'Zipughachi akwukwo',
    submitting: 'Na-ezipu…', choose: 'See / họrọ faịlụ', chosen: 'Ahọpụtala',
    submittedDocs: 'Akwukwo ezitere',
    consent: 'Ekwenyere m ka Biyani nakota ma jiri akwukwo ndi a naanị maka nkwenye azumahia, igbochi aghugho na irube isi n’iwu. Naanị admin Biyani ga-ahu ha. A ga-ehichapu foto akwukwo ụbọchị 30 mgbe mkpebi ikpeazụ (ma ewezuga ma akauntu akwusila ma obu nyocha mkpesa na-aga).',
    minimise: 'Anyị agaghị aju BVN gi. I nwere ike ikpuchi nomba ndị na-emetụtaghị, mana aha, foto na nomba ID ga-apụta ìhè. Zipu naanị akwukwo nke gi.',
    docsDeleted: 'Ehichapula foto akwukwo maka nzuzo. Ndekọ nkwenye dị.',
    docsUntil: 'Foto akwukwo ga-ehichapu mgbe',
  },
}

type DocKind = 'government_id' | 'cac_certificate' | 'shop_photo'
  | 'utility_bill' | 'association_letter'

async function fileToDocument(file: File): Promise<{ dataUrl: string; fileName: string }> {
  if (file.type === 'application/pdf') {
    if (file.size > 1_500_000) throw new Error('PDF must be under 1.5MB')
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('Could not read that file'))
      reader.readAsDataURL(file)
    })
    return { dataUrl, fileName: file.name }
  }
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) throw new Error('Upload a photo (JPEG/PNG/WebP) or PDF')
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), fileName: file.name }
}

export default function VerificationCard({ lang, profile, verification, onChanged }: {
  lang: Lang
  profile: Profile
  verification: Verification | null
  onChanged: () => Promise<void>
}) {
  const t = S[lang] ?? S.en
  const [current, setCurrent] = useState<Verification | null>(verification)
  const [documents, setDocuments] = useState<VerificationDocumentMeta[]>([])
  const [form, setForm] = useState({
    ownerFullName: verification?.ownerFullName ?? '',
    phone: verification?.phone ?? profile.whatsapp ?? '',
    businessName: verification?.businessName ?? profile.businessName ?? '',
    address: verification?.address ?? '',
    category: verification?.category ?? '',
    bankAccountName: verification?.bankAccountName ?? profile.accountName ?? '',
    evidenceType: (verification?.evidenceType === 'alternative'
      ? 'alternative' : 'cac') as 'cac' | 'alternative',
    attest: false,
    consent: false,
  })
  const [files, setFiles] = useState<Partial<Record<DocKind,
    { dataUrl: string; fileName: string }>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => { setCurrent(verification) }, [verification])
  useEffect(() => {
    api.verification().then((r) => {
      setCurrent(r.verification); setDocuments(r.documents)
    }).catch(() => {})
  }, [])

  const status = current?.status ?? 'unverified'

  async function pick(kind: DocKind, file: File | undefined) {
    if (!file) return
    setError('')
    try {
      const doc = await fileToDocument(file)
      setFiles((f) => ({ ...f, [kind]: doc }))
    } catch (e) { setError((e as Error).message) }
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const docs = (Object.entries(files) as [DocKind, { dataUrl: string; fileName: string }][])
        .map(([kind, d]) => ({ kind, fileName: d.fileName, dataUrl: d.dataUrl }))
      const r = await api.submitVerification({
        ownerFullName: form.ownerFullName, phone: form.phone,
        businessName: form.businessName, address: form.address,
        category: form.category, bankAccountName: form.bankAccountName,
        bankNameMatches: form.attest, consent: form.consent,
        evidenceType: form.evidenceType,
        documents: docs,
      })
      setCurrent(r.verification); setNotice(r.message); setFiles({})
      const fresh = await api.verification().catch(() => null)
      if (fresh) setDocuments(fresh.documents)
      await onChanged()
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  const docField = (kind: DocKind, label: string, required: boolean) => (
    <div key={kind}>
      <span className={`${labelCls} mt-3`}>{label}{required ? ' *' : ''}</span>
      <label className={`${ghostBtn} w-full cursor-pointer`}>
        {files[kind] ? `${t.chosen}: ${files[kind]!.fileName}` : t.choose}
        <input type="file" accept="image/*,application/pdf" className="hidden"
          aria-label={label}
          onChange={(e) => void pick(kind, e.target.files?.[0])} />
      </label>
    </div>
  )

  const textField = (key: keyof typeof form, label: string,
    props: Record<string, string> = {}) => (
    <>
      <label className={`${labelCls} mt-3`} htmlFor={`kyb-${key}`}>{label} *</label>
      <input id={`kyb-${key}`} className={inputCls} required
        value={form[key] as string}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </>
  )

  return (
    <section className={`${cardCls} mt-4`} aria-label={t.title}>
      <h2 className="text-xl font-extrabold">{t.title}</h2>
      {status === 'verified' && (
        <div className="mt-3 rounded-2xl bg-emerald-50 p-4">
          <p className="inline-flex min-h-11 items-center rounded-full bg-emerald-700 px-4 font-bold text-white">
            ✓ {t.verified}
          </p>
          <p className="mt-2 text-sm text-emerald-900">{t.verifiedBody}</p>
        </div>
      )}
      {status === 'pending' && (
        <div className="mt-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-bold">{t.pending}</p>
          <p className="mt-1">{t.pendingBody}</p>
          {current?.reviewNote && <p className="mt-1 font-semibold">{current.reviewNote}</p>}
        </div>
      )}
      {status === 'frozen' && (
        <div className="mt-3 rounded-2xl bg-rose-50 p-4 text-sm text-rose-800">
          <p className="font-bold">{t.frozen}</p>
          <p className="mt-1">{t.frozenBody}</p>
          {current?.frozenReason && <p className="mt-1">{current.frozenReason}</p>}
        </div>
      )}
      {(status === 'unverified' || status === 'rejected') && (
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          <strong className="text-slate-800">
            {status === 'rejected' ? t.rejected : t.unverified}.
          </strong>{' '}{t.intro}
        </p>
      )}
      {status === 'rejected' && current?.reviewNote && (
        <p className="mt-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">
          {current.reviewNote}
        </p>
      )}
      {documents.length > 0 && status !== 'unverified' && (
        <div className="mt-3 text-sm text-slate-600">
          <p className="font-semibold text-slate-700">{t.submittedDocs}</p>
          <ul className="mt-1 list-disc pl-5">
            {documents.map((d) => (
              <li key={d.id}>{d.kind.replaceAll('_', ' ')} · {d.fileName}</li>
            ))}
          </ul>
        </div>
      )}
      {current?.documentsDeletedAt && (
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
          {t.docsDeleted} ({new Date(current.documentsDeletedAt).toLocaleDateString('en-NG')})
        </p>
      )}
      {!current?.documentsDeletedAt && current?.documentsRetainedUntil && (
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
          {t.docsUntil} {new Date(current.documentsRetainedUntil).toLocaleDateString('en-NG')}.
        </p>
      )}
      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}

      {status !== 'verified' && status !== 'frozen' && (
        <form onSubmit={submit}>
          {textField('ownerFullName', t.owner, { autoComplete: 'name' })}
          {textField('phone', t.phone, { inputMode: 'tel', placeholder: '0803 123 4567' })}
          {textField('businessName', t.business)}
          {textField('address', t.address, { placeholder: 'Shop address, area, city, state' })}
          {textField('category', t.category)}
          {textField('bankAccountName', t.bankName)}
          <fieldset className="mt-4">
            <legend className={labelCls}>{t.evidence} *</legend>
            <label className="mt-1 flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input type="radio" name="kyb-evidence" className="h-5 w-5"
                checked={form.evidenceType === 'cac'}
                onChange={() => setForm({ ...form, evidenceType: 'cac' })} />
              {t.cac}
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input type="radio" name="kyb-evidence" className="h-5 w-5"
                checked={form.evidenceType === 'alternative'}
                onChange={() => setForm({ ...form, evidenceType: 'alternative' })} />
              {t.alternative}
            </label>
          </fieldset>
          {docField('government_id', t.govId, true)}
          {form.evidenceType === 'cac'
            ? docField('cac_certificate', t.cacDoc, true)
            : <>
                {docField('shop_photo', t.shopPhoto, true)}
                {docField('utility_bill', t.utility, false)}
                {docField('association_letter', t.association, false)}
              </>}
          <label className="mt-4 flex min-h-11 items-start gap-2 text-sm font-semibold">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" required
              checked={form.attest}
              onChange={(e) => setForm({ ...form, attest: e.target.checked })} />
            {t.attest}
          </label>
          <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            {t.privacy} {t.minimise}
          </p>
          <label className="mt-3 flex min-h-11 items-start gap-2 text-sm font-semibold">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" required
              checked={form.consent}
              onChange={(e) => setForm({ ...form, consent: e.target.checked })} />
            {t.consent}
          </label>
          <button className={`${primaryBtn} mt-4 w-full`} disabled={busy}>
            {busy ? t.submitting
              : status === 'rejected' || status === 'pending' ? t.resubmit : t.submit}
          </button>
        </form>
      )}
    </section>
  )
}
