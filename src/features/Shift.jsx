import { useAction } from '../lib/useAction'
import { useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Clock3, Wallet, Banknote, ArrowDownLeft, ArrowUpLeft, RefreshCw } from 'lucide-react'
import { Button, ErrorBox, Field, Modal } from '../components/ui'
import { executeOperation, prepareOperation } from '../lib/operations'
import { all, put } from '../lib/db'
import { money, minor, dateTime } from '../lib/money'
import { invalidate, patch, server } from '../store'
import { tenderNames } from '../lib/payments'
export default function Shift() {
  const { user, shiftId, network } = useSelector((s) => s.session)
  const dispatch = useDispatch()
  const action = useAction()
  const query = server.useShiftQuery(shiftId, { skip: !shiftId })
  const shift = query.data?.shift
  const totals = query.data?.totals
  const [station, setStation] = useState(import.meta.env.VITE_STATION_ID || '1')
  const [restore, setRestore] = useState('')
  const [counted, setCounted] = useState('')
  const [reason, setReason] = useState('')
  const [closing, setClosing] = useState(false)
  async function mutate(path, body, effect) {
    const op = await prepareOperation({ userId: user.id, path, body, effect })
    return executeOperation(op, user.id)
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">يوم العمل</span>
          <h1>ورديتي</h1>
          <p>من افتتاح الوردية إلى إغلاقها، حتى بعد منتصف الليل.</p>
        </div>
        <Button onClick={() => query.refetch()} disabled={!shiftId}>
          <RefreshCw size={16} />
          تحديث
        </Button>
      </div>
      <ErrorBox error={action.error || query.error} />
      {(!shiftId || shift?.closed_at) && (
        <section className="panel form-panel">
          <h2>بدء وردية جديدة</h2>
          <p className="muted">الرصيد الافتتاحي يُرحّل تلقائياً من الإغلاق السابق.</p>
          <Field
            label="رقم محطة البيع"
            type="number"
            min="1"
            value={station}
            onChange={(e) => setStation(e.target.value)}
          />
          <Button
            variant="primary"
            busy={action.busy}
            disabled={network !== 'online'}
            onClick={() =>
              action.run(async () => {
                const result = await mutate('/pos/shifts', { station_id: Number(station) }, 'shift')
                dispatch(patch({ shiftId: result.id }))
                invalidate()
              })
            }
          >
            <Clock3 size={17} />
            فتح الوردية
          </Button>
          <hr />
          <Field
            label="استعادة وردية برقمها"
            type="number"
            min="1"
            value={restore}
            onChange={(e) => setRestore(e.target.value)}
          />
          <Button
            onClick={() =>
              action.run(async () => {
                const result = await dispatch(
                  server.endpoints.shift.initiate(Number(restore), { forceRefetch: true })
                ).unwrap()
                if (result.shift.user_id !== user.id && user.role === 'employee')
                  throw new Error('هذه ليست ورديتك')
                await put('meta', { id: `shift:${user.id}`, value: Number(restore) })
                dispatch(patch({ shiftId: Number(restore) }))
              })
            }
            disabled={!restore}
          >
            استعادة
          </Button>
        </section>
      )}
      {shift && (
        <>
          <section className="shift-banner">
            <div className="round-icon">
              <Clock3 />
            </div>
            <div>
              <h2>الوردية #{shift.id}</h2>
              <p>
                بدأت {dateTime(shift.opened_at)}{' '}
                {shift.closed_at && `· أغلقت ${dateTime(shift.closed_at)}`}
              </p>
            </div>
            <span className="badge">{shift.closed_at ? 'مغلقة' : 'مفتوحة'}</span>
          </section>
          <div className="stat-grid">
            {[
              [Wallet, 'النقد المتوقع في الدرج', totals?.expected_cash_minor],
              [Banknote, 'رصيد الافتتاح', totals?.opening_cash_minor],
              [ArrowDownLeft, 'المبيعات النقدية', totals?.cash_sales_minor],
              [ArrowUpLeft, 'المرتجعات النقدية', totals?.cash_refunds_minor],
            ].map(([Icon, label, value]) => (
              <section className="panel stat" key={label}>
                <Icon size={21} />
                <span>{label}</span>
                <strong>{money(value)}</strong>
              </section>
            ))}
          </div>
          <section className="panel form-panel">
            <h2>التحصيل حسب وسيلة الدفع</h2>
            <p className="muted">إجماليات التحصيل لا تساوي رصيد درج النقد.</p>
            {totals?.tenders?.map((t) => (
              <div className="summary-line" key={t.method}>
                <span>{tenderNames[t.method] || t.method}</span>
                <strong>{money(t.amount_minor)}</strong>
              </div>
            ))}
            <div className="summary-line">
              <span>صافي الحركات النقدية (يشمل المصروفات النقدية)</span>
              <strong>{money(totals?.cash_movements_minor)}</strong>
            </div>
            {shift.report && (
              <div className="info">
                فرق الجرد:{' '}
                {shift.report.difference_minor === null
                  ? 'لم يُدخل مبلغ الجرد'
                  : money(shift.report.difference_minor)}
              </div>
            )}
            {!shift.closed_at && (
              <Button variant="primary" onClick={() => setClosing(true)}>
                مراجعة وإغلاق الوردية
              </Button>
            )}
          </section>
        </>
      )}
      {closing && (
        <Modal title="إغلاق الوردية" onClose={() => setClosing(false)}>
          <p>راجعي النقد والمعلقات أولاً. لا يمكن إغلاق وردية ذات عمليات غير متزامنة.</p>
          <Field
            label="النقد الفعلي بالجنيه (اختياري)"
            inputMode="decimal"
            dir="ltr"
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
          />
          <Field
            label="سبب أو ملاحظة (مطلوب لإغلاق وردية موظف آخر)"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <ErrorBox error={action.error} />
          <Button
            variant="primary full"
            busy={action.busy}
            disabled={network !== 'online'}
            onClick={() =>
              action.run(async () => {
                if (
                  (await all('operations', user.id)).some(
                    (o) => !['acknowledged', 'rejected'].includes(o.status)
                  )
                )
                  throw new Error('سوّي العمليات المعلقة في شاشة المزامنة أولاً')
                await mutate(`/pos/shifts/${shiftId}/close`, {
                  counted_cash_minor: counted ? minor(counted) : null,
                  reason: reason || null,
                })
                invalidate()
                setClosing(false)
              })
            }
          >
            تأكيد الإغلاق
          </Button>
        </Modal>
      )}
    </>
  )
}
