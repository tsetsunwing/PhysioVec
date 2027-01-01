import { Download } from 'lucide-react';

export type ActivePage = 'workbench' | 'catalog' | 'verification' | 'sources';

interface TopBarProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  onOpenExport: () => void;
}

const NAV_ITEMS: Array<{ id: ActivePage; label: string }> = [
  { id: 'workbench', label: 'Workbench' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'verification', label: 'Verification' },
  { id: 'sources', label: 'Sources' },
];

export function TopBar({ activePage, onNavigate, onOpenExport }: TopBarProps) {
  return (
    <header className="w-full rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] px-4 md:px-6">
      <div className="flex min-h-[56px] items-center justify-between gap-3 md:gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('workbench')}
          className="shrink-0 whitespace-nowrap text-lg font-semibold tracking-tight text-[#2B2118] hover:text-[#B65E2E] transition-colors"
        >
          PhysioVec
        </button>

        {/* Zone 2 (desktop): Pill navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden sm:flex items-center gap-1.5"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#F2A679]/35 text-[#2B2118]'
                    : 'text-[#6B5B4D] hover:bg-[#F9F5F0] hover:text-[#2B2118]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary pill action */}
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#2B2118] px-4 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#433529] transition-colors"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Export</span>
        </button>
      </div>

      {/* Zone 2 (mobile): Full-width sub-row so zero nav labels clip */}
      <nav
        aria-label="Primary navigation mobile"
        className="flex items-center gap-1.5 overflow-x-auto border-t border-[#EBE3D8] py-2 sm:hidden pv-scroll"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[#F2A679]/35 text-[#2B2118]'
                  : 'text-[#6B5B4D] hover:bg-[#F9F5F0] hover:text-[#2B2118]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
