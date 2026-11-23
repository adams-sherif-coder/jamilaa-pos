import { openDB } from 'idb'
import { validatePayments } from './money'
let database
export function db() {
  return (database ||= openDB('jamila-demo-pos', 1, {
    upgrade(db) {
      for (const name of ['drafts', 'operations', 'sales', 'allocations', 'meta'])
        db.createObjectStore(name, { keyPath: 'id' })
    },
    blocking() {
      database?.then((d) => d.close())
      database = null
    },
  }))
}
export async function put(store, value) {
  return (await db()).put(store, structuredClone(value))
}
export async function get(store, id) {
  return (await db()).get(store, id)
}
export async function remove(store, id) {
  return (await db()).delete(store, id)
}
export async function all(store, userId) {
  const rows = await (await db()).getAll(store)
  return userId === undefined ? rows : rows.filter((x) => x.userId === userId)
}
export async function saveBootstrap(data, userId, deviceId) {
  if (data.protocol_version !== 1 || data.device.status !== 'active')
    throw new Error('الجهاز أو إصدار بروتوكول العمل غير متاح')
  const tx = (await db()).transaction(['allocations', 'meta'], 'readwrite')
  const current = await tx.objectStore('allocations').getAll()
  const issued = new Set(data.allocations.map((a) => a.entitlement))
  for (const old of current)
    if (
      old.userId === userId &&
      old.deviceId === deviceId &&
      !old.consumed &&
      !issued.has(old.entitlement)
    )
      await tx.objectStore('allocations').put({ ...old, consumed: 'server-reconciled' })
  for (const a of data.allocations) {
    const id = `${userId}:${deviceId}:${a.barcode}`
    const old = await tx.objectStore('allocations').get(id)
    await tx
      .objectStore('allocations')
      .put({
        ...a,
        price_minor: Number(a.price_minor),
        minimum_minor: Number(a.minimum_minor),
        id,
        userId,
        deviceId,
        consumed: (old?.entitlement === a.entitlement && old?.consumed) || false,
      })
  }
  await tx
    .objectStore('meta')
    .put({ id: `bootstrap:${userId}:${deviceId}`, ...data, userId, savedAt: Date.now() })
  await tx.done
}
// A single read-write transaction serializes consumption across browser tabs.
export async function commitOffline(options) {
  if (!navigator.locks) throw new Error('البيع دون اتصال يتطلب متصفحاً يدعم قفل النوافذ')
  return navigator.locks.request('jamila-stock', () => commitOfflineTransaction(options))
}
async function commitOfflineTransaction({
  userId,
  deviceId,
  shiftId,
  draftId,
  barcodes,
  payments,
  labels = {},
}) {
  const tx = (await db()).transaction(
    ['allocations', 'operations', 'sales', 'drafts', 'meta'],
    'readwrite',
    { durability: 'strict' }
  )
  try {
    const bootstrap = await tx.objectStore('meta').get(`bootstrap:${userId}:${deviceId}`)
    if (
      !bootstrap ||
      bootstrap.device.status !== 'active' ||
      !barcodes.length ||
      barcodes.length > 100 ||
      new Set(barcodes).size !== barcodes.length
    )
      throw new Error('لا توجد صلاحية تخصيص صالحة لهذه القطع')
    const pieces = []
    for (const barcode of barcodes) {
      const a = await tx.objectStore('allocations').get(`${userId}:${deviceId}:${barcode}`)
      if (
        !a ||
        a.consumed ||
        Number(a.shift_id) !== Number(shiftId) ||
        a.price_minor < a.minimum_minor
      )
        throw new Error('القطعة غير مخصصة لهذه الوردية أو تم بيعها من نافذة أخرى')
      pieces.push(a)
    }
    const total = pieces.reduce((s, a) => s + Number(a.price_minor), 0)
    validatePayments(payments, total, bootstrap.tenders)
    const id = crypto.randomUUID()
    const body = {
      event_uuid: id,
      occurred_at: new Date().toISOString(),
      items: pieces.map((a) => ({
        barcode: a.barcode,
        entitlement: a.entitlement,
        version: Number(a.version),
      })),
      payments,
    }
    const sale = {
      id,
      userId,
      deviceId,
      shiftId,
      provisional: true,
      number: id,
      total_minor: total,
      completed_at: body.occurred_at,
      payments,
      items: pieces.map((a) => ({
        id: a.barcode,
        paid_minor: a.price_minor,
        regular_minor: a.price_minor,
        snapshot: { barcode: a.barcode, name_ar: labels[a.barcode] || 'قطعة مخصصة' },
      })),
    }
    const sequence = (await tx.objectStore('meta').get('sequence'))?.value || 0
    await tx.objectStore('meta').put({ id: 'sequence', value: sequence + 1 })
    await tx
      .objectStore('operations')
      .put({
        id,
        userId,
        deviceId,
        shiftId,
        draftId,
        sequence: sequence + 1,
        path: `/pos/devices/${deviceId}/sync`,
        body,
        status: 'pending',
        createdAt: Date.now(),
        offline: true,
      })
    await tx.objectStore('sales').put(sale)
    for (const a of pieces) await tx.objectStore('allocations').put({ ...a, consumed: id })
    await tx.objectStore('drafts').delete(draftId)
    await tx.done
    return sale
  } catch (error) {
    tx.abort()
    await tx.done.catch(() => {})
    throw error
  }
}
