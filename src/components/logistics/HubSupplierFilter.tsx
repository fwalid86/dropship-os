import { useMemo } from 'react';
import { Warehouse, X } from 'lucide-react';
import { Order, Supplier } from '../../types/domain';
import { ALL_HUBS_VALUE, buildHubFilterOptions, isAllHubsFilter } from '../../utils/hubFilter';
import { formatSupplierStatusLabel } from '../../utils/processFlow';

interface HubSupplierFilterProps {
  suppliers: Supplier[];
  orders?: Order[];
  value: string;
  onChange: (supplierId: string) => void;
  compact?: boolean;
  className?: string;
}

export function HubSupplierFilter({
  suppliers,
  orders,
  value,
  onChange,
  compact = false,
  className = '',
}: HubSupplierFilterProps) {
  const options = useMemo(
    () => buildHubFilterOptions(suppliers, orders || []),
    [suppliers, orders]
  );

  const isFiltered = !isAllHubsFilter(value);

  return (
    <div className={`inline-flex max-w-full min-w-0 items-center gap-1.5 ${className}`}>
      <div className="relative flex items-center min-w-0 max-w-full flex-1 sm:flex-initial">
        <Warehouse
          className={`w-3.5 h-3.5 absolute left-2.5 pointer-events-none ${
            isFiltered ? 'text-blue-500' : 'text-slate-400'
          }`}
          aria-hidden="true"
        />
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Filter hub gudang atau supplier"
          className={`w-full sm:w-auto max-w-full min-w-0 truncate pl-8 pr-7 rounded-lg border transition-colors cursor-pointer ${
            compact ? 'py-1.5 text-xs' : 'py-2 text-sm'
          } ${
            isFiltered
              ? 'bg-blue-600/10 border-blue-500/50 text-blue-700 dark:text-blue-300 font-medium'
              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
          }`}
        >
          <option value={ALL_HUBS_VALUE}>Semua Hub Gudang / Supplier</option>
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name} · {opt.city}
              {orders ? ` (${opt.activeOrderCount} order)` : ''}
              {opt.status !== 'ACTIVE' ? ` [${formatSupplierStatusLabel(opt.status)}]` : ''}
            </option>
          ))}
        </select>
      </div>

      {isFiltered && (
        <button
          type="button"
          onClick={() => onChange(ALL_HUBS_VALUE)}
          aria-label="Reset filter hub gudang"
          title="Tampilkan semua hub gudang"
          className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 transition-colors cursor-pointer ${
            compact ? 'px-2 py-1.5 text-xs' : 'px-2.5 py-2 text-xs'
          }`}
        >
          <X className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reset Hub</span>
        </button>
      )}
    </div>
  );
}
