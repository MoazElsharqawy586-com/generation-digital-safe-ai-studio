import { useRef, useState } from 'react';
import { Camera, CheckCircle2, Image as ImageIcon, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { ImageCropperModal } from './ImageCropperModal';

export interface UploadedPrivateDoc {
  docId: string;
  uploadToken: string;
  previewUrl: string;
  mimeType: string;
  sizeBytes: number;
}

interface IdentityUploadFieldProps {
  docType: 'personal_photo' | 'id_front' | 'id_back';
  labelAr: string;
  labelEn: string;
  hintAr: string;
  hintEn: string;
  lang?: 'ar' | 'en';
  required?: boolean;
  cameraFacing?: 'user' | 'environment';
  enableCropper?: boolean;
  value: UploadedPrivateDoc | null;
  onChange: (doc: UploadedPrivateDoc | null) => void;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXTS = /\.(jpe?g|png|webp)$/i;
const MAX_BYTES = 5 * 1024 * 1024;

export function IdentityUploadField({
  docType,
  labelAr,
  labelEn,
  hintAr,
  hintEn,
  lang = 'ar',
  required = true,
  cameraFacing = 'environment',
  enableCropper = false,
  value,
  onChange
}: IdentityUploadFieldProps) {
  const isAr = lang === 'ar';
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);

  const validateFile = (file: File): string => {
    const mimeOk = ALLOWED_TYPES.has(String(file.type || '').toLowerCase());
    const extOk = ALLOWED_EXTS.test(file.name || '');
    if (!mimeOk || !extOk) {
      return isAr
        ? 'الصيغة غير مدعومة. يُسمح فقط بالصور بصيغ JPG أو JPEG أو PNG أو WebP.'
        : 'Unsupported format. Only JPG, JPEG, PNG, or WebP images are allowed.';
    }
    if (file.size > MAX_BYTES) {
      return isAr ? 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.' : 'Image size must not exceed 5 MB.';
    }
    return '';
  };

  const performUpload = async (file: File) => {
    setErrorMsg('');
    if (file.size > MAX_BYTES) {
      setErrorMsg(isAr ? 'حجم الصورة بعد المعالجة يتجاوز 5 ميجابايت.' : 'Processed image exceeds 5 MB.');
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('doc_type', docType);
      formData.append('file', file);

      const res = await fetch('/api/public/upload-identity-doc', {
        method: 'POST',
        body: formData
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || (isAr ? 'فشل رفع الصورة، يرجى المحاولة مرة أخرى.' : 'Upload failed, please try again.'));
        return;
      }

      const previewUrl = `/api/public/identity-doc-preview/${encodeURIComponent(data.docId)}?t=${encodeURIComponent(data.uploadToken)}`;
      onChange({
        docId: data.docId,
        uploadToken: data.uploadToken,
        previewUrl,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes
      });
    } catch {
      setErrorMsg(isAr ? 'حدث خطأ أثناء الاتصال بالخادم.' : 'Network error while uploading.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateFile(file);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg('');
    if (enableCropper) {
      setPendingCropFile(file);
    } else {
      void performUpload(file);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div>
          <h4 className="text-sm font-extrabold text-[#0B2545]">
            {isAr ? labelAr : labelEn}
            {required && <span className="text-rose-600 mr-1">*</span>}
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">{isAr ? hintAr : hintEn}</p>
        </div>
        {value && (
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{isAr ? 'تم الرفع' : 'Uploaded'}</span>
          </span>
        )}
      </div>

      {/* Hidden file inputs */}
      <input
        ref={galleryRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleFileSelected}
        className="hidden"
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture={cameraFacing}
        onChange={handleFileSelected}
        className="hidden"
      />

      {value ? (
        <div className="mt-3 space-y-3">
          <div
            className={`relative overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center ${
              docType === 'personal_photo' ? 'rounded-2xl h-44 w-44 mx-auto' : 'rounded-xl h-44 w-full'
            }`}
          >
            <img
              src={value.previewUrl}
              alt={isAr ? labelAr : labelEn}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-500">
            <span>{(value.sizeBytes / 1024).toFixed(0)} KB • {value.mimeType.replace('image/', '').toUpperCase()}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[#0B2545] font-bold hover:bg-slate-50 transition"
              >
                <Camera className="w-3.5 h-3.5 text-[#13A89E]" />
                <span>{isAr ? 'التقاط جديدة' : 'Retake'}</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => galleryRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#13A89E] bg-[#13A89E]/10 text-[#0E877F] font-bold hover:bg-[#13A89E]/20 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isAr ? 'استبدال' : 'Replace'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center">
          {uploading ? (
            <div className="py-5 flex flex-col items-center gap-2 text-[#0B2545]">
              <Loader2 className="w-6 h-6 animate-spin text-[#13A89E]" />
              <span className="text-xs font-bold">{isAr ? 'جاري فحص الصورة وتشفيرها وحفظها بأمان...' : 'Validating, encrypting & uploading securely...'}</span>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-slate-500">
                {isAr ? 'JPG / JPEG / PNG / WebP — الحد الأقصى 5 ميجابايت' : 'JPG / JPEG / PNG / WebP — Max 5 MB'}
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2545] hover:bg-[#13325b] text-white text-xs font-extrabold transition"
                >
                  <Camera className="w-4 h-4" />
                  <span>{isAr ? 'التقاط بالكاميرا' : 'Use Camera'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#13A89E] hover:bg-[#0E877F] text-white text-xs font-extrabold transition"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>{isAr ? 'اختيار من الجهاز' : 'Choose File'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {pendingCropFile && (
        <ImageCropperModal
          file={pendingCropFile}
          lang={lang}
          onCancel={() => setPendingCropFile(null)}
          onConfirm={(croppedFile) => {
            setPendingCropFile(null);
            void performUpload(croppedFile);
          }}
        />
      )}
    </div>
  );
}
