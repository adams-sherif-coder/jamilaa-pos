import { useAction } from '../lib/useAction'
import { useEffect, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { ArrowLeft, LockKeyhole, ScanBarcode, ShieldCheck, ShoppingBag } from 'lucide-react'
import { api, csrf } from '../lib/api'
import { get } from '../lib/db'
import { patch } from '../store'
import { Button, ErrorBox, Field } from '../components/ui'
export default function Login() {
  const dispatch = useDispatch()
  const action = useAction()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState('')
  const widget = useRef(null)
  useEffect(() => {
    if (!import.meta.env.VITE_TURNSTILE_SITE_KEY) return
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.onload = () => {
      if (widget.current)
        window.turnstile.render(widget.current, {
          sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
          action: 'login',
          callback: setToken,
          'expired-callback': () => setToken(''),
        })
    }
    document.head.append(script)
    return () => {
      script.remove()
    }
  }, [])
  async function login(e) {
    e.preventDefault()
    await action.run(async () => {
      await csrf()
      await api('/auth/login', {
        method: 'POST',
        body: { email, password, ...(token ? { bot_token: token } : {}) },
      })
      setPassword('')
      const user = await api('/auth/me')
      const shift = await get('meta', `shift:${user.id}`)
      const device = await get('meta', `device:${user.id}`)
      dispatch(
        patch({
          user,
          expired: false,
          shiftId: shift?.value || null,
          deviceId: device?.value || null,
        })
      )
    })
  }
  return (
    <main className="login-page">
      <section className="login-story">
        <div className="brand light">
          <span className="brand-mark">ج</span>
          <div>
            <strong>جميلة كلوزت</strong>
            <small>JAMILA CLOSET</small>
          </div>
        </div>
        <div className="login-story-body">
          <span className="eyebrow">مساحة عملك، بكل بساطة</span>
          <h1>
            كل قطعة لها حكاية.
            <br />
            وكل بيعة بداية جديدة.
          </h1>
          <p>
            كل ما تحتاجينه لإدارة مبيعات المتجر،
            <br />
            في مكان واحد مصمم من أجلك.
          </p>
          <div className="story-cards">
            <span>
              <ScanBarcode />
              بيع سريع بالباركود
            </span>
            <span>
              <ShieldCheck />
              حفظ آمن للعمليات
            </span>
          </div>
        </div>
        <small>جميلة كلوزت · نظام إدارة نقطة البيع</small>
        <div className="decor-circle" />
      </section>
      <section className="login-form-area">
        <div className="login-form">
          <div className="login-icon">
            <ShoppingBag />
          </div>
          <span className="eyebrow">أهلاً بعودتك</span>
          <h2>يوم جميل، ومبيعات أجمل</h2>
          <p>سجلي الدخول لبدء العمل في المتجر.</p>
          <form onSubmit={login}>
            <Field
              label="البريد الإلكتروني"
              type="email"
              dir="ltr"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@jamilacloset.com"
            />
            <Field
              label="كلمة المرور"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
            <div ref={widget} />
            <ErrorBox error={action.error} />
            <Button variant="primary full" busy={action.busy} type="submit">
              تسجيل الدخول
              <ArrowLeft size={18} />
            </Button>
          </form>
          <div className="login-note">
            <LockKeyhole size={15} />
            دخول مخصص لفريق المتجر فقط
          </div>
        </div>
        <small className="login-footer">نقطة البيع · جميلة كلوزت</small>
      </section>
    </main>
  )
}
