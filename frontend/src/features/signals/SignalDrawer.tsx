import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import styles from './SignalDrawer.module.css';

interface Props { title: string; eyebrow?: string; onClose: () => void; children: ReactNode }

/** Right-hand dialog. Esc, the backdrop and the close button all close it. Focus returns to the opener. */
export function SignalDrawer({ title, eyebrow, onClose, children }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, [onClose]);
  return (
    <div className={styles.root}>
      <div className={styles.backdrop} onClick={onClose} aria-hidden />
      <aside className={styles.panel} role="dialog" aria-modal="true" aria-label={title}>
        <header className={styles.head}>
          <div>{eyebrow && <div className={styles.eyebrow}>{eyebrow}</div>}<h2 className={styles.title}>{title}</h2></div>
          <button ref={closeRef} type="button" className={styles.close} onClick={onClose} aria-label="Close detail"><X size={18} /></button>
        </header>
        <div className={styles.body}>{children}</div>
      </aside>
    </div>
  );
}
