import { Printer, ExternalLink } from 'lucide-react'
import { origin } from '../lib/api'
import { money, dateTime } from '../lib/money'
import { Button } from '../components/ui'
import { tenderNames } from '../lib/payments'
export default function Receipt({ sale }) {
  return (
    <>
      <article className="receipt">
        <h2>جميلة كلوزت</h2>
        <p>JAMILA CLOSET</p>
        {import.meta.env.VITE_STORE_ADDRESS && <p>{import.meta.env.VITE_STORE_ADDRESS}</p>}
        {import.meta.env.VITE_STORE_PHONE && <p dir="ltr">{import.meta.env.VITE_STORE_PHONE}</p>}
        <h3>{sale.provisional ? 'فاتورة مؤقتة — بانتظار المزامنة' : 'فاتورة بيع'}</h3>
        <p className="receipt-number" dir="ltr">
          {sale.number}
        </p>
        <p>{dateTime(sale.completed_at)}</p>
        {sale.customer?.name && <p>العميل: {sale.customer.name}</p>}
        <hr />
        {sale.items?.map((item, i) => (
          <div className="receipt-item" key={item.id || i}>
            <strong>{item.snapshot?.name_ar || 'قطعة'}</strong>
            <small>{[item.snapshot?.color, item.snapshot?.size].filter(Boolean).join(' / ')}</small>
            <small dir="ltr">{item.snapshot?.barcode}</small>
            <div>
              <span>الأصلي {money(item.regular_minor)}</span>
              <span>المدفوع {money(item.paid_minor)}</span>
            </div>
            {item.return_days && (
              <small>فترة الإرجاع: {item.return_days} يوماً حسب أهلية الفاتورة</small>
            )}
          </div>
        ))}
        <hr />
        <div className="summary-line">
          <strong>الإجمالي</strong>
          <strong>{money(sale.total_minor)}</strong>
        </div>
        {sale.payments?.map((p, i) => (
          <div key={i}>
            <div className="summary-line">
              <span>{tenderNames[p.method] || p.method}</span>
              <span>{money(p.amount_minor)}</span>
            </div>
            {p.method === 'cash' && (
              <div className="summary-line">
                <small>المستلم / الباقي</small>
                <small>
                  {money(p.cash_received_minor ?? p.amount_minor)} /{' '}
                  {money(
                    p.change_minor ?? (p.cash_received_minor ?? p.amount_minor) - p.amount_minor
                  )}
                </small>
              </div>
            )}
          </div>
        ))}
        {!sale.provisional && (
          <p>
            النقاط المكتسبة: {sale.items?.reduce((s, i) => s + Number(i.earned_points || 0), 0)} ·
            المستبدلة: {sale.items?.reduce((s, i) => s + Number(i.redeemed_points || 0), 0)}
          </p>
        )}
        <hr />
        <p>شكراً لزيارتك، ننتظرك دائماً ♡</p>
        {sale.provisional && (
          <small>
            المرجع مؤقت؛ رقم الفاتورة النهائي بعد قبول الخادم. لا توجد نقاط مؤكدة لهذه العملية.
          </small>
        )}
      </article>
      <div className="receipt-actions">
        <Button onClick={() => window.print()}>
          <Printer size={16} />
          طباعة / حفظ PDF
        </Button>
        
      </div>
      <p className="muted no-print">
        فتح نافذة الطباعة لا يؤكد خروج الورق. إعادة الطباعة لا تنشئ بيعاً جديداً.
      </p>
    </>
  )
}
