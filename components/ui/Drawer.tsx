import type React from 'react';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { Icon } from './Icon';

type DrawerPosition = 'left' | 'right' | 'bottom';

const SIDE = 'top-0 h-full w-4/5 max-w-sm';
// QNBS-v3: logical properties (start-0/end-0) instead of left-0/right-0 for RTL readiness.
const PLACE: Record<DrawerPosition, string> = {
  left: `${SIDE} start-0 border-e`,
  right: `${SIDE} end-0 border-s`,
  bottom: 'inset-x-0 bottom-0 h-[75dvh] overflow-hidden rounded-t-2xl border-t',
};

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  position?: DrawerPosition;
}

export const Drawer: React.FC<DrawerProps> = ({
  isOpen,
  onClose,
  title,
  children,
  position = 'left',
}) => {
  const { t } = useTranslation();
  const titleId = useId();
  // QNBS-v3: callers pass a new function on every render; restarting the effect for it would pull the cursor out of a field in the drawer.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const drawerRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedElement = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current();
      }
    };

    if (isOpen) {
      previouslyFocusedElement.current = document.activeElement as HTMLElement;
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleEsc);

      const drawerElement = drawerRef.current;
      if (drawerElement) {
        drawerElement.focus();

        const getFocusable = () =>
          drawerElement.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          );

        const handleTabKey = (e: KeyboardEvent) => {
          if (e.key !== 'Tab') return;
          const focusableElements = Array.from(getFocusable()).filter(
            (element) => !element.hasAttribute('disabled'),
          );
          if (focusableElements.length === 0) {
            e.preventDefault();
            return;
          }
          const firstElement = focusableElements[0];
          const lastElement = focusableElements[focusableElements.length - 1];

          if (e.shiftKey) {
            if (
              document.activeElement === firstElement ||
              document.activeElement === drawerElement
            ) {
              lastElement?.focus();
              e.preventDefault();
            }
          } else {
            if (document.activeElement === lastElement) {
              firstElement?.focus();
              e.preventDefault();
            }
          }
        };

        // Focus first focusable or the container itself
        const focusableElements = getFocusable();
        const firstElement = focusableElements[0];
        if (firstElement) {
          firstElement.focus();
        }

        drawerElement.addEventListener('keydown', handleTabKey);

        return () => {
          document.body.style.overflow = '';
          window.removeEventListener('keydown', handleEsc);
          drawerElement.removeEventListener('keydown', handleTabKey);
          previouslyFocusedElement.current?.focus();
        };
      }

      return () => {
        document.body.style.overflow = '';
        window.removeEventListener('keydown', handleEsc);
        previouslyFocusedElement.current?.focus();
      };
    }

    return undefined;
  }, [isOpen]);

  const backdropClasses = `fixed inset-0 bg-[var(--sc-backdrop-strong)] z-40 transition-opacity duration-sc-normal ${isOpen ? 'backdrop-blur-sm' : 'opacity-0 pointer-events-none'}`;

  const drawerContainerClasses = `fixed bg-[var(--sc-surface-base)] z-50 ${isOpen ? 'shadow-2xl' : ''} flex flex-col transition-transform duration-sc-normal ease-sc-standard border-[var(--sc-border-subtle)] ${PLACE[position]}`;

  // QNBS-v3: a shift does not turn around by itself in Arabic, Hebrew and Persian; without rtl: a closed drawer would lie over the text.
  const transformClass = {
    left: isOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full',
    right: isOpen ? 'translate-x-0' : 'translate-x-full rtl:-translate-x-full',
    bottom: isOpen ? 'translate-y-0' : 'translate-y-full',
  };

  return (
    <>
      <div className={backdropClasses} onClick={onClose} aria-hidden="true"></div>
      <div
        ref={drawerRef}
        tabIndex={-1}
        className={`${drawerContainerClasses} ${transformClass[position]}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        inert={!isOpen}
      >
        <div className="flex items-center justify-between p-4 border-b border-[var(--sc-border-subtle)] flex-shrink-0">
          <h2 id={titleId} className="text-xl font-semibold text-[var(--sc-text-primary)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] transition-colors"
            aria-label={t('common.close')}
          >
            <Icon name="close" size="md" aria-hidden />
          </button>
        </div>
        <div className="flex-grow overflow-y-auto">{children}</div>
      </div>
    </>
  );
};
Drawer.displayName = 'Drawer';
