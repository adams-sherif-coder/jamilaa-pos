import demoCatalog from '../demo/catalog.json';
import { useAction } from '../lib/useAction'
import { useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import {
  ScanBarcode,
  Plus,
  Trash2,
  UserRound,
  Pause,
  ShoppingBag,
  ArrowLeft,
  Check,
  X,
  Tag,
  Search,
} from 'lucide-react'
import { Link } from 'react-router'
import { Button, Empty, ErrorBox, Field, Modal } from '../components/ui'
import Payments from '../components/Payments'
import { paymentPayload, paymentRows } from '../lib/payments'
import { api } from '../lib/api'
import { all, commitOffline, get, put, remove } from '../lib/db'
import { executeOperation, prepareOperation } from '../lib/operations'
import { decimal, minor, money, phone, validatePayments } from '../lib/money'
import { invalidate, server } from '../store'
import Receipt from './Receipt'
const newDraft = (userId) => ({
  id: crypto.randomUUID(),
  userId,
  name: 'فاتورة جديدة',
  items: [],
  customer: null,
  createdAt: Date.now(),
})
export default function Checkout() {
  const { user, network, shiftId, deviceId, expired } = useSelector((s) => s.session)
  const shift = server.useShiftQuery(shiftId, { skip: !shiftId })
  const [drafts, setDrafts] = useState([])
  const [active, setActive] = useState(null)
  const [code, setCode] = useState('')
  const [modal, setModal] = useState(null)
  const [rows, setRows] = useState([])
  const [saved, setSaved] = useState(null)
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customers, setCustomers] = useState(null)
  const [holdName, setHoldName] = useState('')
  const [discount, setDiscount] = useState('')
  const [discountType, setDiscountType] = useState('fixed')
  const [notice, setNotice] = useState('')
  const [ready, setReady] = useState(false)
  const action = useAction()
  const scanner = useRef()
  const [suffix, setSuffix] = useState('Enter')
  const draft = drafts.find((d) => d.id === active)
  const total =
    draft?.items.reduce((s, p) => s + p.price.current_minor - (p.discount_minor || 0), 0) || 0
  const original = draft?.items.reduce((s, p) => s + p.price.regular_minor, 0) || 0
  useEffect(() => {
    let live = true
    all('drafts', user.id)
      .then(async (rows) => {
        if (!rows.length) {
          const d = newDraft(user.id)
          await put('drafts', d)
          rows = [d]
        }
        if (live) {
          setDrafts(rows)
          setActive(rows[0].id)
          setReady(true)
        }
      })
      .catch(action.setError)
    return () => {
      live = false
    }
  }, [user.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'F2') {
        e.preventDefault()
        scanner.current?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  async function save(next) {
    await put('drafts', next)
    setDrafts((ds) => ds.map((d) => (d.id === next.id ? next : d)))
  }
  async function addDraft() {
    await action.run(async () => {
      const d = newDraft(user.id)
      await put('drafts', d)
      setDrafts((ds) => [...ds, d])
      setActive(d.id)
      scanner.current?.focus()
    })
  }
  async function scan(selectedCode) {
    const inputCode = typeof selectedCode === 'string' ? selectedCode : code;
    if (!inputCode.trim() || !draft || draft.holdId) return
    const barcode = inputCode.trim()
    const target = draft
    await action.run(async () => {
      if (target.items.some((p) => p.barcode === barcode))
        throw new Error('هذه القطعة موجودة بالفعل. لكل قطعة باركود فريد.')
      let piece
      if (network === 'offline') {
        const allocation = await get('allocations', `${user.id}:${deviceId}:${barcode}`)
        if (!allocation || allocation.consumed || Number(allocation.shift_id) !== Number(shiftId))
          throw new Error('هذه القطعة غير مخصصة للبيع دون اتصال')
        piece = {
          barcode,
          product_name_ar: 'قطعة مخصصة للعمل دون اتصال',
          price: {
            current_minor: allocation.price_minor,
            regular_minor: allocation.price_minor,
            minimum_minor: allocation.minimum_minor,
          },
          offline: true,
        }
      } else {
        piece = await api('/pos/scan', { method: 'POST', body: { barcode } })
        if (piece.state !== 'available' || piece.available_quantity < 1)
          throw new Error('القطعة غير متاحة أو الكمية محجوزة لطلبات الموقع')
      }
      await save({ ...target, items: [...target.items, piece] })
      setCode('')
      setNotice('تمت إضافة القطعة')
      scanner.current?.focus()
    })
  }
  async function finish() {
    await action.run(async () => {
      if (!shiftId || shift.data?.shift.closed_at || expired)
        throw new Error('تحتاج إلى وردية وجلسة صالحتين لإتمام البيع')
      const payments = paymentPayload(rows)
      validatePayments(payments, total)
      let result
      if (network === 'offline') {
        if (draft.customer || draft.items.some((p) => p.discount_minor))
          throw new Error(
            'البيع دون اتصال لا يدعم العميل المسمى أو الخصم. احفظ هذه المسودة حتى الاتصال.'
          )
        result = await commitOffline({
          userId: user.id,
          deviceId,
          shiftId,
          draftId: draft.id,
          barcodes: draft.items.map((p) => p.barcode),
          payments,
          labels: Object.fromEntries(draft.items.map((p) => [p.barcode, p.product_name_ar])),
        })
      } else {
        const fresh = []
        for (const p of draft.items)
          fresh.push({
            ...(await api('/pos/scan', { method: 'POST', body: { barcode: p.barcode } })),
            discount_minor: p.discount_minor || 0,
          })
        if (
          fresh.some(
            (p, i) =>
              p.price.current_minor !== draft.items[i].price.current_minor ||
              p.price.minimum_minor !== draft.items[i].price.minimum_minor
          )
        ) {
          await save({ ...draft, items: fresh })
          setModal(null)
          throw new Error(
            'تغير السعر. تمت إعادة تحميل الأسعار؛ راجع الفاتورة ثم افتح الدفع مجدداً.'
          )
        }
        const body = {
          items: draft.items.map((p) => ({
            barcode: p.barcode,
            discount_minor: p.discount_minor || 0,
          })),
          payments,
          ...(draft.customer ? { customer_id: draft.customer.id } : {}),
        }
        const op = await prepareOperation({
          userId: user.id,
          path: '/pos/sales',
          body,
          draftId: draft.id,
        })
        result = await executeOperation(op, user.id)
      }
      setSaved(result)
      setModal('receipt')
      const d = newDraft(user.id)
      await put('drafts', d)
      setDrafts((ds) => [...ds.filter((x) => x.id !== draft.id), d])
      setActive(d.id)
      invalidate()
    })
  }
  async function hold() {
    await action.run(async () => {
      const op = await prepareOperation({
        userId: user.id,
        path: '/pos/holds',
        body: { name: holdName, barcodes: draft.items.map((p) => p.barcode) },
        draftId: draft.id,
        effect: 'hold',
      })
      const result = await executeOperation(op, user.id)
      await save({ ...draft, name: holdName, holdId: result.id, expires_at: result.expires_at })
      setModal(null)
      invalidate()
    })
  }
  if (!ready) return <ErrorBox error={action.error || 'جارٍ استعادة المسودات المحفوظة…'} />
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">مساحة البيع</span>
          <h1>نقطة البيع</h1>
          <p>كل تفاصيل البيعة، في مكان واحد.</p>
        </div>
        <Link className="button" to="/holds">
          <Pause size={17} />
          الفواتير المعلقة
        </Link>
      </div>
      <ErrorBox
        error={!shiftId ? 'افتح وردية من صفحة الوردية قبل إتمام أي مبيعات.' : shift.error}
      />
      <div className="checkout-grid">
        <section className="basket panel">
          <div className="draft-tabs">
            {drafts.map((d, i) => (
              <button
                key={d.id}
                className={active === d.id ? 'selected' : ''}
                onClick={() => {
                  setActive(d.id)
                  action.setError(null)
                }}
              >
                <ShoppingBag size={15} />
                {d.holdId ? d.name : `فاتورة ${i + 1}`}
                <span className="dot" />
              </button>
            ))}
            <button aria-label="فاتورة جديدة" onClick={addDraft}>
              <Plus size={18} />
            </button>
          </div>
          <div className="scan-area">
            <form
              className="scan-input"
              onSubmit={(e) => {
                e.preventDefault()
                scan()
              }}
            >
              <ScanBarcode size={25} />
              <input
                ref={scanner}
                aria-label="باركود القطعة"
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (suffix === 'Tab' && e.key === 'Tab' && code) {
                    e.preventDefault()
                    scan()
                  }
                }}
                placeholder="امسحي الباركود أو أدخليه يدوياً"
                maxLength={40}
                disabled={!!draft?.holdId || action.busy}
              />
              <kbd>F2</kbd>
              <Button busy={action.busy} type="submit" variant="primary">
                إضافة
              </Button>
            </form>
            <div className="scan-help">
              <span>قطعة واحدة لكل باركود · لا تتكرر القطع داخل الفاتورة</span>
              <select
                aria-label="نهاية إدخال الماسح"
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
              >
                <option value="Enter">الماسح: Enter</option>
                <option value="Tab">الماسح: Tab</option>
              </select>
            </div>
          </div>
          <div className="basket-heading">
            <h3>
              القطع المضافة <span className="count">{draft?.items.length || 0}</span>
            </h3>
            <span className="muted">مسودة محفوظة على هذا الجهاز</span>
          </div>
          <ErrorBox error={!modal && action.error} />
          {draft?.holdId ? (
            <div className="info">
              هذه الفاتورة محجوزة. أكمليها أو حرريها من <Link to="/holds">الفواتير المعلقة</Link>.
            </div>
          ) : null}
          {!draft?.items.length ? (
            <Empty
              title="لنبدأ أول بيعة"
              text="امسحي باركود القطعة لتظهر هنا، أو أدخلي الكود يدوياً بالأعلى."
              icon={ScanBarcode}
            />
          ) : (
            <div className="line-list">
              {draft.items.map((p, i) => (
                <article className="basket-line" key={p.barcode}>
                  <div className="piece-icon">
                    <ShoppingBag size={23} />
                  </div>
                  <div className="piece-info">
                    <strong>{p.product_name_ar}</strong>
                    <bdi>{p.barcode}</bdi>
                    <button
                      className="inline-button"
                      disabled={!!draft.holdId || p.offline}
                      onClick={() => {
                        setModal({ discount: i })
                        setDiscount(decimal(p.discount_minor || 0))
                        setDiscountType('fixed')
                      }}
                    >
                      <Tag size={12} />
                      {p.discount_minor ? `خصم ${money(p.discount_minor)}` : 'إضافة خصم للقطعة'}
                    </button>
                  </div>
                  <div className="line-price">
                    {p.price.regular_minor !== p.price.current_minor - (p.discount_minor || 0) && (
                      <del>{money(p.price.regular_minor)}</del>
                    )}
                    <strong>{money(p.price.current_minor - (p.discount_minor || 0))}</strong>
                    <small>قطعة واحدة</small>
                  </div>
                  <button
                    className="icon-button"
                    aria-label={`حذف ${p.barcode}`}
                    disabled={!!draft.holdId}
                    onClick={() =>
                      action.run(() =>
                        save({
                          ...draft,
                          items: draft.items.filter((x) => x.barcode !== p.barcode),
                        })
                      )
                    }
                  >
                    <Trash2 size={17} />
                  </button>
                </article>
              ))}
            </div>
          )}
          <details className="demo-products" open><summary>منتجات تجريبية — اضغط لإضافة قطعة</summary><div className="demo-product-grid">{demoCatalog.products.slice(0,14).map(p=><button type="button" key={p.id} disabled={action.busy || !!draft?.holdId || draft?.items.some(i=>i.barcode===p.model_code)} onClick={()=>scan(p.model_code)}><img src={p.primary_image.url} alt={p.name_ar}/><strong>{p.name_ar}</strong><small>{p.model_code} · {money(p.variants[0].price.current_minor)}</small></button>)}</div></details>
          <div className="basket-bottom">
            <span role="status">
              <Check size={14} />
              {notice || 'تُحفظ المسودة بعد كل تعديل'}
            </span>
            <Button
              variant="text"
              disabled={!draft?.items.length || !!draft?.holdId}
              onClick={() => setModal('discard')}
            >
              إلغاء المسودة
            </Button>
          </div>
        </section>
        <aside className="checkout-summary panel">
          <div className="section-heading">
            <h2>ملخص الفاتورة</h2>
            <span className="badge subtle">بيع متجر</span>
          </div>
          <button
            className="customer-button"
            onClick={() => setModal('customer')}
            disabled={!!draft?.holdId}
          >
            <span className="customer-avatar">
              <UserRound size={22} />
            </span>
            <span>
              <strong>{draft?.customer?.name || 'عميل نقدي'}</strong>
              <small>{draft?.customer ? 'عميل مسجل' : 'إضافة عميل إلى الفاتورة'}</small>
            </span>
            <Plus size={18} />
          </button>
          {draft?.customer && (
            <>
              <p className="info">
                رصيد النقاط عند البحث: {draft.customer.points} نقطة. استبدال النقاط متوقف حتى توفير
                عرض أسعار موثوق من الخادم.
              </p>
              <Button
                variant="text"
                onClick={() => action.run(() => save({ ...draft, customer: null }))}
              >
                إزالة العميل
              </Button>
            </>
          )}
          <div className="summary-lines">
            <div className="summary-line">
              <span>عدد القطع</span>
              <strong>{draft?.items.length || 0}</strong>
            </div>
            <div className="summary-line">
              <span>مجموع الأسعار الأصلية</span>
              <strong>{money(original)}</strong>
            </div>
            <div className="summary-line">
              <span>خصومات القطع</span>
              <strong className="rose">− {money(original - total)}</strong>
            </div>
          </div>
          <div className="total">
            <span>الإجمالي المتوقع</span>
            <strong>{money(total)}</strong>
            <small>تُحفظ البيعة التجريبية على هذا المتصفح</small>
          </div>
          <Button
            variant="primary full checkout-button"
            disabled={
              !draft?.items.length ||
              !!draft?.holdId ||
              !shiftId ||
              !!shift.data?.shift.closed_at ||
              action.busy
            }
            onClick={() => {
              setRows(paymentRows(total))
              setModal('pay')
            }}
          >
            متابعة الدفع
            <ArrowLeft size={19} />
          </Button>
          <Button
            variant="full"
            disabled={!draft?.items.length || !!draft?.holdId || network !== 'online' || !shiftId}
            onClick={() => {
              setHoldName(draft.name)
              setModal('hold')
            }}
          >
            <Pause size={17} />
            تعليق الفاتورة
          </Button>
          <div className="summary-note">
            <ShieldCheckIcon />
            لا يتم تسجيل البيع إلا بعد تأكيد الحفظ
          </div>
        </aside>
      </div>
      <div className="workspace-footer">
        <span>
          <kbd>F2</kbd> الانتقال إلى الباركود
        </span>
        <span>
          <kbd>Enter</kbd> إضافة القطعة
        </span>
        <span>كل قطعة مميزة، وكل عملية محفوظة</span>
      </div>
      {modal === 'pay' && (
        <Modal title="إتمام الدفع" onClose={() => !action.busy && setModal(null)}>
          <div className="pay-total">{money(total)}</div>
          <p className="muted">
            {network === 'offline'
              ? 'حفظ محلي للقطع المخصصة فقط؛ الفاتورة بانتظار المزامنة.'
              : 'تسجيل وسيلة التحصيل فقط، دون معالجة بيانات البطاقة.'}
          </p>
          <Payments rows={rows} onChange={setRows} total={total} />
          <ErrorBox error={action.error} />
          <Button variant="primary full" busy={action.busy} onClick={finish}>
            {network === 'offline' ? 'حفظ البيع دون اتصال' : 'تأكيد التحصيل وإتمام البيع'}
          </Button>
        </Modal>
      )}
      {modal === 'hold' && (
        <Modal title="تعليق الفاتورة" onClose={() => setModal(null)}>
          <Field
            label="اسم الفاتورة المعلقة"
            maxLength={100}
            value={holdName}
            onChange={(e) => setHoldName(e.target.value)}
          />
          <p className="info">
            يحجز الخادم القطع لمدة محددة. بيانات العميل والخصم لا تدعمها عملية إكمال الحجز الحالية؛
            لن تُرسل تلقائياً.
          </p>
          <ErrorBox error={action.error} />
          <Button
            variant="primary full"
            busy={action.busy}
            disabled={!holdName.trim()}
            onClick={hold}
          >
            حفظ وحجز القطع
          </Button>
        </Modal>
      )}
      {modal === 'customer' && (
        <Modal title="العميل" onClose={() => setModal(null)}>
          <Field
            label="رقم الموبايل"
            dir="ltr"
            type="tel"
            value={customerPhone}
            onChange={(e) => {
              setCustomerPhone(e.target.value)
              setCustomers(null)
            }}
          />
          <Button
            busy={action.busy}
            onClick={() =>
              action.run(async () =>
                setCustomers(
                  await api(`/customers/search?phone=${encodeURIComponent(phone(customerPhone))}`)
                )
              )
            }
          >
            <Search size={16} />
            بحث بالرقم
          </Button>
          {customers?.map((c) => (
            <button
              className="customer-result"
              key={c.id}
              onClick={() =>
                action.run(async () => {
                  await save({ ...draft, customer: { id: c.id, name: c.name, points: c.points } })
                  setModal(null)
                })
              }
            >
              {c.name}
              <span>{c.points} نقطة</span>
            </button>
          ))}
          {customers?.length === 0 && (
            <>
              <p>لا يوجد عميل بهذا الرقم. يمكنك إضافته.</p>
              <Field
                label="اسم العميل"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
              <Button
                busy={action.busy}
                disabled={!customerName.trim()}
                onClick={() =>
                  action.run(async () => {
                    const op = await prepareOperation({
                      userId: user.id,
                      path: '/customers',
                      body: { name: customerName, phone: phone(customerPhone) },
                    })
                    const c = await executeOperation(op, user.id)
                    await save({ ...draft, customer: { id: c.id, name: c.name, points: c.points } })
                    setModal(null)
                  })
                }
              >
                إضافة العميل
              </Button>
            </>
          )}
          <ErrorBox error={action.error} />
        </Modal>
      )}
      {typeof modal === 'object' && modal?.discount !== undefined && (
        <Modal title="خصم القطعة" onClose={() => setModal(null)}>
          <Field label="نوع الخصم">
            <select value={discountType} onChange={(e) => setDiscountType(e.target.value)}>
              <option value="fixed">مبلغ بالجنيه</option>
              <option value="percent">نسبة مئوية</option>
            </select>
          </Field>
          <Field
            label="قيمة الخصم"
            dir="ltr"
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
          />
          <ErrorBox error={action.error} />
          <Button
            variant="primary"
            onClick={() =>
              action.run(async () => {
                const p = draft.items[modal.discount]
                const input = minor(discount)
                if (discountType === 'percent' && input > 10000)
                  throw new Error('النسبة لا تتجاوز ١٠٠٪')
                const value =
                  discountType === 'percent'
                    ? Number((BigInt(p.price.current_minor) * BigInt(input)) / 10000n)
                    : input
                if (p.price.current_minor - value < p.price.minimum_minor)
                  throw new Error('السعر أقل من الحد الأدنى المسموح')
                await save({
                  ...draft,
                  items: draft.items.map((p, i) =>
                    i === modal.discount ? { ...p, discount_minor: value } : p
                  ),
                })
                setModal(null)
              })
            }
          >
            تطبيق الخصم
          </Button>
        </Modal>
      )}
      {modal === 'discard' && (
        <Modal title="إلغاء المسودة؟" onClose={() => setModal(null)}>
          <p>سيتم حذف هذه المسودة المحلية. لا يلغي ذلك أي بيع مكتمل.</p>
          <ErrorBox error={action.error} />
          <Button
            variant="danger"
            onClick={() =>
              action.run(async () => {
                if (
                  (await all('operations', user.id)).some(
                    (o) =>
                      o.draftId === draft.id && !['acknowledged', 'rejected'].includes(o.status)
                  )
                )
                  throw new Error('توجد عملية غير محسومة مرتبطة بهذه المسودة')
                await remove('drafts', draft.id)
                const d = newDraft(user.id)
                await put('drafts', d)
                setDrafts((ds) => [...ds.filter((x) => x.id !== draft.id), d])
                setActive(d.id)
                setModal(null)
              })
            }
          >
            <X size={16} />
            تأكيد الإلغاء
          </Button>
        </Modal>
      )}
      {modal === 'receipt' && (
        <Modal
          title={saved.provisional ? 'تم الحفظ محلياً — بانتظار المزامنة' : 'تمت البيعة بنجاح'}
          onClose={() => setModal(null)}
        >
          <Receipt sale={saved} />
          <Button variant="primary full" onClick={() => setModal(null)}>
            فاتورة جديدة
          </Button>
        </Modal>
      )}
    </>
  )
}
function ShieldCheckIcon() {
  return <Check size={15} />
}
