import { useAction } from './lib/useAction'
import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Routes, Route, NavLink, Navigate, Link } from 'react-router'
import {
  ShoppingBag,
  LayoutGrid,
  Pause,
  ReceiptText,
  RotateCcw,
  Wallet,
  ArrowLeftRight,
  Clock3,
  CloudUpload,
  LogOut,
  ChevronLeft,
  ExternalLink,
  Menu,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { api } from './lib/api'
import { all, get } from './lib/db'
import { syncPending } from './lib/operations'
import { patch, server } from './store'
import { Button, ErrorBox } from './components/ui'
import Login from './features/Login'
import Checkout from './features/Checkout'
import Shift from './features/Shift'
import Cash from './features/Cash'
import Holds from './features/Holds'
import History from './features/History'
import Sync from './features/Sync'
const navigation = [
  ['/', 'نقطة البيع', LayoutGrid],
  ['/holds', 'الفواتير المعلقة', Pause],
  ['/invoices', 'الفواتير', ReceiptText],
  ['/returns', 'المرتجعات والاستبدال', RotateCcw],
  ['/expenses', 'المصروفات', Wallet],
  ['/cash', 'الحركات النقدية', ArrowLeftRight],
  ['/shift', 'ورديتي', Clock3],
  ['/sync', 'المزامنة والجهاز', CloudUpload],
]
export default function App() {
  const { user, expired, network, shiftId } = useSelector((s) => s.session)
  const dispatch = useDispatch()
  const [loading, setLoading] = useState(true)
  const [menu, setMenu] = useState(false)
  const action = useAction()
  useEffect(() => {
    let live = true
    api('/auth/me')
      .then(async (user) => {
        const [shift, device] = await Promise.all([
          get('meta', `shift:${user.id}`),
          get('meta', `device:${user.id}`),
        ])
        if (live)
          dispatch(
            patch({
              user,
              expired: false,
              shiftId: shift?.value || null,
              deviceId: device?.value || null,
            })
          )
      })
      .catch(() => {})
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [dispatch])
  useEffect(() => {
    if (!user || expired) return
    let stopped = false
    let timer
    let failures = 0
    async function tick() {
      if (!document.hidden) {
        try {
          const actual = await api('/auth/me')
          if (actual.id !== user.id) {
            dispatch(patch({ expired: true }))
            return
          }
          await syncPending(user.id)
          failures = 0
        } catch {
          failures++
        }
      }
      if (!stopped) timer = setTimeout(tick, Math.min(300000, 30000 * 2 ** failures))
    }
    timer = setTimeout(tick, 30000)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [user, expired, dispatch])
  async function logout() {
    await action.run(async () => {
      if ((await all('operations')).some((o) => !['acknowledged', 'rejected'].includes(o.status)))
        throw new Error(
          'لا يمكن تسجيل الخروج مع عمليات غير مؤكدة. افتحي المزامنة لاستعادتها بنفس المستخدم.'
        )
      await api('/auth/logout', { method: 'POST', body: {} })
      dispatch(server.util.resetApiState())
      dispatch(patch({ user: null, shiftId: null, deviceId: null }))
    })
  }
  if (loading)
    return (
      <div className="app-loading">
        <ShoppingBag />
        <h2>جميلة كلوزت</h2>
        <p>جارٍ التحقق من الجلسة…</p>
      </div>
    )
  if (!user || expired) return <Login />
  return (
    <div className="app-shell">
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <Link className="brand" to="/">
          <span className="brand-mark">ج</span>
          <div>
            <strong>جميلة كلوزت</strong>
            <small>JAMILA CLOSET</small>
          </div>
        </Link>
        <div className="store-label">
          <ShoppingBag size={16} />
          <span>نقطة بيع المتجر</span>
          <span className="dot" />
        </div>
        <span className="nav-caption">مساحة العمل</span>
        <nav>
          {navigation.map(([path, label, Icon]) => (
            <NavLink key={path} to={path} end={path === '/'} onClick={() => setMenu(false)}>
              <Icon size={19} />
              <span>{label}</span>
              <ChevronLeft className="nav-chevron" size={15} />
            </NavLink>
          ))}
        </nav>
        {user.role !== 'employee' && import.meta.env.VITE_ADMIN_URL && (
          <a
            className="admin-link"
            href={import.meta.env.VITE_ADMIN_URL}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={16} />
            لوحة إدارة المتجر
          </a>
        )}
        <div className="sidebar-bottom">
          <div className="help-card">
            <span>يوم عمل مرتب</span>
            <p>
              راجعي المزامنة والوردية
              <br />
              قبل إنهاء يومك.
            </p>
            <Link to="/shift">
              عرض الوردية <ChevronLeft size={14} />
            </Link>
          </div>
          <div className="profile">
            <span className="avatar">{user.name?.slice(0, 1)}</span>
            <div>
              <strong>{user.name}</strong>
              <small>
                {
                  { employee: 'كاشير المتجر', manager: 'مدير المتجر', owner: 'صاحب المتجر' }[
                    user.role
                  ]
                }
              </small>
            </div>
            <button className="icon-button" aria-label="تسجيل الخروج" onClick={logout}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="app-content">
        <header className="topbar">
          <div className="topbar-title">
            <button
              className="icon-button mobile-menu"
              aria-label="القائمة"
              onClick={() => setMenu(!menu)}
            >
              <Menu />
            </button>
            <span>جميلة كلوزت</span>
            <span className="divider">/</span>
            <strong>نقطة البيع</strong>
          </div>
          <div className="topbar-status">
            <span className={`connection ${network === 'online' ? '' : 'disconnected'}`}>
              {network === 'online' ? <Wifi size={15} /> : <WifiOff size={15} />}
              {network === 'online'
                ? 'وضع تجريبي محلي'
                : network === 'offline'
                  ? 'غير متصل'
                  : 'جارٍ التحقق'}
            </span>
            <Link to="/shift" className="shift-pill">
              <Clock3 size={15} />
              {shiftId ? `الوردية #${shiftId}` : 'لا توجد وردية'}
            </Link>
            <span className="avatar small">{user.name?.slice(0, 1)}</span>
          </div>
        </header>
        <main className="main-content">
          <ErrorBox error={action.error} />
          <Routes>
            <Route path="/" element={<Checkout />} />
            <Route path="/holds" element={<Holds />} />
            <Route path="/invoices" element={<History />} />
            <Route path="/returns" element={<History returns />} />
            <Route path="/expenses" element={<Cash key="expenses" expense />} />
            <Route path="/cash" element={<Cash key="cash" />} />
            <Route path="/shift" element={<Shift />} />
            <Route path="/sync" element={<Sync />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="app-footer">
          <span>جميلة كلوزت · مصمم ليوم عمل أجمل</span>
          <Button
            variant="text"
            onClick={() =>
              action.run(async () => {
                await api('/auth/me')
              })
            }
          >
            التحقق من الاتصال
          </Button>
        </footer>
      </div>
    </div>
  )
}
