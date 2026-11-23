import { useAction } from '../lib/useAction'
import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { Search, ReceiptText, Printer, RotateCcw } from 'lucide-react'
import { Button, Empty, ErrorBox, Field, Modal } from '../components/ui'
import Payments from '../components/Payments'
import { paymentPayload, paymentRows } from '../lib/payments'
import { api, publicSale } from '../lib/api'
import { all } from '../lib/db'
import { executeOperation, prepareOperation } from '../lib/operations'
import { dateTime, money, validatePayments } from '../lib/money'
import { invalidate } from '../store'
import Receipt from './Receipt'
export default function History({ returns = false }) {
  const { user, network } = useSelector((s) => s.session)
  const action = useAction()
  const [sales, setSales] = useState([])
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('barcode')
  const [selected, setSelected] = useState(null)
  const [mode, setMode] = useState('receipt')
  const [itemIds, setItemIds] = useState([])
  const [reason, setReason] = useState('')
  const [disposition, setDisposition] = useState('saleable')
  const [physical, setPhysical] = useState(false)
  const [quote, setQuote] = useState(null)
  const [rows, setRows] = useState([])
  const [barcodes, setBarcodes] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [done, setDone] = useState('')
  useEffect(() => {
    all('sales', user.id)
      .then((rows) =>
        setSales(rows.sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at)))
      )
      .catch(action.setError)
  }, [user.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const items = () =>
    barcodes
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((barcode) => ({ barcode }))
  const resetQuote = () => {
    setQuote(null)
    setPhysical(false)
  }
  async function preview() {
    await action.run(async () => {
      if (!itemIds.length) throw new Error('اختاري قطعة واحدة على الأقل')
      const path = `/sales/${selected.serverId || selected.id}`
      const data =
        mode === 'exchange'
          ? await api(path + '/exchange', {
              method: 'POST',
              key: crypto.randomUUID(),
              body: {
                item_ids: itemIds,
                items: items(),
                reason,
                disposition,
                preview: true,
                payments: [],
              },
            })
          : await api(path + '/returns/preview', { method: 'POST', body: { item_ids: itemIds } })
      setQuote(data)
      setRows(
        paymentRows(
          mode === 'exchange'
            ? data.collect_minor + data.refund_difference_minor
            : data.refund_minor
        )
      )
    })
  }
  async function commit() {
    await action.run(async () => {
      if (!quote || !physical || !reason.trim())
        throw new Error('راجعي المبلغ وأكدي استلام القطع وأدخلي السبب')
      const total =
        mode === 'exchange'
          ? quote.collect_minor + quote.refund_difference_minor
          : quote.refund_minor
      const payments =
        mode === 'exchange' && total === 0
          ? []
          : paymentPayload(rows).map((p) =>
              mode === 'exchange' && quote.collect_minor > 0
                ? p
                : { method: p.method, amount_minor: p.amount_minor }
            )
      if (payments.length) validatePayments(payments, total)
      const path = `/sales/${selected.serverId || selected.id}/${mode === 'exchange' ? 'exchange' : mode === 'void' ? 'void' : 'returns'}`
      const body = {
        reason,
        physical_receipt_confirmed: true,
        payments,
        ...(mode === 'void'
          ? { approver_email: email, confirm_void: true }
          : {
              item_ids: itemIds,
              disposition,
              ...(mode === 'exchange' ? { items: items(), preview: false } : {}),
            }),
      }
      const op = await prepareOperation({ userId: user.id, path, body })
      try {
        await executeOperation(op, user.id, mode === 'void' ? password : undefined)
      } finally {
        setPassword('')
      }
      setDone('تم تنفيذ العملية بنجاح')
      setSelected(null)
      invalidate()
    })
  }
  function open(sale, nextMode) {
    setSelected(sale)
    setMode(nextMode)
    setItemIds(nextMode === 'void' ? sale.items.map((i) => i.id) : [])
    setReason('')
    setBarcodes('')
    setQuote(null)
    setPhysical(false)
    setPassword('')
    action.setError(null)
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">سجل المتجر</span>
          <h1>{returns ? 'المرتجعات والاستبدال' : 'الفواتير'}</h1>
          <p>ابحثي بالباركود أو مرجع الفاتورة. القائمة الأولية تعرض فواتير هذا الجهاز فقط.</p>
        </div>
      </div>
      <form
        className="panel search-panel"
        onSubmit={(e) => {
          e.preventDefault()
          action.run(async () => {
            const result = await api(`/receipts/search?${kind}=${encodeURIComponent(search)}`)
            setSales(result.map(publicSale))
            setDone('')
          })
        }}
      >
        <Search size={20} />
        <select aria-label="نوع البحث" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="barcode">باركود القطعة</option>
          <option value="number">مرجع الفاتورة</option>
        </select>
        <input
          aria-label="البحث عن فاتورة"
          dir="ltr"
          required
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={kind === 'barcode' ? '000000000000' : 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'}
        />
        <Button type="submit" variant="primary" busy={action.busy}>
          بحث
        </Button>
      </form>
      <ErrorBox error={action.error} />
      {done && (
        <div className="success" role="status">
          {done}
        </div>
      )}
      <section className="panel">
        {!sales.length ? (
          <Empty
            title="لا توجد فواتير لعرضها"
            text="أدخلي مرجع الفاتورة أو باركود قطعة للبحث في سجلات الخادم."
            icon={ReceiptText}
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>مرجع الفاتورة</th>
                  <th>التاريخ</th>
                  <th>العميل</th>
                  <th>الإجمالي</th>
                  <th>الحالة</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <bdi className="reference">{s.number}</bdi>
                    </td>
                    <td>{dateTime(s.completed_at)}</td>
                    <td>{s.customer?.name || 'عميل نقدي'}</td>
                    <td className="strong">{money(s.total_minor)}</td>
                    <td>
                      <span className={`badge ${s.provisional ? 'warning' : 'subtle'}`}>
                        {s.provisional
                          ? 'بانتظار المزامنة'
                          : s.status === 'voided'
                            ? 'ملغاة'
                            : 'مكتملة'}
                      </span>
                    </td>
                    <td>
                      <div className="button-wrap">
                        <Button onClick={() => open(s, 'receipt')}>
                          <Printer size={15} />
                          عرض
                        </Button>
                        <Button
                          disabled={s.provisional || s.status === 'voided' || network !== 'online'}
                          onClick={() => open(s, 'return')}
                        >
                          <RotateCcw size={15} />
                          إرجاع
                        </Button>
                        <Button
                          disabled={s.provisional || s.status === 'voided' || network !== 'online'}
                          onClick={() => open(s, 'exchange')}
                        >
                          استبدال
                        </Button>
                        <Button
                          variant="text"
                          disabled={s.provisional || s.status === 'voided' || network !== 'online'}
                          onClick={() => open(s, 'void')}
                        >
                          إلغاء باعتماد مدير
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selected && (
        <Modal
          title={
            mode === 'receipt'
              ? 'تفاصيل الفاتورة'
              : mode === 'exchange'
                ? 'استبدال قطع'
                : mode === 'void'
                  ? 'إلغاء بيع مكتمل باعتماد مدير'
                  : 'إرجاع قطع'
          }
          onClose={() => {
            setSelected(null)
            setPassword('')
          }}
        >
          {mode === 'receipt' ? (
            <Receipt sale={selected} />
          ) : (
            <>
              <p className="muted">الاسترداد حسب المدفوع الأصلي، والخادم يتحقق من أهلية كل قطعة.</p>
              {selected.items.map((item) => (
                <label className="return-piece" key={item.id}>
                  <input
                    type="checkbox"
                    checked={itemIds.includes(item.id)}
                    disabled={mode === 'void'}
                    onChange={(e) => {
                      setItemIds((ids) =>
                        e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id)
                      )
                      resetQuote()
                    }}
                  />
                  <span>
                    <strong>{item.snapshot?.name_ar}</strong>
                    <small dir="ltr">{item.snapshot?.barcode}</small>
                    <small>فترة الإرجاع الأصلية: {item.return_days} يوماً</small>
                  </span>
                  <b>{money(item.paid_minor)}</b>
                </label>
              ))}
              <Field
                label="السبب"
                value={reason}
                maxLength={500}
                onChange={(e) => {
                  setReason(e.target.value)
                  resetQuote()
                }}
              />
              {mode !== 'void' && (
                <Field label="حالة القطع المستلمة">
                  <select
                    value={disposition}
                    onChange={(e) => {
                      setDisposition(e.target.value)
                      resetQuote()
                    }}
                  >
                    <option value="saleable">صالحة لإعادة البيع</option>
                    <option value="damaged">تالفة</option>
                  </select>
                </Field>
              )}
              {mode === 'exchange' && (
                <Field label="باركود القطع الجديدة (كل باركود في سطر)">
                  <textarea
                    dir="ltr"
                    value={barcodes}
                    onChange={(e) => {
                      setBarcodes(e.target.value)
                      resetQuote()
                    }}
                  />
                </Field>
              )}
              <Button busy={action.busy} onClick={preview}>
                التحقق ومعاينة التسوية
              </Button>
              {quote && (
                <>
                  <div className="quote-box">
                    {mode === 'exchange' ? (
                      <>
                        <p>قيمة المرتجع: {money(quote.refund_minor)}</p>
                        <p>قيمة البيع الجديد: {money(quote.new_sale_minor)}</p>
                        <strong>
                          {quote.collect_minor
                            ? `المطلوب تحصيله: ${money(quote.collect_minor)}`
                            : `المطلوب رده: ${money(quote.refund_difference_minor)}`}
                        </strong>
                      </>
                    ) : (
                      <>
                        <strong>قيمة الاسترداد: {money(quote.refund_minor)}</strong>
                        <p>
                          نقاط مستعادة: {quote.restored_points} · نقاط معكوسة:{' '}
                          {quote.reversed_points}
                        </p>
                        <small>قد يصبح الرصيد سالباً عند عكس نقاط سبق استخدامها.</small>
                      </>
                    )}
                  </div>
                  <Payments
                    rows={rows}
                    onChange={setRows}
                    allowCashReceived={mode === 'exchange' && quote.collect_minor > 0}
                    total={
                      mode === 'exchange'
                        ? quote.collect_minor + quote.refund_difference_minor
                        : quote.refund_minor
                    }
                  />
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={physical}
                      onChange={(e) => setPhysical(e.target.checked)}
                    />
                    أؤكد استلام القطع فعلياً ومراجعة المبلغ
                  </label>
                  {mode === 'void' && (
                    <>
                      <Field
                        label="بريد المدير المعتمد"
                        type="email"
                        autoComplete="off"
                        dir="ltr"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                      <Field
                        label="كلمة مرور المدير"
                        type="password"
                        autoComplete="off"
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <p className="info">
                        لا تُحفظ بيانات الاعتماد. إذا انقطع الاتصال، تحققي من حالة الفاتورة قبل أي
                        محاولة جديدة.
                      </p>
                    </>
                  )}
                  <Button
                    variant="primary full"
                    disabled={!physical || !reason.trim()}
                    busy={action.busy}
                    onClick={commit}
                  >
                    تأكيد{' '}
                    {mode === 'exchange'
                      ? 'الاستبدال والتسوية'
                      : mode === 'void'
                        ? 'الإلغاء باعتماد المدير'
                        : 'الإرجاع والاسترداد'}
                  </Button>
                </>
              )}
              <ErrorBox error={action.error} />
            </>
          )}
        </Modal>
      )}
    </>
  )
}
