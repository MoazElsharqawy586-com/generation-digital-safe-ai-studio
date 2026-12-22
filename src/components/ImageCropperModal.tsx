import { useEffect, useRef, useState } from 'react';
import { Check, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface ImageCropperModalProps {
  file: File;
  lang?: 'ar' | 'en';
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

const CROP_VIEW_SIZE = 280;
const OUTPUT_SIZE = 600;

export function ImageCropperModal({ file, lang = 'ar', onCancel, onConfirm }: ImageCropperModalProps) {
  const isAr = lang === 'ar';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.src = objectUrl;
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const drawCanvas = (canvas: HTMLCanvasElement, size: number, includeGuide: boolean) => {
    const ctx = canvas.getContext('2d');
    const img = imgRef.current;
    if (!ctx || !img) return;

    canvas.width = size;
    canvas.height = size;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);

    const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const drawScale = baseScale * zoom;
    const drawW = img.naturalWidth * drawScale;
    const drawH = img.naturalHeight * drawScale;
    const ratio = size / CROP_VIEW_SIZE;
    const x = (size - drawW) / 2 + offset.x * ratio;
    const y = (size - drawH) / 2 + offset.y * ratio;

    ctx.drawImage(img, x, y, drawW, drawH);

    if (includeGuide) {
      ctx.save();
      ctx.strokeStyle = 'rgba(19, 168, 158, 0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };

  useEffect(() => {
    if (!imgLoaded || !canvasRef.current) return;
    drawCanvas(canvasRef.current, CROP_VIEW_SIZE, true);
  }, [imgLoaded, zoom, offset]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset({
      x: Math.max(-180, Math.min(180, dragStartRef.current.ox + dx)),
      y: Math.max(-180, Math.min(180, dragStartRef.current.oy + dy))
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleConfirm = () => {
    if (!imgRef.current) return;
    setExporting(true);
    const outCanvas = document.createElement('canvas');
    drawCanvas(outCanvas, OUTPUT_SIZE, false);
    outCanvas.toBlob(
      (blob) => {
        setExporting(false);
        if (!blob) return;
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'personal_photo';
        const cropped = new File([blob], `${baseName}_cropped.jpg`, { type: 'image/jpeg' });
        onConfirm(cropped);
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0B2545]/75 backdrop-blur-sm flex items-center justify-center p-4" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div>
            <h3 className="font-extrabold text-base">{isAr ? 'قص وضبط الصورة الشخصية' : 'Crop & Adjust Personal Photo'}</h3>
            <p className="text-xs text-slate-200 mt-0.5">
              {isAr ? 'اسحب الصورة لضبط موضع الوجه واستخدم التكبير' : 'Drag to center your face and adjust zoom'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4">
          <div className="relative rounded-2xl overflow-hidden border-2 border-[#13A89E] shadow-inner bg-slate-100 select-none touch-none">
            <canvas
              ref={canvasRef}
              width={CROP_VIEW_SIZE}
              height={CROP_VIEW_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-[280px] h-[280px] cursor-grab active:cursor-grabbing block"
            />
            {!imgLoaded && (
              <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-slate-500">
                {isAr ? 'جاري تحميل الصورة...' : 'Loading image...'}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <Move className="w-3.5 h-3.5 text-[#13A89E]" />
            <span>{isAr ? 'اسحب داخل الإطار لتعديل الموضع' : 'Drag inside frame to reposition'}</span>
          </div>

          <div className="w-full flex items-center gap-3">
            <ZoomOut className="w-4 h-4 text-slate-500 shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-[#13A89E]"
            />
            <ZoomIn className="w-4 h-4 text-slate-500 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
              title={isAr ? 'إعادة الضبط' : 'Reset'}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-bold hover:bg-slate-100 transition"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!imgLoaded || exporting}
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#13A89E] hover:bg-[#0E877F] disabled:opacity-60 text-white text-sm font-extrabold transition"
          >
            <Check className="w-4 h-4" />
            <span>{exporting ? (isAr ? 'جاري القص...' : 'Cropping...') : isAr ? 'اعتماد وحفظ الصورة' : 'Apply & Save Photo'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
