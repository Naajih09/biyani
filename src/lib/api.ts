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
  dueDate: string | null
  note: string | null
  createdAt: string
  customer: { id: string; name: string; whatsapp: string }
  items: InvoiceItem[]
  payments: Payment[]
  math: {
    totalKobo: number
    paidKobo: number
    balanceKobo: number
    status: 'unpaid' | 'part_paid' | 'paid' | 'overdue'
    isOverdue: boolean
  }
  publicLink: string
  receiptLink: string
  whatsapp: { invoice: string; reminder: string; receipt: string }
  messages: { invoice: string; reminder: string; receipt: string }
}

export interface Dashboard {
  outstandingKobo: number
  overdueCount: number
  paidThisMonthKobo: number
  invoiceCount: number
  dueSoon: Invoice[]
}

export interface PublicInvoice {
  number: string
  businessName: string
  sellerWhatsapp: string | null
  customerName: string
  items: InvoiceItem[]
  totalKobo: number
  paidKobo: number
  balanceKobo: number
  status: string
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
  publicInvoice: (token: string) => request<PublicInvoice>(`/api/public/invoices/${token}`),
  publicReceipt: (token: string) => request<PublicInvoice>(`/api/public/receipts/${token}`),
}
