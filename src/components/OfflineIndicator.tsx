import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="bg-amber-500 text-white px-4 py-1.5 text-xs font-bold flex items-center justify-center gap-2 border-b border-amber-600">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        أنت تعمل الآن في وضع عدم الاتصال — يتم استخدام البيانات المحفوظة محلياً وستُزامَن تلقائياً فور عودة الإنترنت.
      </span>
    </div>
  );
};
