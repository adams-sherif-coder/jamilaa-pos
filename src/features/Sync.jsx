import { useAction } from '../lib/useAction'
import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { CloudUpload, RefreshCw, ShieldCheck, HardDrive, Download } from 'lucide-react'
import { Button, Empty, ErrorBox, Field } from '../components/ui'
import { api } from '../lib/api'
import { all, get, put, saveBootstrap } from '../lib/db'
import {
  executeOperation,
  prepareOperation,
  rejectFailedOperation,
  syncPending,
} from '../lib/operations'
import { dateTime, money } from '../lib/money'
import { invalidate, patch } from '../store'
export default function Sync() {
  const { user, deviceId, shiftId, network, lastSuccess } = useSelector((s) => s.session)
  const dispatch = useDispatch()
  const action = useAction()
  const [operations, setOperations] = useState([])
  const [allocations, setAllocations] = useState([])
  const [device, setDevice] = useState(deviceId || '')
  const [name, setName] = useState('محطة جميلة')
  const [station, setStation] = useState(import.meta.env.VITE_STATION_ID || '1')
  const [codes, setCodes] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [persistent, setPersistent] = useState(null)
  async function refresh() {
    setOperations(await all('operations', user.id))
    setAllocations(
      (await all('allocations', user.id)).filter((a) => a.deviceId === deviceId && !a.consumed)
    )
  }
  useEffect(() => {
    all('operations', user.id).then(setOperations).catch(action.setError)
    all('allocations', user.id)
      .then((rows) => setAllocations(rows.filter((a) => a.deviceId === deviceId && !a.consumed)))
      .catch(action.setError)
    navigator.storage?.persisted().then(setPersistent)
  }, [deviceId, user.id]) // eslint-disable-line react-hooks/exhaustive-deps
  async function bootstrap(id = deviceId) {
    const data = await api(`/pos/devices/${id}/bootstrap`)
    await saveBootstrap(data, user.id, Number(id))
    await refresh()
  }
  async function operation(path, body, effect) {
    const op = await prepareOperation({ userId: user.id, path, body, effect })
    const result = await executeOperation(op, user.id)
    await refresh()
    return result
  }
  const pending = operations.filter((o) => !['acknowledged', 'rejected'].includes(o.status))
  const exportRecovery = async () => {
    const payload = {
      format: 'jamila-recovery-v1',
      exportedAt: new Date().toISOString(),
      userId: user.id,
      operations: pending,
      allocations: await all('allocations', user.id),
      sales: (await all('sales', user.id)).filter((s) => s.provisional),
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `jamila-recovery-${Date.now()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">أمان عملياتك</span>
          <h1>المزامنة وصحة الجهاز</h1>
          <p>العمليات غير المؤكدة تبقى محفوظة حتى تأكيد الخادم.</p>
        </div>
        <Button onClick={() => action.run(refresh)}>
          <RefreshCw size={16} />
          تحديث
        </Button>
      </div>
      <ErrorBox error={action.error} />
      <div className="stat-grid">
        <section className="panel stat">
          <CloudUpload />
          <span>بانتظار التسوية</span>
          <strong>{pending.length}</strong>
        </section>
        <section className="panel stat">
          <HardDrive />
          <span>قطع مخصصة متبقية</span>
          <strong>{allocations.length}</strong>
        </section>
        <section className="panel stat">
          <ShieldCheck />
          <span>الاتصال بالخادم</span>
          <strong className="status-word">
            {network === 'online' ? 'متصل' : network === 'offline' ? 'غير متصل' : 'جارٍ التحقق'}
          </strong>
          <small>آخر نجاح: {dateTime(lastSuccess)}</small>
        </section>
        <section className="panel stat">
          <HardDrive />
          <span>حماية التخزين</span>
          <strong className="status-word">{persistent ? 'تخزين مستمر' : 'تخزين عادي'}</strong>
          <Button
            onClick={() => action.run(async () => setPersistent(await navigator.storage.persist()))}
          >
            طلب حماية التخزين
          </Button>
        </section>
      </div>
      <section className="panel form-panel">
        <div className="section-heading">
          <h2>العمليات المعلقة</h2>
          <div className="button-wrap">
            <Button onClick={() => action.run(exportRecovery)}>
              <Download size={16} />
              نسخة استرداد
            </Button>
            <Button
              variant="primary"
              busy={action.busy}
              onClick={() =>
                action.run(async () => {
                  await api('/auth/me')
                  await syncPending(user.id)
                  await refresh()
                  invalidate()
                })
              }
            >
              مزامنة المبيعات
            </Button>
          </div>
        </div>
        {!pending.length ? (
          <Empty
            title="لا توجد عمليات معلقة"
            text="كل العمليات المحلية المؤكدة تمت تسويتها."
            icon={CloudUpload}
          />
        ) : (
          pending.map((o) => (
            <div className="operation" key={o.id}>
              <div>
                <b>{o.offline ? 'بيع دون اتصال' : 'عملية تحتاج تأكيداً'}</b>
                <small dir="ltr">{o.id}</small>
                <small>{dateTime(new Date(o.createdAt))}</small>
                <p>{o.error || 'بانتظار تأكيد الخادم'}</p>
              </div>
              <Button
                busy={action.busy}
                onClick={() =>
                  action.run(async () => {
                    if (o.offline && pending.some((p) => p.offline && p.sequence < o.sequence))
                      throw new Error('يجب تسوية العمليات السابقة أولاً')
                    await executeOperation(o, user.id)
                    await refresh()
                    invalidate()
                  })
                }
              >
                إعادة نفس الطلب
              </Button>
              {!o.offline &&
                o.code !== 'idempotency_conflict' &&
                [403, 404, 409, 422].includes(o.httpStatus) && (
                  <Button
                    onClick={() =>
                      action.run(async () => {
                        await rejectFailedOperation(o.id)
                        await refresh()
                      })
                    }
                  >
                    إقرار الرفض وتصحيح المسودة
                  </Button>
                )}
            </div>
          ))
        )}
      </section>
      <div className="two-column">
        <section className="panel form-panel">
          <h2>إعداد جهاز المتجر</h2>
          <Field
            label="رقم الجهاز المسجل"
            type="number"
            min="1"
            value={device}
            onChange={(e) => setDevice(e.target.value)}
          />
          <Button
            busy={action.busy}
            disabled={!device}
            onClick={() =>
              action.run(async () => {
                await bootstrap(Number(device))
                await put('meta', { id: `device:${user.id}`, value: Number(device) })
                dispatch(patch({ deviceId: Number(device) }))
              })
            }
          >
            ربط الجهاز والتحقق
          </Button>
          {user.role !== 'employee' && (
            <>
              <hr />
              <Field
                label="اسم الجهاز الجديد"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Field
                label="رقم المحطة"
                type="number"
                min="1"
                value={station}
                onChange={(e) => setStation(e.target.value)}
              />
              <Button
                busy={action.busy}
                onClick={() =>
                  action.run(async () => {
                    const d = await operation(
                      '/pos/devices',
                      { name, station_id: Number(station) },
                      'device'
                    )
                    setDevice(d.id)
                    dispatch(patch({ deviceId: d.id }))
                    await bootstrap(d.id)
                  })
                }
              >
                تسجيل جهاز جديد
              </Button>
            </>
          )}
        </section>
        <section className="panel form-panel">
          <h2>تحضير قطع للبيع دون اتصال</h2>
          <p className="muted">تُحجز هذه القطع حصرياً للجهاز والكاشير والوردية الحالية.</p>
          <Field label="الباركود (كل قطعة في سطر)">
            <textarea dir="ltr" value={codes} onChange={(e) => setCodes(e.target.value)} />
          </Field>
          <Button
            variant="primary"
            disabled={!deviceId || !shiftId || network !== 'online'}
            busy={action.busy}
            onClick={() =>
              action.run(async () => {
                const barcodes = codes.split(/[\s,]+/).filter(Boolean)
                if (!barcodes.length || new Set(barcodes).size !== barcodes.length)
                  throw new Error('أدخلي باركودات غير مكررة')
                await operation(`/pos/devices/${deviceId}/allocate`, { barcodes })
                await bootstrap()
                setCodes('')
              })
            }
          >
            تخصيص القطع من الخادم
          </Button>
          <p className="info">
            لا خصومات أو عملاء مسجلين أو نقاط أو مرتجعات دون اتصال. استعادة الجلسة بعد إعادة تشغيل
            المتصفح تتطلب الاتصال.
          </p>
        </section>
      </div>
      <section className="panel form-panel">
        <h2>المخزون المخصص المتبقي</h2>
        {allocations.map((a) => (
          <div className="summary-line" key={a.id}>
            <bdi>{a.barcode}</bdi>
            <span>وردية {a.shift_id}</span>
            <strong>{money(a.price_minor)}</strong>
          </div>
        ))}
        <label className="check-label">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          راجعت القطع المتبقية فعلياً، ولا توجد مبيعات غير متزامنة على الجهاز
        </label>
        <Button
          disabled={!confirmed || !allocations.length || !!pending.length || network !== 'online'}
          busy={action.busy}
          onClick={() =>
            action.run(() =>
              navigator.locks.request('jamila-stock', async () => {
                if (
                  (await all('operations')).some(
                    (o) => !['acknowledged', 'rejected'].includes(o.status)
                  )
                )
                  throw new Error('توجد عمليات غير محسومة على الجهاز')
                const entitlements = allocations
                  .filter((a) => Number(a.shift_id) === Number(shiftId))
                  .map((a) => a.entitlement)
                await operation(`/pos/devices/${deviceId}/release`, {
                  entitlements,
                  outbox_empty: true,
                  physical_stock_confirmed: true,
                })
                for (const a of allocations.filter((a) => entitlements.includes(a.entitlement))) {
                  const latest = await get('allocations', a.id)
                  await put('allocations', { ...latest, consumed: 'released' })
                }
                await refresh()
                setConfirmed(false)
              })
            )
          }
        >
          تحرير القطع بعد الجرد
        </Button>
      </section>
      <p className="muted">
        نسخة الاسترداد تحتوي بيانات تشغيلية حساسة؛ احتفظي بها لدى المسؤول. لا تمسحي بيانات المتصفح.
        لا يوجد إغلاق وردية دون اتصال.
      </p>
    </>
  )
}
