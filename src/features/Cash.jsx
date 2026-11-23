import { useAction } from '../lib/useAction'
import { useState } from 'react'
import { useSelector } from 'react-redux'
import { ReceiptText, ArrowDownLeft, ArrowUpRight, CheckCircle2 } from 'lucide-react'
import { Button, Field, ErrorBox } from '../components/ui'
import { tenderNames } from '../lib/payments'
import { minor } from '../lib/money'
import { executeOperation, prepareOperation } from '../lib/operations'
import { invalidate } from '../store'
export default function Cash({ expense = false }) {
  const { user, network } = useSelector((s) => s.session)
  const action = useAction()
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [method, setMethod] = useState('cash')
  const [drawer, setDrawer] = useState(true)
  const [direction, setDirection] = useState('in')
  const [saved, setSaved] = useState(null)
  const submit = (e) => {
    e.preventDefault()
    action.run(async () => {
      const value = minor(amount)
      if (!value || value > 100000000)
        throw new Error('المبلغ يجب أن يكون موجباً وضمن الحد المسموح')
      const body = expense
        ? { amount_minor: value, description, method, drawer_paid: drawer }
        : { amount_minor: direction === 'out' ? -value : value, reason: description }
      const op = await prepareOperation({
        userId: user.id,
        path: expense ? '/expenses' : '/pos/cash-movements',
        body,
      })
      const result = await executeOperation(op, user.id)
      setSaved(result.id)
      setAmount('')
      setDescription('')
      invalidate()
    })
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">حركة المتجر</span>
          <h1>{expense ? 'المصروفات' : 'الحركات النقدية'}</h1>
          <p>
            {expense
              ? 'سجلي مصروفات العمل ووسيلة دفعها.'
              : 'تسجيل إدخال أو سحب نقد من درج الوردية.'}
          </p>
        </div>
      </div>
      <div className="two-column">
        <form className="panel form-panel" onSubmit={submit}>
          <h2>{expense ? 'مصروف جديد' : 'حركة جديدة'}</h2>
          {!expense && (
            <div className="segmented">
              <button
                type="button"
                className={direction === 'in' ? 'active' : ''}
                onClick={() => setDirection('in')}
              >
                <ArrowDownLeft size={17} />
                إيداع نقدي
              </button>
              <button
                type="button"
                className={direction === 'out' ? 'active' : ''}
                onClick={() => setDirection('out')}
              >
                <ArrowUpRight size={17} />
                سحب نقدي
              </button>
            </div>
          )}
          <Field
            label="المبلغ بالجنيه"
            dir="ltr"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <Field
            label={expense ? 'وصف المصروف' : 'سبب الحركة'}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={expense ? 255 : 500}
            required
          />
          {expense && (
            <>
              <Field label="طريقة الدفع">
                <select
                  value={method}
                  onChange={(e) => {
                    setMethod(e.target.value)
                    if (e.target.value !== 'cash') setDrawer(false)
                  }}
                >
                  {Object.entries(tenderNames).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={drawer}
                  disabled={method !== 'cash'}
                  onChange={(e) => setDrawer(e.target.checked)}
                />
                دُفع من درج الوردية الحالية
              </label>
            </>
          )}
          <ErrorBox error={action.error} />
          {saved && (
            <div role="status" className="success">
              <CheckCircle2 size={18} />
              تم التسجيل، المرجع #{saved}
            </div>
          )}
          <Button
            variant="primary full"
            type="submit"
            busy={action.busy}
            disabled={network !== 'online'}
          >
            تأكيد التسجيل
          </Button>
        </form>
        <aside className="panel guidance">
          <ReceiptText size={32} />
          <h2>دفتر يومك، واضح ودقيق</h2>
          <p>مصروف الدرج ينشئ حركة نقدية تلقائياً. لا تسجلي سحباً إضافياً لنفس المصروف.</p>
          <p>المصروف المدفوع خارج الدرج لا يرتبط بالوردية. الوقت يُسجل بواسطة الخادم.</p>
          <p>تتطلب الحركات اتصالاً بالخادم.</p>
        </aside>
      </div>
    </>
  )
}
