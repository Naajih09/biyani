/**
 * Explicit demo seed (never runs automatically): creates a labelled demo
 * seller + invoices in the local dev DB so screenshots/flows can be checked.
 * Usage: npm run seed:demo
 */
process.env.AUTH_MODE = 'dev'
process.env.DEV_USER_EMAIL = 'demo@biyani.local'
const { handleApiRequest } = await import('../server/router.js')
const headers = { host: 'localhost:5173', 'x-forwarded-proto': 'http' }
await handleApiRequest('PUT', '/api/profile', {
  businessName: 'Aisha Fabrics (demo)',
  whatsapp: '08031234567',
  bankName: 'GTBank',
  accountNumber: '0123456789',
  accountName: 'Aisha Bello',
  language: 'pcm',
}, headers)
const inv = await handleApiRequest('POST', '/api/invoices', {
  customerName: 'Bello (demo)',
  customerWhatsapp: '09051234567',
  items: [
    { description: 'Ankara 6 yards', quantity: 2, unitPriceNaira: 20000 },
    { description: 'Delivery to Sabon Gari', quantity: 1, unitPriceNaira: 5000 },
  ],
  dueDate: '2026-12-29',
}, headers)
const id = (inv.body as { invoice: { id: string } }).invoice.id
await handleApiRequest('POST', `/api/invoices/${id}/payments`,
  { amountNaira: 25000, method: 'transfer' }, headers)
console.log('Demo seed done:', JSON.stringify(inv.body, null, 2).slice(0, 600))
