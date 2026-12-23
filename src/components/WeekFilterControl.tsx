import React, { useRef } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatWeekLabelVN,
  formatWeekRangeVN,
  getCurrentWeekKey,
  getWeekDateRange,
  getWeekKeyFromDateISO,
  shiftWeekKey,
} from '../utils/formatters';

interface WeekFilterControlProps {
  weekKey: string;
  onChangeWeek: (nextWeekKey: string) => void;
  includeOverdueCarried: boolean;
  onToggleOverdueCarried: () => void;
}

export const WeekFilterControl: React.FC<WeekFilterControlProps> = ({
  weekKey,
  onChangeWeek,
  includeOverdueCarried,
  onToggleOverdueCarried,
}) => {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const currentWeek = getCurrentWeekKey();
  const isCurrentWeek = weekKey === currentWeek;
  const { startDate } = getWeekDateRange(weekKey);

  const openDatePicker = () => {
    const input = dateInputRef.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
        return;
      } catch {
        // Fallback to focus/click below
      }
    }
    input.focus();
    input.click();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
        <button
          type="button"
          onClick={() => onChangeWeek(shiftWeekKey(weekKey, -1))}
          className="inline-flex h-full items-center justify-center rounded-md px-2 text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
          title="Tuần trước"
          aria-label="Tuần trước"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={openDatePicker}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-slate-800 hover:bg-white transition-colors whitespace-nowrap tabular-nums"
            title="Chọn ngày bất kỳ để chuyển nhanh tới tuần tương ứng"
          >
            <Calendar className="h-3.5 w-3.5 text-blue-600 shrink-0" />
            <span>{formatWeekLabelVN(weekKey)}</span>
            <span className="text-slate-400 font-normal" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-slate-600">
              {formatWeekRangeVN(weekKey)}
            </span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            aria-label="Chọn ngày để xác định tuần kế hoạch"
            value={startDate}
            onChange={(e) => {
              if (e.target.value) {
                onChangeWeek(getWeekKeyFromDateISO(e.target.value));
              }
            }}
            className="pointer-events-none absolute inset-0 h-0 w-0 opacity-0"
            tabIndex={-1}
          />
        </div>

        <button
          type="button"
          onClick={() => onChangeWeek(shiftWeekKey(weekKey, 1))}
          className="inline-flex h-full items-center justify-center rounded-md px-2 text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
          title="Tuần sau"
          aria-label="Tuần sau"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {!isCurrentWeek && (
        <button
          type="button"
          onClick={() => onChangeWeek(currentWeek)}
          className="inline-flex h-9 items-center rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
        >
          Tuần này
        </button>
      )}

      <button
        type="button"
        onClick={onToggleOverdueCarried}
        aria-pressed={includeOverdueCarried}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          includeOverdueCarried
            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <span>
          {includeOverdueCarried
            ? 'Đang gộp việc tồn đọng quá hạn'
            : 'Chỉ việc có hạn trong tuần'}
        </span>
      </button>
    </div>
  );
};
