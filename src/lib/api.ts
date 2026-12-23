import type { Lang } from '../../shared/templates.js'

export interface Profile {
  id: string
  businessName: string
  whatsapp: string
  bankName: string | null
  accountNumber: string | null
  accountName: string | null
  paymentLink: string | null
  language: Lang
}

export interface InvoiceItem {
  id: string
  description: string
  quantity: number
  unitPriceKobo: number
  lineTotalKobo: number
}

export interface Payment {
  id: string
  amountKobo: number
  method: string
  note: string | null
  paidAt: string
}

export interface Invoice {
  id: string
  number: string
  totalKobo: number
  discountKobo: number
  voidedAt?: string | null
  voidReason?: string | null
  dueDate: string | null
  note: string | null
  createdAt: string
  customer: { id: string; name: string; whatsapp: string }
  items: InvoiceItem[]
  payments: Payment[]
  math: {
    subtotalKobo: number
    discountKobo: number
    totalKobo: number
    paidKobo: number
    balanceKobo: number
    status: 'unpaid' | 'part_paid' | 'paid' | 'overdue' | 'void'
    isOverdue: boolean
  }
  publicLink: string
  receiptLink: string
  whatsapp: { invoice: string; reminder: string; receipt: string }
  messages: { invoice: string; reminder: string; receipt: string }
}

export interface Product {
  id: string; name: string; unit: string; costKobo: number; sellKobo: number
  stockQty: number; lowStockThreshold: number
}
export interface Sale {
  id: string; customerName: string | null; totalKobo: number; costKobo: number
  paidKobo: number; method: string; source: string; soldAt: string
}
export interface Expense {
  id: string; category: string; description: string; amountKobo: number; method: string; spentAt: string
}
export interface PeriodSummary {
  salesKobo: number; costKobo: number; grossProfitKobo: number; expensesKobo: number
  netProfitKobo: number; marginPercent: number | null; collectedKobo: number; saleCount: number
}
export interface BooksSummary {
  today: PeriodSummary; week: PeriodSummary; month: PeriodSummary
  lowStock: Product[]; stockValueKobo: number; productCount: number
}
export interface DayClose {
  id: string; closeDate: string; cashKobo: number; transferKobo: number; posKobo: number
  countedKobo: number; recordedSalesKobo: number; recordedCollectedKobo: number
  expensesKobo: number; gapKobo: number; status: string; note: string | null; message?: string
}
export interface ReceiptPhotoMeta {
  id: string; kind: string; refId: string | null; fileName: string; mimeType: string
  sizeBytes: number; ocrEngine: string; createdAt: string
}
export interface AskAnswer {
  intent: string; period: string; language: string; answer: string
  facts: Record<string, number | string | null>; engine: string; suggestions: string[]
}
export interface Dashboard {
  outstandingKobo: number
  overdueCount: number
  paidThisMonthKobo: number
  invoiceCount: number
  dueSoon: Invoice[]
  books?: BooksSummary | null
  debtorsKobo?: number
}

export interface PublicInvoice {
  number: string
  businessName: string
  sellerWhatsapp: string | null
  customerName: string
  items: InvoiceItem[]
  subtotalKobo: number
  discountKobo: number
  totalKobo: number
  paidKobo: number
  balanceKobo: number
  status: string
  voided?: boolean
  dueDate: string | null
  note: string | null
  createdAt: string
  payments: { amountKobo: number; method: string; paidAt: string }[]
  payTo: {
    bankName: string | null
    accountNumber: string | null
    accountName: string | null
    paymentLink: string | null
  } | null
  stamped?: string
}

export interface CreditFactor { key: string; label: string; points: number; maxPoints: number; explanation: string }
export interface CreditReadiness { score: number; band: string; bandLabel: string; factors: CreditFactor[]; disclaimer: string }
export interface ProofSnapshot {
  businessName: string; generatedAt: string; firstRecordDate: string | null; monthsActive: number
  totals: { salesKobo: number; collectedKobo: number; outstandingKobo: number; costKobo: number;
    expensesKobo: number; netProfitKobo: number; saleCount: number; expenseCount: number }
  monthly: { month: string; salesKobo: number; collectedKobo: number; expensesKobo: number; netProfitKobo: number; saleCount: number }[]
  debtors: { invoiceCount: number; paidInvoiceCount: number; partPaidCount: number; invoicedKobo: number;
    invoiceCollectedKobo: number; invoiceOutstandingKobo: number; collectionRatePercent: number | null }
  stock: { productCount: number; stockValueKobo: number; lowStockCount: number }
  dayCloses: { count: number; balancedCount: number }
  credit: CreditReadiness; note: string
}
export interface ProofPackMeta {
  id: string; token: string; title: string | null; viewCount: number
  revokedAt: string | null; createdAt: string; generatedAt: string
  link: string; message: string; whatsappShare: string
}
export interface ProductMargin {
  productId: string | null; name: string; unit: string; costKobo: number; sellKobo: number
  marginPercent: number | null; profitPerUnitKobo: number; flag: string; suggestedPriceKobo: number | null
}
export interface PriceSuggestion {
  suggestedPriceKobo: number; exactPriceKobo: number; profitPerUnitKobo: number
  actualMarginPercent: number; explanation: string
}

export interface FeedbackItem {
  id: string; ownerId: string | null; name: string | null; email: string | null
  rating: number | null; category: string; message: string; status: string
  source: string; createdAt: string
}

export interface AdminUser {
  id: string; email: string; name: string | null
  businessName: string | null; language: string | null
  createdAt: string; lastSeenAt: string | null; lastActivityAt: string | null
  invoiceCount: number; saleCount: number; expenseCount: number
  productCount: number; customerCount: number; feedbackCount: number
  invoicedKobo: number; salesKobo: number
}
export interface AdminActivity {
  type: string; label: string; email: string | null
  businessName: string | null; amountKobo: number | null; createdAt: string
}
export interface AdminOverview {
  generatedAt: string
  totals: {
    users: number; businesses: number; signups7d: number; signups30d: number
    activeUsers7d: number; invoices: number; invoicedKobo: number
    sales: number; salesKobo: number; collectedKobo: number
    booksEntries: number; expenses: number; products: number; customers: number
    dayCloses: number; proofPacks: number; feedback: number
    averageRating: number | null
  }
  users: AdminUser[]
  activity: AdminActivity[]
  me: { email: string; role: 'super_admin' | 'admin' }
  admins: AdminRoleRow[]
  audit: AdminAuditRow[]
}
export interface AdminRoleRow {
  email: string; role: 'super_admin' | 'admin'; grantedBy: string | null
  createdAt: string; updatedAt: string
}
export interface AdminAuditRow {
  id: string; actorEmail: string; targetEmail: string
  action: 'grant' | 'revoke'; createdAt: string
}

let accessToken: string | null = null
export function setAccessToken(token: string | null) {
  accessToken = token
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      ...(init?.headers ?? {}),
    },
  })
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
  return body as T
}

export const api = {
  me: () => request<{ user: { email: string; name: string | null }; profile: Profile | null }>('/api/me'),
  saveProfile: (input: Record<string, unknown>) =>
    request<{ profile: Profile }>('/api/profile', { method: 'PUT', body: JSON.stringify(input) }),
  dashboard: () => request<Dashboard>('/api/dashboard'),
  invoices: () => request<{ invoices: Invoice[] }>('/api/invoices'),
  createInvoice: (input: Record<string, unknown>) =>
    request<{ invoice: Invoice }>('/api/invoices', { method: 'POST', body: JSON.stringify(input) }),
  addPayment: (id: string, amountNaira: number, method: string) =>
    request<{ invoice: Invoice }>(`/api/invoices/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify({ amountNaira, method }),
    }),
  remind: (id: string, language: Lang) =>
    request<{ whatsappLink: string; message: string }>(`/api/invoices/${id}/remind`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),
  alertCheck: (text: string, expectedNaira?: number) =>
    request<{
      verdict: string
      signals: { level: string; text: string }[]
      amountsFoundKobo: number[]
    }>('/api/alert-check', {
      method: 'POST',
      body: JSON.stringify({ text, expectedNaira }),
    }),
  aiInvoiceDraft: (text: string) =>
    request<{ draft: import('../../shared/ai-invoice.js').InvoiceDraft }>('/api/ai/invoice-draft', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  books: () => request<{ summary: BooksSummary; sales: Sale[]; expenses: Expense[]; products: Product[]; closes: DayClose[]; photos: ReceiptPhotoMeta[] }>('/api/books'),
  createProduct: (input: Record<string, unknown>) =>
    request<{ product: Product }>('/api/products', { method: 'POST', body: JSON.stringify(input) }),
  adjustStock: (id: string, delta: number) =>
    request<{ product: Product }>(`/api/products/${id}/stock`, { method: 'POST', body: JSON.stringify({ delta, reason: 'restock' }) }),
  recordSale: (input: Record<string, unknown>) =>
    request<{ sale: Sale; lowStock: Product[] }>('/api/sales', { method: 'POST', body: JSON.stringify(input) }),
  addExpense: (input: Record<string, unknown>) =>
    request<{ expense: Expense }>('/api/expenses', { method: 'POST', body: JSON.stringify(input) }),
  deleteExpense: (id: string) =>
    request<{ ok: boolean }>(`/api/expenses/${id}`, { method: 'DELETE' }),
  dayClosePreview: (date: string) =>
    request<{ totals: { date: string; recordedSalesKobo: number; recordedCollectedKobo: number; expensesKobo: number; saleCount: number }; existing: DayClose | null }>(`/api/day-close/${date}`),
  saveDayClose: (input: Record<string, unknown>) =>
    request<{ close: DayClose }>('/api/day-close', { method: 'POST', body: JSON.stringify(input) }),
  askBooks: (question: string) =>
    request<{ answer: AskAnswer; suggestions: string[] }>('/api/books/ask', { method: 'POST', body: JSON.stringify({ question }) }),
  extractReceipt: (dataUrl: string, fileName: string) =>
    request<{ draft: { engine: string; description: string | null; amountNaira: number | null; category: string | null; date: string | null; note: string } }>(
      '/api/receipts/extract', { method: 'POST', body: JSON.stringify({ dataUrl, fileName }) }),
  saveReceiptPhoto: (input: Record<string, unknown>) =>
    request<{ photo: ReceiptPhotoMeta }>('/api/receipts', { method: 'POST', body: JSON.stringify(input) }),
  getReceiptPhoto: (id: string) =>
    request<{ photo: ReceiptPhotoMeta & { dataUrl: string } }>(`/api/receipts/${id}`),
  deleteReceiptPhoto: (id: string) =>
    request<{ ok: boolean }>(`/api/receipts/${id}`, { method: 'DELETE' }),
  proof: () => request<{ snapshot: ProofSnapshot; credit: CreditReadiness; margins: ProductMargin[];
    packs: ProofPackMeta[]; dailySummary: { message: string; whatsappShare: string } }>('/api/proof'),
  createProofPack: (title?: string) =>
    request<{ pack: ProofPackMeta & { snapshot: ProofSnapshot } }>('/api/proof-packs',
      { method: 'POST', body: JSON.stringify({ title: title || null }) }),
  revokeProofPack: (id: string) =>
    request<{ ok: boolean }>(`/api/proof-packs/${id}/revoke`, { method: 'POST', body: '{}' }),
  suggestPrice: (input: Record<string, unknown>) =>
    request<{ suggestion: PriceSuggestion }>('/api/pricing/suggest', { method: 'POST', body: JSON.stringify(input) }),
  publicProof: (token: string) =>
    request<{ title: string | null; createdAt: string; snapshot: ProofSnapshot }>(`/api/public/proof/${token}`),
  submitFeedback: (input: {
    name: string | null; rating: number | null; category: string
    message: string; website: string; startedAt: number
  }) => request<{ ok: boolean }>('/api/feedback', { method: 'POST', body: JSON.stringify(input) }),
  adminOverview: () => request<AdminOverview>('/api/admin/overview'),
  grantAdmin: (email: string) =>
    request<{ admin: AdminRoleRow; already: boolean }>('/api/admin/admins', {
      method: 'POST', body: JSON.stringify({ email }) }),
  revokeAdmin: (email: string) =>
    request<{ ok: boolean; revoked: string }>(
      `/api/admin/admins/${encodeURIComponent(email)}`, { method: 'DELETE' }),
  adminFeedback: () =>
    request<{ feedback: FeedbackItem[]; summary: { total: number; averageRating: number | null } }>(
      '/api/admin/feedback'),
  voidInvoice: (id: string, reason: string) =>
    request<{ invoice: Invoice }>(`/api/invoices/${id}/void`, {
      method: 'POST', body: JSON.stringify({ reason }) }),
  updateDiscount: (id: string, input: Record<string, unknown>) =>
    request<{ invoice: Invoice }>(`/api/invoices/${id}/discount`, {
      method: 'PATCH', body: JSON.stringify(input) }),
  exportAccount: () => request<Record<string, unknown>>('/api/account/export'),
  deleteAccount: (confirmEmail: string) =>
    request<{ ok: boolean }>('/api/account', {
      method: 'DELETE', body: JSON.stringify({ confirmEmail }) }),
  publicInvoice: (token: string) => request<PublicInvoice>(`/api/public/invoices/${token}`),
  publicReceipt: (token: string) => request<PublicInvoice>(`/api/public/receipts/${token}`),
}
