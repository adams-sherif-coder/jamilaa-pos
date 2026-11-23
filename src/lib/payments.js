import { decimal, minor } from './money'
export const tenderNames = {
  cash: 'نقدي',
  card: 'فيزا / بطاقة',
  instapay: 'إنستا باي',
  wallet: 'محفظة إلكترونية',
}
export const paymentRows = (total) => [{ method: 'cash', amount: decimal(total), received: '' }]
export const paymentPayload = (rows) =>
  rows.map((r) => ({
    method: r.method,
    amount_minor: minor(r.amount),
    ...(r.method === 'cash' && r.received !== '' ? { cash_received_minor: minor(r.received) } : {}),
  }))
