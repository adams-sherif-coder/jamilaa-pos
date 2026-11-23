import { useAction } from '../lib/useAction'
import { useState } from 'react'
import { useSelector } from 'react-redux'
import { Pause, RefreshCw } from 'lucide-react'
import { Button, Empty, ErrorBox, Modal } from '../components/ui'
import Payments from '../components/Payments'
import { paymentRows, paymentPayload } from '../lib/payments'
import { dateTime, money } from '../lib/money'
import { all, put } from '../lib/db'
import { api } from '../lib/api'
import { executeOperation, prepareOperation } from '../lib/operations'
import { invalidate, server } from '../store'
import Receipt from './Receipt'
const statuses = {
  active: 'حجز نشط',
  released: 'تم التحرير',
  completed: 'مكتملة',
  expired: 'منتهية',
}
export default function Holds() {
  const { user, network } = useSelector((s) => s.session)
  const [page, setPage] = useState(1)
  const query = server.useHoldsQuery(page)
  const action = useAction()
  const [selected, setSelected] = useState(null)
  const [rows, setRows] = useState([])
  const [receipt, setReceipt] = useState(null)
  async function operate(hold, type) {
    await action.run(async () => {
      const path = `/pos/holds/${hold.id}/${type === 'release' ? 'release' : 'action'}`
      const body = type === 'release' ? {} : { action: type }
      const op = await prepareOperation({ userId: user.id, path, body })
      await executeOperation(op, user.id)
      if (type === 'release')
        for (const draft of await all('drafts', user.id))
          if (draft.holdId === hold.id) await put('drafts', { ...draft, holdId: null })
      invalidate()
    })
  }
  async function review(hold) {
    await action.run(async () => {
      const draft = (await all('drafts', user.id)).find((d) => d.holdId === hold.id)
      if (!draft)
        throw new Error(
          'لا تتوفر تفاصيل القطع على هذا الجهاز، ولا توفر الواجهة الخلفية تفاصيل الحجز. استخدم الجهاز الأصلي أو حرر الحجز وأعد مسح القطع.'
        )
      let total = 0
      for (const item of draft.items) {
        const piece = await api('/pos/scan', { method: 'POST', body: { barcode: item.barcode } })
        total += piece.price.current_minor
      }
      setSelected({ ...hold, total, draftId: draft.id })
      setRows(paymentRows(total))
    })
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">متابعة البيع</span>
          <h1>الفواتير المعلقة</h1>
          <p>حجوزاتك فقط. انتهاء الحجز يحرر القطع ويحافظ على المسودة.</p>
        </div>
        <Button onClick={() => query.refetch()}>
          <RefreshCw size={16} />
          تحديث
        </Button>
      </div>
      <ErrorBox error={action.error || query.error} />
      <section className="panel">
        {query.isLoading ? (
          <p className="padded">جارٍ تحميل الحجوزات…</p>
        ) : query.data?.data?.length ? (
          <div className="hold-grid">
            {query.data.data.map((h) => (
              <article className="hold-card" key={h.id}>
                <div className="section-heading">
                  <span className="round-icon">
                    <Pause size={20} />
                  </span>
                  <span className="badge subtle">{statuses[h.status] || 'راجع حالة الحجز'}</span>
                </div>
                <h2>{h.name}</h2>
                <small>
                  الحجز #{h.id} · الوردية #{h.shift_id}
                </small>
                <p>ينتهي: {dateTime(h.expires_at)}</p>
                <p className="muted">يتحقق الخادم من الصلاحية عند كل إجراء.</p>
                <div className="button-wrap">
                  <Button
                    disabled={network !== 'online' || h.status === 'completed'}
                    onClick={() => review(h)}
                  >
                    مراجعة وإكمال
                  </Button>
                  <Button
                    disabled={action.busy || h.status === 'completed'}
                    onClick={() => operate(h, 'extend')}
                  >
                    تمديد
                  </Button>
                  <Button
                    disabled={action.busy || h.status === 'completed'}
                    onClick={() => operate(h, 'reopen')}
                  >
                    إعادة فتح
                  </Button>
                  <Button
                    variant="text"
                    disabled={action.busy || h.status === 'completed'}
                    onClick={() => operate(h, 'release')}
                  >
                    تحرير القطع
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          !query.error && (
            <Empty
              title="لا توجد فواتير معلقة"
              text="يمكنك تعليق الفاتورة وحجز قطعها من شاشة البيع."
              icon={Pause}
            />
          )
        )}
        <div className="pagination">
          <Button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            السابق
          </Button>
          <span>
            صفحة {page} من {query.data?.last_page || 1}
          </span>
          <Button
            disabled={!query.data || page >= query.data.last_page}
            onClick={() => setPage((p) => p + 1)}
          >
            التالي
          </Button>
        </div>
      </section>
      {selected && (
        <Modal title={`إكمال ${selected.name}`} onClose={() => setSelected(null)}>
          <p className="info">
            الإكمال بالسعر الحالي دون ربط عميل أو خصم يدوي أو نقاط. الحجز لا يدعم هذه الحقول.
          </p>
          <h2>{money(selected.total)}</h2>
          <Payments
            allowCashReceived={false}
            rows={rows}
            onChange={setRows}
            total={selected.total}
          />
          <ErrorBox error={action.error} />
          <Button
            variant="primary full"
            busy={action.busy}
            onClick={() =>
              action.run(async () => {
                const payments = paymentPayload(rows)
                if (
                  payments.some(
                    (p) =>
                      p.cash_received_minor !== undefined &&
                      p.cash_received_minor !== p.amount_minor
                  )
                )
                  throw new Error(
                    'إكمال الحجز لا يدعم باقي النقد؛ حرر الحجز وأكمله من شاشة البيع أو أدخل نقداً مطابقاً'
                  )
                const op = await prepareOperation({
                  userId: user.id,
                  path: `/pos/holds/${selected.id}/action`,
                  body: {
                    action: 'complete',
                    payments: payments.map(({ method, amount_minor }) => ({
                      method,
                      amount_minor,
                    })),
                  },
                  draftId: selected.draftId,
                })
                const sale = await executeOperation(op, user.id)
                setReceipt(sale)
                setSelected(null)
                invalidate()
              })
            }
          >
            تأكيد التحصيل
          </Button>
        </Modal>
      )}
      {receipt && (
        <Modal title="الفاتورة المكتملة" onClose={() => setReceipt(null)}>
          <Receipt sale={receipt} />
        </Modal>
      )}
    </>
  )
}
