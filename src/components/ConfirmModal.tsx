import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = true,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { t, dir } = useLanguage();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      dir={dir}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ketavli-confirm-title"
      aria-describedby="ketavli-confirm-message"
      className="fixed inset-0 z-[80] bg-black/45 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md bg-[#FAF8F3] dark:bg-[#11201B] rounded-3xl border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl overflow-hidden text-start"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E5DEC9] dark:border-[#233B32] flex items-center justify-between bg-[#F4F1EA] dark:bg-[#152721]">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                destructive
                  ? 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300'
                  : 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
              }`}
            >
              {destructive ? (
                <Trash2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
            </span>
            <h3 id="ketavli-confirm-title" className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('סגור', 'Close')}
            className="p-2 rounded-xl text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-[#F0F7F3] hover:bg-white/80 dark:hover:bg-[#1C332B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <p
            id="ketavli-confirm-message"
            className="text-sm text-[#374B42] dark:text-[#C4D6CD] leading-relaxed whitespace-pre-line"
          >
            {message}
          </p>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#172B24] hover:bg-[#F3EFE6] dark:hover:bg-[#1F382F] border border-[#DFD8CA] dark:border-[#264237] text-sm font-medium text-[#112A20] dark:text-[#EAF3EE] cursor-pointer min-h-[44px]"
            >
              {cancelLabel || t('ביטול', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer min-h-[44px] shadow-xs ${
                destructive
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626]'
              }`}
            >
              {confirmLabel || (destructive ? t('אישור מחיקה', 'Confirm Delete') : t('אישור', 'Confirm'))}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
