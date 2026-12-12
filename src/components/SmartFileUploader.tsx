import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileText,
  ImagePlus,
  RefreshCw,
  RotateCw,
  Trash2,
  X,
  ZoomIn
} from 'lucide-react';
import { SafeImage } from './SafeImage';
import { getStoredAuthToken } from '../lib/authFetch';

interface SmartFileUploaderProps {
  label: string;
  hint?: string;
  accept?: 'image' | 'image_or_pdf';
  value?: string;
  uploadUrl?: string;
  enableCrop?: boolean;
  cameraFacing?: 'user' | 'environment';
  useAuth?: boolean;
  required?: boolean;
  compact?: boolean;
  onUploaded: (url: string, payload?: Record<string, any>) => void;
  onRemove?: () => void;
}

function readJpegExifOrientation(buf: ArrayBuffer): number {
  const view = new DataView(buf);
  if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) return 1;
  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xffe1) {
      if (offset + 8 > view.byteLength) return 1;
      if (view.getUint32(offset + 2, false) !== 0x45786966) return 1;
      const little = view.getUint16(offset + 8, false) === 0x4949;
      const tiffStart = offset + 8;
      const ifdOffset = view.getUint32(tiffStart + 4, little);
      if (tiffStart + ifdOffset + 2 > view.byteLength) return 1;
      const tags = view.getUint16(tiffStart + ifdOffset, little);
      for (let i = 0; i < tags; i++) {
        const entry = tiffStart + ifdOffset + 2 + i * 12;
        if (entry + 12 > view.byteLength) break;
        if (view.getUint16(entry, little) === 0x0112) {
          return view.getUint16(entry + 8, little);
        }
      }
      return 1;
    }
    if ((marker & 0xff00) !== 0xff00) break;
    offset += view.getUint16(offset, false);
  }
  return 1;
}

async function normalizeAndCompressImageFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    return file;
  }
  try {
    const arrayBuf = await file.arrayBuffer();
    const orientation = readJpegExifOrientation(arrayBuf);
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('image_load_error'));
        image.src = objectUrl;
      });

      const maxDim = 1600;
      let targetW = img.naturalWidth;
      let targetH = img.naturalHeight;
      if (targetW > maxDim || targetH > maxDim) {
        const ratio = Math.min(maxDim / targetW, maxDim / targetH);
        targetW = Math.round(targetW * ratio);
        targetH = Math.round(targetH * ratio);
      }

      const rotated90 = orientation >= 5 && orientation <= 8;
      const canvas = document.createElement('canvas');
      canvas.width = rotated90 ? targetH : targetW;
      canvas.height = rotated90 ? targetW : targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      switch (orientation) {
        case 2: ctx.transform(-1, 0, 0, 1, canvas.width, 0); break;
        case 3: ctx.transform(-1, 0, 0, -1, canvas.width, canvas.height); break;
        case 4: ctx.transform(1, 0, 0, -1, 0, canvas.height); break;
        case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
        case 6: ctx.transform(0, 1, -1, 0, canvas.width, 0); break;
        case 7: ctx.transform(0, -1, -1, 0, canvas.width, canvas.height); break;
        case 8: ctx.transform(0, -1, 1, 0, 0, canvas.height); break;
        default: break;
      }

      ctx.drawImage(img, 0, 0, targetW, targetH);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88));
      if (!blob) return file;
      const cleanName = (file.name.replace(/\.[^.]+$/, '') || 'photo') + '.jpg';
      return new File([blob], cleanName, { type: 'image/jpeg' });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

export const SmartFileUploader: React.FC<SmartFileUploaderProps> = ({
  label,
  hint,
  accept = 'image_or_pdf',
  value = '',
  uploadUrl = '/api/public/upload-application-file',
  enableCrop = false,
  cameraFacing = 'environment',
  useAuth = false,
  required = false,
  compact = false,
  onUploaded,
  onRemove
}) => {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastPendingFile, setLastPendingFile] = useState<File | null>(null);
  const [uploadedFilename, setUploadedFilename] = useState('');

  // Cropper state
  const [cropSource, setCropSource] = useState<{ url: string; file: File; natW: number; natH: number } | null>(null);
  const [cropZoom, setCropZoom] = useState(1.1);
  const [cropRotate, setCropRotate] = useState(0);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0
  });

  const performXhrUpload = async (fileToUpload: File) => {
    setLastPendingFile(fileToUpload);
    setUploading(true);
    setProgress(5);
    setErrorMsg('');

    const formData = new FormData();
    formData.append('file', fileToUpload);

    try {
      const payload = await new Promise<Record<string, any>>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', uploadUrl, true);
        xhr.withCredentials = true;
        if (useAuth) {
          const token = getStoredAuthToken();
          if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        }
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            setProgress(Math.min(95, Math.max(10, Math.round((ev.loaded / ev.total) * 100))));
          }
        };
        xhr.onload = () => {
          let parsed: Record<string, any> = {};
          try {
            parsed = JSON.parse(xhr.responseText || '{}');
          } catch {
            parsed = {};
          }
          if (xhr.status >= 200 && xhr.status < 300 && (parsed.url || parsed.pending_avatar_url)) {
            resolve(parsed);
          } else {
            reject(new Error(parsed.error || 'فشل رفع الملف؛ يرجى التحقق من الاتصال والمحاولة مجددًا'));
          }
        };
        xhr.onerror = () => reject(new Error('تعذر الاتصال بالخادم أثناء الرفع؛ يمكنك الضغط على إعادة المحاولة'));
        xhr.ontimeout = () => reject(new Error('انتهت مهلة الرفع؛ يرجى المحاولة مرة أخرى'));
        xhr.timeout = 45000;
        xhr.send(formData);
      });

      setProgress(100);
      setUploadedFilename(fileToUpload.name);
      setLastPendingFile(null);
      const resolvedUrl = String(payload.url || payload.pending_avatar_url || '');
      onUploaded(resolvedUrl, payload);
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء رفع الملف');
    } finally {
      setUploading(false);
    }
  };

  const handleSelectedFile = async (file: File | undefined | null) => {
    if (!file) return;
    setErrorMsg('');

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (accept === 'image' && isPdf) {
      setErrorMsg('هذا الحقل مخصص للصور فقط (JPG / PNG / WEBP)');
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      setErrorMsg('حجم الملف كبير جدًا (الحد الأقصى 16 ميجابايت قبل الضغط و8 ميجابايت بعد المعالجة)');
      return;
    }

    if (isPdf) {
      if (file.size > 8 * 1024 * 1024) {
        setErrorMsg('حجم ملف PDF يتجاوز الحد الأقصى المسموح به (8 ميجابايت)');
        return;
      }
      await performXhrUpload(file);
      return;
    }

    const prepared = await normalizeAndCompressImageFile(file);
    if (enableCrop) {
      const previewUrl = URL.createObjectURL(prepared);
      try {
        const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve({ w: im.naturalWidth, h: im.naturalHeight });
          im.onerror = () => reject(new Error('invalid_image'));
          im.src = previewUrl;
        });
        setCropZoom(1.1);
        setCropRotate(0);
        setCropOffset({ x: 0, y: 0 });
        setCropSource({ url: previewUrl, file: prepared, natW: dims.w, natH: dims.h });
      } catch {
        URL.revokeObjectURL(previewUrl);
        await performXhrUpload(prepared);
      }
      return;
    }

    await performXhrUpload(prepared);
  };

  const confirmCropAndUpload = async () => {
    if (!cropSource) return;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('load_error'));
        im.src = cropSource.url;
      });
      const size = 640;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const fallback = cropSource.file;
        URL.revokeObjectURL(cropSource.url);
        setCropSource(null);
        await performXhrUpload(fallback);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);

      const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight) * cropZoom;
      const factor = size / 240;
      ctx.save();
      ctx.translate(size / 2 + cropOffset.x * factor, size / 2 + cropOffset.y * factor);
      ctx.rotate((cropRotate * Math.PI) / 180);
      ctx.scale(baseScale, baseScale);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9));
      URL.revokeObjectURL(cropSource.url);
      const origName = cropSource.file.name;
      setCropSource(null);
      if (blob) {
        const croppedFile = new File([blob], origName.replace(/\.[^.]+$/, '') + '_cropped.jpg', { type: 'image/jpeg' });
        await performXhrUpload(croppedFile);
      }
    } catch {
      const fallback = cropSource.file;
      URL.revokeObjectURL(cropSource.url);
      setCropSource(null);
      await performXhrUpload(fallback);
    }
  };

  const isProtected = Boolean(value && value.startsWith('/api/admin/'));
  const isPdfUrl = Boolean(value && (/\.pdf($|\?)/i.test(value) || value.includes('/documents/')));
  const galleryAccept = accept === 'image' ? 'image/jpeg,image/png,image/webp,image/*' : 'image/jpeg,image/png,image/webp,application/pdf';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">
          {label} {required && <span className="text-red-600">*</span>}
        </span>
        {value && !uploading && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> مرفق بنجاح
          </span>
        )}
      </div>
      {hint && <p className="text-[11px] text-slate-500 leading-relaxed">{hint}</p>}

      <input
        ref={galleryRef}
        type="file"
        accept={galleryAccept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          void handleSelectedFile(f);
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture={cameraFacing}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          void handleSelectedFile(f);
        }}
      />

      <div className={`flex flex-wrap items-center gap-2 ${compact ? '' : 'pt-0.5'}`}>
        <button
          type="button"
          disabled={uploading}
          onClick={() => galleryRef.current?.click()}
          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <ImagePlus className="w-4 h-4 text-blue-700" />
          <span>{value ? 'تغيير الملف' : 'اختيار من الجهاز'}</span>
        </button>

        <button
          type="button"
          disabled={uploading}
          onClick={() => cameraRef.current?.click()}
          className="px-3.5 py-2 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Camera className="w-4 h-4 text-blue-700" />
          <span>التقاط بالكاميرا</span>
        </button>

        {value && onRemove && !uploading && (
          <button
            type="button"
            onClick={onRemove}
            className="px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-600 hover:text-red-700 text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            title="إزالة المرفق"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>إزالة</span>
          </button>
        )}
      </div>

      {uploading && (
        <div className="space-y-1 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
            <span>جارٍ معالجة ورفع الملف بأمان...</span>
            <span className="font-mono-num tabular-nums">{progress}%</span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div className="h-full bg-blue-700 transition-all duration-150" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{errorMsg}</span>
          {lastPendingFile && !uploading && (
            <button
              type="button"
              onClick={() => void performXhrUpload(lastPendingFile)}
              className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" /> إعادة المحاولة
            </button>
          )}
        </div>
      )}

      {value && !uploading && (
        <div className="flex items-center gap-3 p-2 bg-slate-50 border border-slate-200 rounded-lg">
          {isProtected || isPdfUrl ? (
            <div className="w-10 h-10 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
          ) : (
            <SafeImage
              src={value}
              alt={label}
              className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
            />
          )}
          <div className="min-w-0 flex-1 text-[11px]">
            <p className="font-semibold text-slate-800 truncate">
              {isProtected
                ? 'تم الرفع والحفظ في المخزن المشفر المحمي ✓'
                : uploadedFilename || 'تم حفظ المرفق بنجاح'}
            </p>
            <p className="text-slate-500 font-mono-num truncate" dir="ltr">
              {isProtected ? 'Protected Vault Media' : value}
            </p>
          </div>
        </div>
      )}

      {/* Interactive Square Crop & Rotate Modal */}
      {cropSource && (
        <div className="fixed inset-0 z-[70] bg-slate-950/75 flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-950 font-display">ضبط وقص الصورة الشخصية</h4>
                <p className="text-[11px] text-slate-500">اسحب الصورة لضبط الوجه داخل الإطار قبل الاعتماد</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(cropSource.url);
                  setCropSource(null);
                }}
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div
              className="relative w-60 h-60 mx-auto rounded-2xl border-2 border-blue-600 bg-slate-100 overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  baseX: cropOffset.x,
                  baseY: cropOffset.y
                };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                setCropOffset({
                  x: dragRef.current.baseX + (e.clientX - dragRef.current.startX),
                  y: dragRef.current.baseY + (e.clientY - dragRef.current.startY)
                });
              }}
              onPointerUp={() => {
                dragRef.current.active = false;
              }}
            >
              <img
                src={cropSource.url}
                alt="معاينة القص"
                draggable={false}
                className="w-full h-full object-cover pointer-events-none select-none"
                style={{
                  transform: `translate(${cropOffset.x}px, ${cropOffset.y}px) rotate(${cropRotate}deg) scale(${cropZoom})`,
                  transformOrigin: 'center center'
                }}
              />
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2">
                <ZoomIn className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type="range"
                  min={1}
                  max={2.6}
                  step={0.05}
                  value={cropZoom}
                  onChange={(e) => setCropZoom(Number(e.target.value))}
                  className="flex-1 accent-blue-700"
                />
                <span className="font-mono-num tabular-nums text-slate-600 w-10 text-end">{cropZoom.toFixed(1)}x</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setCropRotate((r) => (r + 90) % 360)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1.5"
                >
                  <RotateCw className="w-3.5 h-3.5" /> تدوير 90°
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const f = cropSource.file;
                    URL.revokeObjectURL(cropSource.url);
                    setCropSource(null);
                    void performXhrUpload(f);
                  }}
                  className="text-[11px] font-semibold text-blue-700 hover:underline"
                >
                  رفع الصورة الأصلية كما هي
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(cropSource.url);
                  setCropSource(null);
                }}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void confirmCropAndUpload()}
                className="flex-1 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
              >
                اعتماد ورفع الصورة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
