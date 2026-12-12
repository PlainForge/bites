import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'

export interface ToastMessage {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const show = useCallback(
    (text: string, action?: ToastMessage['action']) => setToast({ id: Date.now(), text, action }),
    [],
  )
  const hide = useCallback(() => setToast(null), [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(hide, 6000)
    return () => clearTimeout(timer)
  }, [toast, hide])
  return { toast, show, hide }
}

export function Toast({ toast, hide }: { toast: ToastMessage | null; hide: () => void }) {
  return (
    <div className="toast-area" role="status">
      <AnimatePresence mode="popLayout">
        {toast && (
          <m.div
            key={toast.id}
            className="toast"
            initial={{ y: 60, scale: 0.9, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 30, scale: 0.95, opacity: 0, transition: { duration: 0.15 } }}
          >
            <span>{toast.text}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.run()
                  hide()
                }}
              >
                {toast.action.label}
              </button>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  )
}
