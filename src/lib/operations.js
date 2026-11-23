import { api, publicSale } from './api'
import { all, db, get, put } from './db'
export const isPending = (o) => !['acknowledged', 'rejected'].includes(o.status)
export async function prepareOperation({ userId, path, body, draftId, effect }) {
  const prepare = async () => {
    const pending = (await all('operations', userId)).find(
      (o) => isPending(o) && (draftId ? o.draftId === draftId : o.path === path)
    )
    if (pending) {
      if (JSON.stringify(pending.body) !== JSON.stringify(body))
        throw new Error('توجد عملية سابقة غير محسومة. افتح المزامنة لاستعادتها أولاً.')
      return pending
    }
    const operation = {
      id: crypto.randomUUID(),
      userId,
      path,
      body,
      draftId,
      effect,
      createdAt: Date.now(),
      status: 'pending',
    }
    await put('operations', operation)
    return operation
  }
  return navigator.locks
    ? navigator.locks.request(`prepare:${userId}:${draftId || path}`, prepare)
    : prepare()
}
export async function executeOperation(operation, currentUserId, approvalPassword) {
  if (operation.userId !== currentUserId) throw new Error('يجب تسجيل دخول صاحب العملية الأصلي')
  const run = async () => {
    const existing = await get('operations', operation.id)
    if (existing?.status === 'acknowledged') return existing.result
    try {
      const actor = await api('/auth/me')
      if (actor.id !== currentUserId)
        throw Object.assign(
          new Error('تغيرت جلسة المستخدم. سجل دخول صاحب العملية قبل الاستعادة.'),
          { status: 401 }
        )
      if (operation.path.endsWith('/void') && !approvalPassword)
        throw new Error('افتحي الفاتورة وأعيدي إدخال بيانات اعتماد المدير لإعادة نفس العملية')
      const body = operation.path.endsWith('/void')
        ? { ...operation.body, approver_password: approvalPassword }
        : operation.body
      const result = await api(operation.path, { method: 'POST', body, key: operation.id })
      if (
        operation.offline &&
        (result?.acknowledged !== true || result.event_uuid !== operation.id)
      )
        throw Object.assign(new Error('لم يؤكد الخادم استلام الحدث'), { uncertain: true })
      const tx = (await db()).transaction(['operations', 'sales', 'drafts', 'meta'], 'readwrite', {
        durability: 'strict',
      })
      const sale = operation.offline
        ? result.sale
        : operation.path === '/pos/sales' || operation.body?.action === 'complete'
          ? result
          : null
      if (sale) {
        await tx
          .objectStore('sales')
          .put({
            ...publicSale(sale),
            id: operation.offline ? operation.id : sale.id,
            serverId: sale.id,
            userId: currentUserId,
          })
        if (operation.draftId) await tx.objectStore('drafts').delete(operation.draftId)
      }
      if (operation.effect === 'shift')
        await tx.objectStore('meta').put({ id: `shift:${currentUserId}`, value: result.id })
      if (operation.effect === 'device')
        await tx.objectStore('meta').put({ id: `device:${currentUserId}`, value: result.id })
      if (operation.effect === 'hold' && operation.draftId) {
        const draft = await tx.objectStore('drafts').get(operation.draftId)
        if (draft)
          await tx
            .objectStore('drafts')
            .put({ ...draft, holdId: result.id, expires_at: result.expires_at })
      }
      await tx
        .objectStore('operations')
        .put({
          ...operation,
          status: 'acknowledged',
          result: sale ? publicSale(sale) : result,
          acknowledgedAt: new Date().toISOString(),
        })
      await tx.done
      return result
    } catch (error) {
      await put('operations', {
        ...operation,
        status: error.uncertain ? 'pending' : 'conflict',
        error: error.message,
        code: error.code,
        httpStatus: error.status,
      })
      throw error
    }
  }
  return navigator.locks ? navigator.locks.request(`jamila-operation:${operation.id}`, run) : run()
}
export async function rejectFailedOperation(id) {
  const op = await get('operations', id)
  if (
    !op ||
    op.offline ||
    op.code === 'idempotency_conflict' ||
    ![403, 404, 409, 422].includes(op.httpStatus)
  )
    throw new Error('نتيجة العملية غير مؤكدة؛ لا يمكن تجاوزها')
  await put('operations', { ...op, status: 'rejected', resolvedAt: new Date().toISOString() })
}
export async function syncPending(userId) {
  const run = async () => {
    const rows = (await all('operations', userId))
      .filter((o) => o.offline && o.status !== 'acknowledged')
      .sort((a, b) => a.sequence - b.sequence)
    for (const operation of rows) {
      if (operation.status === 'conflict')
        throw new Error('يوجد تعارض يحتاج إلى تسوية قبل متابعة المزامنة')
      await executeOperation(operation, userId)
    }
  }
  if (!navigator.locks)
    throw new Error('يتطلب التزامن متصفحاً يدعم قفل النوافذ؛ استخدم Edge أو Chrome محدثاً')
  return navigator.locks.request('jamila-sync', run)
}
