import type { KeyboardEvent, ReactNode } from 'react';

interface PanelTabsProps<Id extends string> {
  id: string;
  label: string;
  tabs: readonly { id: Id; label: string }[];
  current: Id;
  onChange: (id: Id) => void;
  children: ReactNode;
}

/** Where a key leads from tab `at`; in Arabic, Hebrew and Persian the next tab is on the left. */
function targetOf(key: string, at: number, count: number, isRtl: boolean): number | null {
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null;
  const step = (key === 'ArrowRight') === isRtl ? -1 : 1;
  return (at + step + count) % count;
}

/** A side panel with tabs at the top: Tab reaches the open one, the arrow keys lead to the others. */
export function PanelTabs<Id extends string>({
  id,
  label,
  tabs,
  current,
  onChange,
  children,
}: PanelTabsProps<Id>) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const isRtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const tab = tabs[targetOf(event.key, at, tabs.length, isRtl) ?? -1];
    if (!tab) return;
    event.preventDefault();
    onChange(tab.id);
    document.getElementById(`${id}-${tab.id}`)?.focus();
  };
  return (
    <div className="flex h-full flex-col bg-[var(--sc-surface-raised)]">
      <div
        role="tablist"
        aria-label={label}
        className="flex flex-shrink-0 flex-wrap gap-x-1 border-b border-[var(--sc-border-subtle)] px-2"
      >
        {tabs.map((tab, at) => (
          <button
            key={tab.id}
            id={`${id}-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab.id === current}
            aria-controls={`${id}-panel`}
            tabIndex={tab.id === current ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, at)}
            className={`-mb-px min-h-[3.25rem] border-b-2 px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--sc-ring-focus)] ${
              tab.id === current
                ? 'border-[var(--sc-accent)] font-semibold text-[var(--sc-text-primary)]'
                : 'border-transparent text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${current}`}
        className="min-h-0 flex-grow overflow-y-auto"
      >
        {children}
      </div>
    </div>
  );
}
