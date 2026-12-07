import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import { usePWAUpdate } from '../hooks/usePWAUpdate';

export const PWAControls: React.FC = () => {
  const { hasUpdate, isUpdating, hasCustomPresenter, applyUpdate, dismissUpdate } =
    usePWAUpdate();

  if (!hasUpdate || hasCustomPresenter) {
    return null;
  }

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] w-[calc(100%-24px)] max-w-2xl select-none"
    >
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/98 dark:bg-[#131C31]/98 backdrop-blur-md border border-[#9B84D6] dark:border-[#9B84D6]/60 shadow-[0_12px_32px_rgba(45,1,132,0.16)] text-[13px]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#1E9E63]/12 text-[#1E9E63] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <RefreshCw className={`w-4 h-4 ${isUpdating ? 'animate-spin' : ''}`} />
          </span>
          <span className="font-bold text-[#1F1840] dark:text-slate-100 leading-snug">
            تم تحديث التطبيق، يرجى إعادة التحميل لضمان أحدث البيانات
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0 mr-auto sm:mr-0">
          <button
            type="button"
            disabled={isUpdating}
            onClick={applyUpdate}
            className="px-4 py-2 rounded-xl bg-[#E85D04] hover:bg-[#D45500] disabled:opacity-65 text-white text-[17px] font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            {isUpdating ? 'جارٍ التحديث...' : 'إعادة تحميل'}
          </button>
          <button
            type="button"
            onClick={dismissUpdate}
            aria-label="إغلاق إشعار التحديث"
            className="p-1.5 rounded-lg text-slate-400 hover:text-[#2D0184] dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
