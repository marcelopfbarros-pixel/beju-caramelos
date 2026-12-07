import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlarmClock,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Filter,
  Search,
  X,
} from 'lucide-react';

export interface ColumnSortOption {
  value: string;
  label: string;
  direction?: 'asc' | 'desc' | 'custom';
}

export interface ColumnFilterOption {
  value: string;
  label: string;
}

interface ColumnFilterSortHeaderProps {
  label: string;
  align?: 'left' | 'right' | 'center';
  sortValue: string;
  sortOptions?: ColumnSortOption[];
  onSortChange?: (value: string) => void;
  filterTitle?: string;
  filterValue?: string;
  filterDefaultValue?: string;
  filterOptions?: ColumnFilterOption[];
  onFilterChange?: (value: string) => void;
  secondFilterTitle?: string;
  secondFilterValue?: string;
  secondFilterDefaultValue?: string;
  secondFilterOptions?: ColumnFilterOption[];
  onSecondFilterChange?: (value: string) => void;
  customFilterContent?: React.ReactNode;
  isCustomFilterActive?: boolean;
  searchValue?: string;
  searchPlaceholder?: string;
  onSearchChange?: (value: string) => void;
  allowWrap?: boolean;
}

export const ColumnFilterSortHeader: React.FC<ColumnFilterSortHeaderProps> = ({
  label,
  align = 'left',
  sortValue,
  sortOptions = [],
  onSortChange,
  filterTitle,
  filterValue,
  filterDefaultValue = 'TODOS',
  filterOptions,
  onFilterChange,
  secondFilterTitle,
  secondFilterValue,
  secondFilterDefaultValue = 'TODOS',
  secondFilterOptions,
  onSecondFilterChange,
  customFilterContent,
  isCustomFilterActive = false,
  searchValue,
  searchPlaceholder = 'Buscar...',
  onSearchChange,
  allowWrap = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const activeSortIdx = sortOptions.findIndex(opt => opt.value === sortValue);
  const activeSortOption = activeSortIdx >= 0 ? sortOptions[activeSortIdx] : undefined;
  const hasSort = Boolean(onSortChange && sortOptions.length > 0);
  const hasFilterList = Boolean(onFilterChange && filterOptions && filterOptions.length > 0);
  const hasSecondFilterList = Boolean(
    onSecondFilterChange && secondFilterOptions && secondFilterOptions.length > 0
  );
  const hasCustomFilter = Boolean(customFilterContent);
  const hasSearch = Boolean(onSearchChange);
  const hasPopoverControls =
    hasFilterList || hasSecondFilterList || hasCustomFilter || hasSearch || sortOptions.length > 0;

  const isSelectFilterActive = Boolean(
    hasFilterList && filterValue !== undefined && filterValue !== filterDefaultValue
  );
  const isSecondSelectFilterActive = Boolean(
    hasSecondFilterList &&
      secondFilterValue !== undefined &&
      secondFilterValue !== secondFilterDefaultValue
  );
  const isSearchActive = Boolean(hasSearch && searchValue && searchValue.trim().length > 0);
  const isFilterActive =
    isSelectFilterActive || isSecondSelectFilterActive || isCustomFilterActive || isSearchActive;

  const activeFilterLabel = isSelectFilterActive
    ? filterOptions?.find(o => o.value === filterValue)?.label || filterValue
    : undefined;

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handleResize = () => {
      setIsOpen(false);
    };

    const handleScroll = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      setIsOpen(false);
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen]);

  const handleTogglePopover = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const popoverWidth = 224; // w-56 = 14rem = 224px
      const margin = 8;
      const preferRight = align === 'right' || rect.left + popoverWidth > window.innerWidth - margin;
      let left = preferRight ? rect.right - popoverWidth : rect.left;
      left = Math.max(margin, Math.min(left, window.innerWidth - popoverWidth - margin));
      const top = Math.min(rect.bottom + 6, window.innerHeight - 280);
      setPopoverPos({ top: Math.max(margin, top), left });
    }
    setIsOpen(true);
  };

  const handleCycleSort = () => {
    if (!hasSort || !onSortChange) return;
    if (activeSortIdx < 0) {
      onSortChange(sortOptions[0].value);
    } else {
      const nextIdx = (activeSortIdx + 1) % sortOptions.length;
      onSortChange(sortOptions[nextIdx].value);
    }
  };

  const justifyClass =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
      ? 'justify-center'
      : 'justify-start';

  const renderSortIcon = () => {
    if (!hasSort) return null;
    if (!activeSortOption) {
      return (
        <ArrowUpDown
          className="w-3 h-3 text-slate-300 group-hover:text-slate-500 transition-colors shrink-0 print:hidden"
          aria-hidden="true"
        />
      );
    }
    if (activeSortOption.direction === 'custom') {
      return (
        <AlarmClock
          className="w-3 h-3 text-amber-600 shrink-0 print:hidden"
          aria-hidden="true"
        />
      );
    }
    if (activeSortOption.direction === 'desc') {
      return (
        <ArrowDown
          className="w-3 h-3 text-brand-600 shrink-0 print:hidden"
          aria-hidden="true"
        />
      );
    }
    return (
      <ArrowUp
        className="w-3 h-3 text-brand-600 shrink-0 print:hidden"
        aria-hidden="true"
      />
    );
  };

  const renderOptionIcon = (direction?: 'asc' | 'desc' | 'custom') => {
    if (direction === 'custom') return <AlarmClock className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
    if (direction === 'desc') return <ArrowDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
    if (direction === 'asc') return <ArrowUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
    return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
  };

  return (
    <div className={`inline-flex items-center gap-1 min-w-0 max-w-full ${justifyClass}`}>
      {hasSort ? (
        <button
          type="button"
          onClick={handleCycleSort}
          title={
            activeSortOption
              ? `Ordenado por: ${activeSortOption.label} (clique para alternar)`
              : `Classificar por ${label}`
          }
          className={`group inline-flex items-center gap-1 text-left font-mono font-semibold uppercase tracking-tight cursor-pointer transition-colors ${
            allowWrap ? 'leading-tight' : 'whitespace-nowrap'
          } ${
            activeSortOption ? 'text-brand-700' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>{label}</span>
          {renderSortIcon()}
        </button>
      ) : (
        <span
          className={`font-mono font-semibold uppercase tracking-tight text-slate-500 ${
            allowWrap ? 'leading-tight' : 'whitespace-nowrap'
          }`}
        >
          {label}
        </span>
      )}

      {(hasFilterList || hasSecondFilterList || hasCustomFilter || hasSearch) && hasPopoverControls && (
        <button
          ref={triggerRef}
          type="button"
          onClick={handleTogglePopover}
          aria-expanded={isOpen}
          aria-label={`Filtrar e classificar ${label}`}
          title={
            isFilterActive
              ? `Filtro ativo: ${activeFilterLabel || searchValue}`
              : `Filtrar e classificar ${label}`
          }
          className={`p-1 rounded border transition-colors cursor-pointer shrink-0 print:hidden ${
            isFilterActive
              ? 'bg-blue-100 text-blue-700 border-blue-300 hover:bg-blue-200/80'
              : 'text-slate-400 border-transparent hover:text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          <Filter className="w-3 h-3" />
        </button>
      )}

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: popoverPos.top, left: popoverPos.left }}
            className="fixed z-[80] w-56 bg-white border border-slate-200 rounded-xl shadow-xl text-xs text-slate-800 normal-case font-sans tracking-normal overflow-hidden"
          >
            {/* Header */}
            <div className="px-3 py-2 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-800 text-[11px] truncate">{label}</span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Fechar"
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Sort section */}
            {hasSort && onSortChange && (
              <div className="p-2 border-b border-slate-100 space-y-1">
                <div className="px-1.5 text-[10px] font-mono font-bold uppercase text-slate-400">
                  Classificar
                </div>
                {sortOptions.map(opt => {
                  const isSelected = opt.value === sortValue;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onSortChange(opt.value);
                        setIsOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-brand-50 text-brand-700'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        {renderOptionIcon(opt.direction)}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Filter options section */}
            {hasFilterList && filterOptions && onFilterChange && (
              <div className="p-2 border-b border-slate-100 last:border-b-0 space-y-1">
                <div className="px-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase text-slate-400">
                    {filterTitle || 'Filtrar'}
                  </span>
                  {isSelectFilterActive && (
                    <button
                      type="button"
                      onClick={() => {
                        onFilterChange(filterDefaultValue);
                        setIsOpen(false);
                      }}
                      className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>
                <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
                  {filterOptions.map(opt => {
                    const isSelected = opt.value === filterValue;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          onFilterChange(opt.value);
                          setIsOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[11px] font-medium transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50 text-blue-800 font-bold'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Secondary filter options section */}
            {hasSecondFilterList && secondFilterOptions && onSecondFilterChange && (
              <div className="p-2 border-b border-slate-100 last:border-b-0 space-y-1">
                <div className="px-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase text-slate-400">
                    {secondFilterTitle || 'Filtro 2'}
                  </span>
                  {isSecondSelectFilterActive && (
                    <button
                      type="button"
                      onClick={() => {
                        onSecondFilterChange(secondFilterDefaultValue);
                        setIsOpen(false);
                      }}
                      className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5 pr-0.5">
                  {secondFilterOptions.map(opt => {
                    const isSelected = opt.value === secondFilterValue;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          onSecondFilterChange(opt.value);
                          setIsOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[11px] font-medium transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50 text-blue-800 font-bold'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Custom filter content */}
            {hasCustomFilter && (
              <div className="p-2.5 border-b border-slate-100 last:border-b-0 space-y-1.5">
                {customFilterContent}
              </div>
            )}

            {/* Search section */}
            {hasSearch && onSearchChange && (
              <div className="p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase text-slate-400">
                    Buscar
                  </span>
                  {isSearchActive && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={searchValue || ''}
                    onChange={(e) => onSearchChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setIsOpen(false);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full h-8 pl-7 pr-6 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500 focus:bg-white"
                  />
                  {isSearchActive && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      aria-label="Limpar busca"
                      className="absolute right-1.5 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
