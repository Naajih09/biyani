import { getDb } from './db.js'
import * as repo from './repository.js'

const TEST_DOC = {
  fileName: 'test-document.jpg', mimeType: 'image/jpeg', sizeBytes: 24,
  dataUrl: 'data:image/jpeg;base64,' +
    Buffer.from('test-document-bytes').toString('base64'),
}

/** Test-only: run a seller through KYB submit + admin approve so public
 *  sharing tests exercise the verified path. Never used in production. */
export async function verifySellerForTests(email: string): Promise<string> {
  const db = await getDb()
  const user = await repo.upsertSellerUser(db, {
    email, authProvider: 'dev', authSubject: `local-dev:${email}`,
  })
  await repo.submitVerification(db, user.id, {
    ownerFullName: 'Test Owner', phone: '2348031234567',
    businessName: 'Test Business', address: '1 Test Street, Kaduna',
    category: 'retail', bankAccountName: 'Test Owner', evidenceType: 'cac', consent: true,
    documents: [
      { kind: 'government_id', ...TEST_DOC },
      { kind: 'cac_certificate', ...TEST_DOC },
    ],
  })
  await repo.reviewVerification(db, 'biznaajih@gmail.com', user.id, 'approve', null)
  return user.id
}
