import { cloneElement, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, X, PackageOpen, LoaderCircle } from 'lucide-react'
export function Button({ children, variant = '', busy, disabled, ...props }) {
  return (
    <button className={`button ${variant}`} disabled={busy || disabled} {...props}>
      {busy && <LoaderCircle size={17} className="spin" />}
      {children}
    </button>
  )
}
export function Field({ label, children, ...props }) {
  const id = useId()
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      {children ? cloneElement(children, { id }) : <input id={id} {...props} />}
    </label>
  )
}
export function ErrorBox({ error }) {
  return error ? (
    <div className="error" role="alert">
      <AlertCircle size={19} />
      <div>
        {error.message || error}
        {error.fields && (
          <ul>
            {Object.entries(error.fields).map(([field]) => (
              <li key={field}>
                راجع الحقل <bdi>{field}</bdi>: قيمة غير صالحة أو مطلوبة
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  ) : null
}
export function Empty({ title, text, icon: Icon = PackageOpen }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={34} strokeWidth={1.3} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  )
}
export function Modal({ title, children, onClose }) {
  const ref = useRef()
  const id = useId()
  useEffect(() => {
    const focus = document.activeElement
    ref.current.showModal()
    return () => focus?.focus()
  }, [])
  return createPortal(
    <dialog ref={ref} aria-labelledby={id} onCancel={onClose}>
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <button className="icon-button" aria-label="إغلاق" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>,
    document.body
  )
}
