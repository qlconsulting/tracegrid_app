import { createPortal } from 'react-dom';
import { useEffect, useRef } from 'react';
import { dashboardStyles } from '../styles';

export default function GlobeViewport({ expanded, onClose, children }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.activeElement;
    dialogRef.current?.querySelector('button')?.focus();
    const close = event => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab') return;
      const buttons = [...(dialogRef.current?.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]') || [])]
        .filter(button => button.getClientRects().length);
      const first = buttons[0], last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    };
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('keydown', close);
      previous?.focus({ preventScroll: true });
    };
  }, [expanded, onClose]);

  if (!expanded) return children;
  return createPortal(
    <div ref={dialogRef} className={`app-shell @container fixed inset-0 z-[100] ${dashboardStyles}`} role="dialog" aria-modal="true" aria-label="Expanded intelligence globe">
      <div className="map-panel map-panel-expanded">{children}</div>
    </div>,
    document.body,
  );
}
