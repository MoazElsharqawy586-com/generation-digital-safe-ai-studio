import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Save } from 'lucide-react';

interface AdminSectionSaveBarProps {
  sectionName: string;
  notice?: string;
  error?: string;
  onSave?: () => Promise<boolean | void> | boolean | void;
  saving?: boolean;
  saveLabel?: string;
  extraActions?: React.ReactNode;
}

export const AdminSectionSaveBar: React.FC<AdminSectionSaveBarProps> = ({
  sectionName,
  notice,
  error,
  onSave,
  saving = false,
  saveLabel = 'حفظ',
  extraActions
}) => {
  const [localSaved, setLocalSaved] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleSave = async () => {
    setLocalError('');
    setLocalSaved(false);
    try {
      if (onSave) {
        const result = await onSave();
        if (result === false) {
          return;
        }
      }
      setLocalSaved(true);
      setTimeout(() => setLocalSaved(false), 3000);
    } catch (err: any) {
      setLocalError(err?.message || 'تعذر حفظ التعديلات. تحقق من الاتصال أو الصلاحيات.');
      setTimeout(() => setLocalError(''), 5000);
    }
  };

  const activeError = error || localError;

  return (
    <div className="space-y-3">
      {activeError && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-xl text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{activeError}</span>
        </div>
      )}

      {!activeError && (notice || localSaved) && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice || 'تم الحفظ بنجاح وتحديث بيانات الموقع ✓'}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-slate-600 font-medium">
          القسم: <strong className="text-slate-950">{sectionName}</strong> — تُحفظ التعديلات مباشرة في قاعدة البيانات وتنعكس على الموقع فورًا.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {extraActions}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'جارٍ الحفظ...' : localSaved && !activeError ? 'تم الحفظ ✓' : saveLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
