import { beforeAll, describe, expect, it } from 'vitest'
import { resetDbForTests, getDb } from './db.js'
import { handleApiRequest } from './router.js'
import * as repo from './repository.js'
import { resetRateLimitsForTests } from './rate-limit.js'

const headers = { host: 'biyani.test', 'x-forwarded-for': '198.51.100.7' }
const doc = (kind: string) => ({
  kind, fileName: `${kind}.jpg`,
  dataUrl: 'data:image/jpeg;base64,' +
    Buffer.from(`test-${kind}-bytes`).toString('base64'),
})
const application = (over: Record<string, unknown> = {}) => ({
  ownerFullName: 'Aisha Bello', phone: '08031234567',
  businessName: 'Aisha Fabrics', address: '12 Market Road, Kaduna',
  category: 'fabrics', bankAccountName: 'Aisha Bello',
  bankNameMatches: true, consent: true, evidenceType: 'alternative',
  documents: [doc('government_id'), doc('shop_photo'), doc('utility_bill')],
  ...over,
})

describe('KYB verification gate (SQLite, dev auth)', () => {
  let invoiceId = ''
  let publicToken = ''
  let ownerId = ''

  beforeAll(async () => {
    process.env.AUTH_MODE = 'dev'
    process.env.DEV_USER_EMAIL = 'kyb-seller@test.local'
    resetRateLimitsForTests()
    await resetDbForTests(':memory:')
    const saved = await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Aisha Fabrics', whatsapp: '08031234567',
      bankName: 'GTBank', accountNumber: '0123456789',
      accountName: 'Aisha Bello', language: 'en',
    }, headers)
    expect(saved.status).toBe(200)
    const db = await getDb()
    const user = await repo.upsertSellerUser(db, {
      email: 'kyb-seller@test.local', authProvider: 'dev',
      authSubject: 'local-dev:kyb-seller@test.local',
    })
    ownerId = user.id
  })

  it('unverified: private books/draft invoice open, public sharing gated server-side', async () => {
    const me = await handleApiRequest('GET', '/api/me', undefined, headers)
    expect((me.body as { verification: { status: string } }).verification.status)
      .toBe('unverified')

    const created = await handleApiRequest('POST', '/api/invoices', {
      customerName: 'Bello', customerWhatsapp: '09051234567',
      items: [{ description: 'Ankara', quantity: 1, unitPriceNaira: 20000 }],
    }, headers)
    expect(created.status).toBe(201)
    const inv = (created.body as { invoice: {
      id: string; publicLink: string | null
      whatsapp: { invoice: string | null }; publicToken?: string
    } }).invoice
    invoiceId = inv.id
    expect(inv.publicLink).toBeNull()
    expect(inv.whatsapp.invoice).toBeNull()
    expect(inv.publicToken).toBeUndefined()

    // Books still work privately.
    const sale = await handleApiRequest('POST', '/api/sales', {
      items: [{ description: 'Lace', quantity: 1, unitPriceNaira: 5000 }],
      paidNaira: 5000, method: 'cash',
    }, headers)
    expect(sale.status).toBe(201)

    // Reminder (carries public link) and proof-pack creation are gated.
    expect((await handleApiRequest('POST', `/api/invoices/${invoiceId}/remind`,
      { language: 'en' }, headers)).status).toBe(403)
    expect((await handleApiRequest('POST', '/api/proof-packs',
      { title: 'Loan' }, headers)).status).toBe(403)

    // Existing/guessed public link exposes no payment details.
    const db = await getDb()
    const rows = await repo.listInvoices(db, ownerId)
    publicToken = rows[0].publicToken
    const pub = await handleApiRequest('GET',
      `/api/public/invoices/${publicToken}`, undefined, headers)
    expect(pub.status).toBe(403)
    expect(JSON.stringify(pub.body)).not.toContain('0123456789')
    expect(JSON.stringify(pub.body)).not.toContain('GTBank')
    expect((pub.body as { code: string }).code).toBe('verification_required')
  })

  it('report works on a gated link; validation enforced', async () => {
    const short = await handleApiRequest('POST',
      `/api/public/invoices/${publicToken}/report`,
      { category: 'fraud', message: 'scam' }, headers)
    expect(short.status).toBe(400)
    const ok = await handleApiRequest('POST',
      `/api/public/invoices/${publicToken}/report`,
      { category: 'fraud', message: 'Seller asked for transfer to a different name.',
        reporterContact: '08030000000' }, headers)
    expect(ok.status).toBe(201)
    expect(JSON.stringify(ok.body)).not.toContain('08030000000')
  })

  it('application validation: ID, evidence combination, attestation', async () => {
    const noId = await handleApiRequest('POST', '/api/verification',
      application({ documents: [doc('shop_photo'), doc('utility_bill')] }), headers)
    expect(noId.status).toBe(400)
    const cacNoCert = await handleApiRequest('POST', '/api/verification',
      application({ evidenceType: 'cac',
        documents: [doc('government_id'), doc('shop_photo')] }), headers)
    expect(cacNoCert.status).toBe(400)
    const altIncomplete = await handleApiRequest('POST', '/api/verification',
      application({ documents: [doc('government_id'), doc('shop_photo')] }), headers)
    expect(altIncomplete.status).toBe(400)
    const noAttest = await handleApiRequest('POST', '/api/verification',
      application({ bankNameMatches: false }), headers)
    expect(noAttest.status).toBe(400)
    const noConsent = await handleApiRequest('POST', '/api/verification',
      application({ consent: false }), headers)
    expect(noConsent.status).toBe(400)
    const missingConsent = application()
    delete (missingConsent as Record<string, unknown>).consent
    expect((await handleApiRequest('POST', '/api/verification',
      missingConsent, headers)).status).toBe(400)
    const badType = await handleApiRequest('POST', '/api/verification',
      application({ documents: [
        { kind: 'government_id', fileName: 'id.exe',
          dataUrl: 'data:application/octet-stream;base64,AAAA' },
        doc('shop_photo'), doc('utility_bill')] }), headers)
    expect(badType.status).toBe(400)
  })

  it('pending still gated; non-admin cannot review or read documents', async () => {
    const submitted = await handleApiRequest('POST', '/api/verification',
      application(), headers)
    expect(submitted.status).toBe(201)
    expect((submitted.body as { verification: { status: string } })
      .verification.status).toBe('pending')
    expect((await handleApiRequest('GET',
      `/api/public/invoices/${publicToken}`, undefined, headers)).status).toBe(403)

    const db = await getDb()
    const docs = await repo.listVerificationDocuments(db, ownerId)
    expect(docs).toHaveLength(3)
    // Seller (non-admin) hitting admin routes is forbidden.
    expect((await handleApiRequest('GET', '/api/admin/verifications',
      undefined, headers)).status).toBe(403)
    expect((await handleApiRequest('GET',
      `/api/admin/verification-documents/${docs[0].id}`, undefined, headers)).status)
      .toBe(403)
    expect((await handleApiRequest('POST',
      `/api/admin/verifications/${ownerId}/review`,
      { decision: 'approve' }, headers)).status).toBe(403)
    // Seller's own verification view never contains document data.
    const mine = await handleApiRequest('GET', '/api/verification', undefined, headers)
    expect(JSON.stringify(mine.body)).not.toContain('data:image')
    expect(JSON.stringify(mine.body)).not.toContain('base64')
  })

  it('admin requests clearer docs -> rejected with reason -> resubmit -> approve', async () => {
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    const queue = await handleApiRequest('GET', '/api/admin/verifications',
      undefined, headers)
    expect(queue.status).toBe(200)
    const body = queue.body as {
      verifications: { ownerId: string; status: string;
        documents: { id: string; kind: string }[] }[]
      reports: { category: string; reporterContact: string | null }[]
    }
    const entry = body.verifications.find((v) => v.ownerId === ownerId)!
    expect(entry.status).toBe('pending')
    expect(entry.documents).toHaveLength(3)
    expect(body.reports[0].reporterContact).toBe('08030000000')

    const docView = await handleApiRequest('GET',
      `/api/admin/verification-documents/${entry.documents[0].id}`, undefined, headers)
    expect(docView.status).toBe(200)
    expect((docView.body as { document: { dataUrl: string } }).document.dataUrl)
      .toContain('data:image/jpeg;base64,')

    const noReason = await handleApiRequest('POST',
      `/api/admin/verifications/${ownerId}/review`,
      { decision: 'request_documents' }, headers)
    expect(noReason.status).toBe(400)
    const requested = await handleApiRequest('POST',
      `/api/admin/verifications/${ownerId}/review`,
      { decision: 'request_documents', note: 'Utility bill photo is blurry' }, headers)
    expect((requested.body as { verification: { status: string } })
      .verification.status).toBe('rejected')

    process.env.DEV_USER_EMAIL = 'kyb-seller@test.local'
    const mine = await handleApiRequest('GET', '/api/verification', undefined, headers)
    expect((mine.body as { verification: { reviewNote: string } })
      .verification.reviewNote).toContain('blurry')
    const resubmitted = await handleApiRequest('POST', '/api/verification',
      application({ evidenceType: 'cac',
        documents: [doc('government_id'), doc('cac_certificate')] }), headers)
    expect(resubmitted.status).toBe(201)

    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    const approved = await handleApiRequest('POST',
      `/api/admin/verifications/${ownerId}/review`,
      { decision: 'approve' }, headers)
    expect((approved.body as { verification: { status: string } })
      .verification.status).toBe('verified')
    process.env.DEV_USER_EMAIL = 'kyb-seller@test.local'
  })

  it('verified: links, badge, reminder and proof pack unlock', async () => {
    const list = await handleApiRequest('GET', '/api/invoices', undefined, headers)
    const inv = (list.body as { invoices: { publicLink: string;
      whatsapp: { invoice: string } }[] }).invoices[0]
    expect(inv.publicLink).toContain('/i/')
    expect(inv.whatsapp.invoice).toContain('wa.me')

    const pub = await handleApiRequest('GET',
      `/api/public/invoices/${publicToken}`, undefined, headers)
    expect(pub.status).toBe(200)
    expect((pub.body as { verifiedBusiness: boolean }).verifiedBusiness).toBe(true)
    expect((pub.body as { payTo: { accountNumber: string } }).payTo.accountNumber)
      .toBe('0123456789')

    expect((await handleApiRequest('POST', `/api/invoices/${invoiceId}/remind`,
      { language: 'en' }, headers)).status).toBe(200)

    const pack = await handleApiRequest('POST', '/api/proof-packs',
      { title: 'For lender' }, headers)
    expect(pack.status).toBe(201)
    const token = (pack.body as { pack: { token: string } }).pack.token
    const pubProof = await handleApiRequest('GET',
      `/api/public/proof/${token}`, undefined, headers)
    expect(pubProof.status).toBe(200)
    expect((pubProof.body as { verifiedBusiness: boolean }).verifiedBusiness).toBe(true)
    expect(JSON.stringify(pubProof.body)).not.toContain(ownerId)
  })

  it('report rate limit: hourly per-seller cap from one connection', async () => {
    // One report already filed from this IP in an earlier test.
    const second = await handleApiRequest('POST',
      `/api/public/invoices/${publicToken}/report`,
      { category: 'other', message: 'Second report with enough detail here.' }, headers)
    expect(second.status).toBe(201)
    const third = await handleApiRequest('POST',
      `/api/public/invoices/${publicToken}/report`,
      { category: 'other', message: 'Third report with enough detail here.' }, headers)
    expect(third.status).toBe(201)
    const fourth = await handleApiRequest('POST',
      `/api/public/invoices/${publicToken}/report`,
      { category: 'other', message: 'Fourth report should be rate limited.' }, headers)
    expect(fourth.status).toBe(429)
  })

  it('admin freezes from report -> public links die, private books stay; unfreeze restores', async () => {
    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    const queue = await handleApiRequest('GET', '/api/admin/verifications',
      undefined, headers)
    const report = (queue.body as { reports: { id: string; status: string }[] })
      .reports.find((r) => r.status === 'new')!
    const frozen = await handleApiRequest('POST',
      `/api/admin/reports/${report.id}/freeze`,
      { reason: 'Fraud reports under review' }, headers)
    expect(frozen.status).toBe(200)

    const pub = await handleApiRequest('GET',
      `/api/public/invoices/${publicToken}`, undefined, headers)
    expect(pub.status).toBe(403)
    expect((pub.body as { code: string }).code).toBe('seller_frozen')
    expect(JSON.stringify(pub.body)).not.toContain('0123456789')

    process.env.DEV_USER_EMAIL = 'kyb-seller@test.local'
    expect((await handleApiRequest('GET', '/api/books', undefined, headers)).status)
      .toBe(200)
    expect((await handleApiRequest('POST', '/api/verification',
      application(), headers)).status).toBe(403)

    process.env.DEV_USER_EMAIL = 'biznaajih@gmail.com'
    const unfrozen = await handleApiRequest('POST',
      `/api/admin/verifications/${ownerId}/unfreeze`, {}, headers)
    expect((unfrozen.body as { verification: { status: string } })
      .verification.status).toBe('verified')
    process.env.DEV_USER_EMAIL = 'kyb-seller@test.local'
    expect((await handleApiRequest('GET',
      `/api/public/invoices/${publicToken}`, undefined, headers)).status).toBe(200)
  })

  it('changing payment details after verification requires re-review', async () => {
    const changed = await handleApiRequest('PUT', '/api/profile', {
      businessName: 'Aisha Fabrics', whatsapp: '08031234567',
      bankName: 'OPay', accountNumber: '9876543210',
      accountName: 'Aisha Bello', language: 'en',
    }, headers)
    expect(changed.status).toBe(200)
    expect((changed.body as { reverificationRequired: boolean })
      .reverificationRequired).toBe(true)
    expect((await handleApiRequest('GET',
      `/api/public/invoices/${publicToken}`, undefined, headers)).status).toBe(403)
    const mine = await handleApiRequest('GET', '/api/verification', undefined, headers)
    expect((mine.body as { verification: { status: string } }).verification.status)
      .toBe('pending')
  })

  it('export carries status metadata, never document images; audit log written', async () => {
    const exported = await handleApiRequest('GET', '/api/account/export',
      undefined, headers)
    expect(exported.status).toBe(200)
    expect(JSON.stringify(exported.body)).not.toContain('data:image')
    expect((exported.body as { verification: { status: string } })
      .verification.status).toBe('pending')

    const db = await getDb()
    const audit = await repo.listKybAudit(db)
    const actions = audit.map((a) => a.action)
    expect(actions).toContain('kyb.submit')
    expect(actions).toContain('kyb.approve')
    expect(actions).toContain('kyb.freeze')
    expect(actions).toContain('kyb.unfreeze')
    expect(actions).toContain('kyb.document_viewed')
    expect(actions).toContain('kyb.report')
  })

  it('consent recorded; purge 30d after final decision keeps metadata only', async () => {
    const db = await getDb()
    const mine = await repo.getVerification(db, ownerId)
    expect(mine?.consentAt).toBeTruthy()
    expect(mine?.consentVersion).toBe(repo.KYB_CONSENT_VERSION)

    const makeSeller = async (email: string) => {
      const u = await repo.upsertSellerUser(db, {
        email, authProvider: 'dev', authSubject: `local-dev:${email}` })
      await repo.submitVerification(db, u.id, {
        ownerFullName: 'Test Owner', phone: '+2348031234567',
        businessName: 'Test Biz', address: '1 Market Road, Kaduna',
        category: 'fabrics', bankAccountName: 'Test Owner',
        evidenceType: 'cac', consent: true,
        documents: [
          { kind: 'government_id', fileName: 'id.jpg', mimeType: 'image/jpeg',
            sizeBytes: 10, dataUrl: 'data:image/jpeg;base64,AAAA' },
          { kind: 'cac_certificate', fileName: 'cac.jpg', mimeType: 'image/jpeg',
            sizeBytes: 10, dataUrl: 'data:image/jpeg;base64,BBBB' },
        ],
      })
      return u.id
    }
    const backdate = async (id: string, days: number) => {
      const when = new Date(Date.now() - days * 86400_000).toISOString()
      await db.query(
        'UPDATE seller_verifications SET "decidedAt" = ?, "reviewedAt" = ? WHERE "ownerId" = ?',
        [when, when, id])
    }

    // Final approval 31 days ago -> images purged, metadata retained.
    const approvedId = await makeSeller('kyb-purge@test.local')
    await repo.reviewVerification(db, 'biznaajih@gmail.com', approvedId, 'approve', null)
    await backdate(approvedId, 31)
    let purged = await repo.purgeExpiredVerificationDocuments(db)
    expect(purged.documents).toBeGreaterThanOrEqual(2)
    expect(await repo.listVerificationDocuments(db, approvedId)).toHaveLength(0)
    const after = await repo.getVerification(db, approvedId)
    expect(after?.status).toBe('verified')
    expect(after?.documentsDeletedAt).toBeTruthy()
    expect(after?.documentKinds).toContain('government_id')
    expect(after?.consentVersion).toBe(repo.KYB_CONSENT_VERSION)
    expect(after?.reviewedBy).toBe('biznaajih@gmail.com')
    // Idempotent second run purges nothing for this seller.
    purged = await repo.purgeExpiredVerificationDocuments(db)
    expect(await repo.listVerificationDocuments(db, approvedId)).toHaveLength(0)

    // Pending and request-clearer-docs are never purged.
    const pendingId = await makeSeller('kyb-pending@test.local')
    await backdate(pendingId, 60)
    const clearerId = await makeSeller('kyb-clearer@test.local')
    await repo.reviewVerification(db, 'biznaajih@gmail.com', clearerId,
      'request_documents', 'Blurry ID')
    const clearer = await repo.getVerification(db, clearerId)
    expect(clearer?.status).toBe('rejected')
    expect(clearer?.decidedAt).toBeNull()
    await db.query(
      'UPDATE seller_verifications SET "reviewedAt" = ? WHERE "ownerId" = ?',
      [new Date(Date.now() - 60 * 86400_000).toISOString(), clearerId])
    await repo.purgeExpiredVerificationDocuments(db)
    expect(await repo.listVerificationDocuments(db, pendingId)).toHaveLength(2)
    expect(await repo.listVerificationDocuments(db, clearerId)).toHaveLength(2)

    // Frozen / legal hold blocks purge; clock restarts at unfreeze.
    const frozenId = await makeSeller('kyb-frozen@test.local')
    await repo.reviewVerification(db, 'biznaajih@gmail.com', frozenId, 'approve', null)
    await backdate(frozenId, 31)
    await repo.freezeSeller(db, 'biznaajih@gmail.com', frozenId, 'Fraud review')
    await repo.purgeExpiredVerificationDocuments(db)
    expect(await repo.listVerificationDocuments(db, frozenId)).toHaveLength(2)
    await repo.unfreezeSeller(db, 'biznaajih@gmail.com', frozenId)
    await repo.purgeExpiredVerificationDocuments(db)
    expect(await repo.listVerificationDocuments(db, frozenId)).toHaveLength(2)
    await repo.purgeExpiredVerificationDocuments(
      db, new Date(Date.now() + 31 * 86400_000))
    expect(await repo.listVerificationDocuments(db, frozenId)).toHaveLength(0)

    // Open report holds purge; reviewing it restarts the 30-day clock.
    const reportedId = await makeSeller('kyb-reported@test.local')
    await repo.reviewVerification(db, 'biznaajih@gmail.com', reportedId, 'approve', null)
    await backdate(reportedId, 31)
    const report = await repo.createBusinessReport(db, {
      ownerId: reportedId, invoiceId: null, source: 'invoice',
      category: 'fraud', message: 'Paid and goods never arrived here.',
      reporterContact: null, ipHash: null })
    await repo.purgeExpiredVerificationDocuments(db)
    expect(await repo.listVerificationDocuments(db, reportedId)).toHaveLength(2)
    await repo.reviewBusinessReport(db, 'biznaajih@gmail.com', report.id)
    await repo.purgeExpiredVerificationDocuments(db)
    expect(await repo.listVerificationDocuments(db, reportedId)).toHaveLength(2)
    await repo.purgeExpiredVerificationDocuments(
      db, new Date(Date.now() + 31 * 86400_000))
    expect(await repo.listVerificationDocuments(db, reportedId)).toHaveLength(0)

    const actions = (await repo.listKybAudit(db, 200)).map((a) => a.action)
    expect(actions).toContain('kyb.documents_purged')
  })

})
