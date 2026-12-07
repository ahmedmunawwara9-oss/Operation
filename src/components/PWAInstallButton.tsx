import React, { useState } from 'react';
import { MonitorDown } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [isPrompting, setIsPrompting] = useState(false);

  if (isInstalled || !isInstallable) {
    return null;
  }

  const handleInstall = async () => {
    if (isPrompting) return;
    setIsPrompting(true);
    try {
      await install();
    } finally {
      setIsPrompting(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleInstall()}
      disabled={isPrompting}
      title="تثبيت لوحة العمليات كتطبيق على الحاسوب"
      className="h-10 inline-flex items-center gap-2 px-3.5 rounded-xl bg-[#2D0184] hover:bg-[#5B33B8] disabled:opacity-60 text-white text-[13px] font-bold shadow-xs transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#2E76C1] whitespace-nowrap"
    >
      <MonitorDown className="w-4 h-4 shrink-0" />
      <span>تثبيت التطبيق</span>
    </button>
  );
};
