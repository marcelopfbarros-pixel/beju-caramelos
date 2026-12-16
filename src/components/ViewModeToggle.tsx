import React from 'react';
import { Kanban, LayoutGrid, Table } from 'lucide-react';

export type StandardViewMode = 'KANBAN' | 'CARDS' | 'TABLE';

interface ViewModeToggleProps {
  value: StandardViewMode;
  onChange: (mode: StandardViewMode) => void;
  showKanban?: boolean;
  ariaLabel?: string;
}

export const ViewModeToggle: React.FC<ViewModeToggleProps> = ({
  value,
  onChange,
  showKanban = false,
  ariaLabel = 'Modo de visualização',
}) => {
  return (
    <div
      className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs shrink-0"
      role="group"
      aria-label={ariaLabel}
    >
      {showKanban && (
        <button
          type="button"
          onClick={() => onChange('KANBAN')}
          title="Kanban"
          aria-label="Kanban"
          aria-pressed={value === 'KANBAN'}
          className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
            value === 'KANBAN'
              ? 'bg-purple-600 text-white shadow-2xs'
              : 'text-purple-600 hover:bg-purple-50'
          }`}
        >
          <Kanban className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={() => onChange('CARDS')}
        title="Cards"
        aria-label="Cards"
        aria-pressed={value === 'CARDS'}
        className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
          value === 'CARDS'
            ? 'bg-sky-600 text-white shadow-2xs'
            : 'text-sky-600 hover:bg-sky-50'
        }`}
      >
        <LayoutGrid className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChange('TABLE')}
        title="Tabela"
        aria-label="Tabela"
        aria-pressed={value === 'TABLE'}
        className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
          value === 'TABLE'
            ? 'bg-emerald-600 text-white shadow-2xs'
            : 'text-emerald-600 hover:bg-emerald-50'
        }`}
      >
        <Table className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
