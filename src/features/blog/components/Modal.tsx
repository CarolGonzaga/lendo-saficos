import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';

export function Modal({ title, children, onClose, className = '', initialFocus }: {
  title: string; children: ReactNode; onClose: () => void; className?: string; initialFocus?: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.showModal();
    initialFocus?.current?.focus();
    return () => { dialog?.close(); previous?.focus(); };
  }, [initialFocus]);
  return <dialog ref={dialogRef} className={`cms-modal ${className}`} aria-label={title} onCancel={event => { event.preventDefault(); closeRef.current(); }}>
    <header><h2>{title}</h2><button type="button" onClick={onClose} aria-label="Fechar">×</button></header>{children}
  </dialog>;
}
