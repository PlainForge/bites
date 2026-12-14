import { m, useDragControls } from 'motion/react'
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef } from 'react'
import { CloseIcon } from './Icons'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
}

/** Bottom sheet on phones, centred dialog on wider screens. Render inside AnimatePresence. */
export function Sheet({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const drag = useDragControls()

  useLayoutEffect(() => {
    const dialog = ref.current!
    // showModal gives us the focus trap and makes the page behind inert.
    if (!dialog.open) dialog.showModal()
    const page = document.documentElement
    // Locking hides the scrollbar. Fill its space so the page doesn't shift sideways.
    page.style.paddingRight = `${window.innerWidth - page.clientWidth}px`
    page.classList.add('locked')
    return () => {
      page.classList.remove('locked')
      page.style.paddingRight = ''
    }
  }, [])

  // iOS slides the keyboard over the page without resizing it, so lift the sheet by hand.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const lift = () => {
      const dialog = ref.current
      if (!dialog) return
      // The search box's keyboard can still be closing when this opens. Only make room for our own.
      const typing = document.activeElement?.tagName === 'INPUT' && dialog.contains(document.activeElement)
      const covered = typing ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0
      dialog.style.setProperty('--keyboard', `${covered}px`)
    }
    lift()
    viewport.addEventListener('resize', lift)
    viewport.addEventListener('scroll', lift)
    return () => {
      viewport.removeEventListener('resize', lift)
      viewport.removeEventListener('scroll', lift)
    }
  }, [])

  return (
    <m.dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      initial="closed"
      animate="open"
      exit="closed"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClose={onClose}
    >
      <m.div
        className="sheet-backdrop"
        variants={{ closed: { opacity: 0 }, open: { opacity: 1 } }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <m.div
        className="sheet-panel"
        variants={{
          closed: { y: '100%', opacity: 0, transition: { duration: 0.22, ease: 'easeIn' } },
          open: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 360, damping: 27 } },
        }}
        drag="y"
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.05, bottom: 0.7 }}
        onDragEnd={(_, { offset, velocity }) => {
          if (offset.y > 110 || velocity.y > 600) onClose()
        }}
      >
        <div className="sheet-grip" onPointerDown={(e) => drag.start(e)} />
        <header className="sheet-header">
          <h2 id={titleId} tabIndex={-1} autoFocus>
            {title}
          </h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </header>
        {children}
      </m.div>
    </m.dialog>
  )
}
