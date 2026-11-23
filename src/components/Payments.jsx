import { Plus, Trash2 } from 'lucide-react'
import { Button, Field } from './ui'
import { decimal, money } from '../lib/money'
import { tenderNames, paymentPayload } from '../lib/payments'
export default function Payments({
  rows,
  onChange,
  total,
  tenders = Object.keys(tenderNames),
  allowCashReceived = true,
}) {
  const update = (index, patch) =>
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  let paid = 0
  let change = 0
  try {
    for (const p of paymentPayload(rows)) {
      paid += p.amount_minor
      if (p.method === 'cash')
        change += Math.max(0, (p.cash_received_minor ?? p.amount_minor) - p.amount_minor)
    }
  } catch {
    /* Form remains editable until valid. */
  }
  return (
    <div className="payments">
      <div className="section-heading">
        <h3>طريقة الدفع</h3>
        <Button
          variant="text"
          disabled={rows.length >= 10}
          onClick={() =>
            onChange([
              ...rows,
              { method: 'card', amount: decimal(Math.max(0, total - paid)), received: '' },
            ])
          }
        >
          <Plus size={15} />
          تقسيم الدفع
        </Button>
      </div>
      {rows.map((row, index) => (
        <div className="payment-row" key={index}>
          <Field label="الوسيلة">
            <select
              value={row.method}
              onChange={(e) => update(index, { method: e.target.value, received: '' })}
            >
              {tenders.map((t) => (
                <option key={t} value={t}>
                  {tenderNames[t] || t}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="المبلغ"
            dir="ltr"
            inputMode="decimal"
            value={row.amount}
            onChange={(e) => update(index, { amount: e.target.value })}
          />
          {allowCashReceived && row.method === 'cash' && (
            <Field
              label="النقد المستلم"
              dir="ltr"
              inputMode="decimal"
              placeholder={row.amount}
              value={row.received}
              onChange={(e) => update(index, { received: e.target.value })}
            />
          )}
          {rows.length > 1 && (
            <button
              className="icon-button"
              aria-label="حذف وسيلة الدفع"
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
      <div className="summary-line">
        <span>المتبقي</span>
        <strong className={total !== paid ? 'rose' : 'green'}>{money(total - paid)}</strong>
      </div>
      <div className="summary-line">
        <span>الباقي للعميل</span>
        <strong>{money(change)}</strong>
      </div>
    </div>
  )
}
