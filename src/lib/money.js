export function minor(value) {
  const text = String(value)
    .trim()
    .replace(/[٠-٩]/g, (x) => '٠١٢٣٤٥٦٧٨٩'.indexOf(x))
    .replace('٫', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(text))
    throw new Error('أدخل مبلغاً صحيحاً بحد أقصى منزلتين عشريتين')
  const [whole, fraction = ''] = text.split('.')
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(result) || result > 1000000000)
    throw new Error('المبلغ أكبر من الحد المسموح')
  return result
}
export const money = (value) =>
  new Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP' }).format(
    Number(value || 0) / 100
  )
export const decimal = (value) =>
  `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`
export const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat('ar-EG', {
        timeZone: 'Africa/Cairo',
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : '—'
export function phone(value) {
  const clean = value.replace(/[٠-٩]/g, (x) => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/[\s()-]/g, '')
  const result = clean.startsWith('01')
    ? '+2' + clean
    : clean.startsWith('0020')
      ? '+' + clean.slice(2)
      : clean
  if (!/^\+201[0125][0-9]{8}$/.test(result)) throw new Error('أدخل رقم موبايل مصري صحيحاً')
  return result
}
export function validatePayments(
  payments,
  total,
  tenders = ['cash', 'card', 'instapay', 'wallet']
) {
  if (!payments.length || payments.length > 10) throw new Error('أضف وسيلة دفع واحدة على الأقل')
  let sum = 0
  for (const p of payments) {
    if (!tenders.includes(p.method) || !Number.isSafeInteger(p.amount_minor) || p.amount_minor < 0)
      throw new Error('قيمة الدفع غير صحيحة')
    if (
      p.cash_received_minor !== undefined &&
      (p.method !== 'cash' ||
        !Number.isSafeInteger(p.cash_received_minor) ||
        p.cash_received_minor < p.amount_minor)
    )
      throw new Error('النقد المستلم أقل من المطلوب')
    sum += p.amount_minor
  }
  if (sum !== total) throw new Error('يجب سداد كامل المبلغ دون زيادة في توزيع الدفع')
}
