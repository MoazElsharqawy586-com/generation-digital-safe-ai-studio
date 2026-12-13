import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileText,
  Printer,
  QrCode,
  RotateCw,
  User
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { CardDesign, CardLogo } from '../types';
import { SafeImage } from './SafeImage';
import { trackEvent } from '../lib/analytics';

export interface CardMemberInfo {
  full_name: string;
  full_name_en?: string;
  member_number: string;
  national_id_number?: string;
  card_number: string;
  committee_name?: string;
  position_title?: string;
  governorate?: string;
  avatar_url?: string;
  issue_date: string;
  expiry_date?: string;
  card_status?: string;
}

export interface ExtraCardField {
  label: string;
  value: string;
}

interface ElectronicCardViewProps {
  member: CardMemberInfo;
  design: CardDesign;
  logos: CardLogo[];
  qrDataUrl: string;
  allowDownload?: boolean;
}

const OFFICIAL_SDG_LOGO = '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
const OFFICIAL_HEKAYET_LOGO = '/assets/aistudio/FB_IMG_1790438684231_64912c2d.jpg';
const OFFICIAL_MOSS_LOGO = '/assets/aistudio/FB_IMG_1792797530698_77e851bd.jpg';

function formatCardDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (m) return `${m[3]} / ${m[2]} / ${m[1]}`;
  return dateStr;
}

function parseExtraRows(raw?: string): ExtraCardField[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && (String(item.label || '').trim() || String(item.value || '').trim()))
      .map((item) => ({
        label: String(item.label || '').trim(),
        value: String(item.value || '').trim()
      }));
  } catch {
    return [];
  }
}

async function loadImg(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawImageCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const ir = img.width / img.height;
  const tr = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (ir > tr) {
    sw = img.height * tr;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / tr;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawImageContain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerR: number, innerR: number) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fill();
}

function drawCyberBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, baseBg: string, accent: string, showPoly = false) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, baseBg || '#062056');
  grad.addColorStop(0.5, '#083284');
  grad.addColorStop(1, '#04143c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const leftGlow = ctx.createRadialGradient(W * 0.14, H * 0.52, 20, W * 0.14, H * 0.52, 290);
  leftGlow.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
  leftGlow.addColorStop(0.6, 'rgba(37, 99, 235, 0.14)');
  leftGlow.addColorStop(1, 'rgba(4, 20, 60, 0)');
  ctx.fillStyle = leftGlow;
  ctx.fillRect(0, 0, W, H);

  const rightGlow = ctx.createRadialGradient(W * 0.85, H * 0.52, 20, W * 0.85, H * 0.52, 320);
  rightGlow.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
  rightGlow.addColorStop(1, 'rgba(4, 20, 60, 0)');
  ctx.fillStyle = rightGlow;
  ctx.fillRect(0, 0, W, H);

  if (showPoly) {
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
    ctx.lineWidth = 1.5;
    const polys: [number, number][][] = [
      [
        [0, H],
        [0, H - 180],
        [130, H - 155]
      ],
      [
        [0, H],
        [130, H - 155],
        [220, H]
      ],
      [
        [130, H - 155],
        [280, H - 70],
        [220, H]
      ]
    ];
    for (const poly of polys) {
      ctx.beginPath();
      poly.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.25)';
  ctx.lineWidth = 2;
  const traces: [number, number][][] = [
    [
      [0, 265],
      [75, 265],
      [115, 305],
      [115, 425]
    ],
    [
      [0, 345],
      [52, 345],
      [88, 381],
      [88, 560],
      [125, 597]
    ],
    [
      [0, 635],
      [88, 635],
      [135, 682],
      [265, 682]
    ],
    [
      [W, 250],
      [W - 85, 250],
      [W - 135, 300],
      [W - 135, 410]
    ],
    [
      [W, 330],
      [W - 60, 330],
      [W - 105, 375],
      [W - 105, 535],
      [W - 165, 595]
    ]
  ];
  for (const trace of traces) {
    ctx.beginPath();
    trace.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
    const last = trace[trace.length - 1];
    ctx.fillStyle = accent || '#38bdf8';
    ctx.beginPath();
    ctx.arc(last[0], last[1], 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const stars = [
    [980, 220, 2],
    [1080, 280, 2.5],
    [910, 480, 2],
    [1130, 510, 2.5],
    [220, 210, 2],
    [150, 660, 2.2],
    [830, 690, 2],
    [450, 710, 1.8],
    [760, 215, 2],
    [1040, 640, 2]
  ];
  ctx.fillStyle = 'rgba(224, 242, 254, 0.5)';
  for (const [sx, sy, sr] of stars) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGoldRibbon(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, showStars = true, darkText = true) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;

  const gold = ctx.createLinearGradient(x, y, x + w, y + h);
  gold.addColorStop(0, '#b47a08');
  gold.addColorStop(0.22, '#f9e392');
  gold.addColorStop(0.5, '#e6aa28');
  gold.addColorStop(0.78, '#fde68a');
  gold.addColorStop(1, '#a16207');

  drawRoundedRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = gold;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(254, 249, 195, 0.88)';
  ctx.stroke();

  drawRoundedRect(ctx, x + 4, y + 3, w - 8, h - 6, (h - 6) / 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.35)';
  ctx.stroke();

  ctx.fillStyle = darkText ? '#061844' : '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.font = `900 ${Math.round(h * 0.52)}px Cairo, sans-serif`;
  ctx.fillText(label, x + w / 2, y + h / 2 + 1, w - 90);

  if (showStars) {
    ctx.fillStyle = '#fef9c3';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.4;
    drawStar(ctx, x + 28, y + h / 2, 5, h * 0.24, h * 0.1);
    ctx.stroke();
    drawStar(ctx, x + w - 28, y + h / 2, 5, h * 0.24, h * 0.1);
    ctx.stroke();
  }
  ctx.restore();
}

export const ElectronicCardView: React.FC<ElectronicCardViewProps> = ({
  member,
  design,
  logos,
  qrDataUrl,
  allowDownload = true
}) => {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [exporting, setExporting] = useState(false);
  const [autoQrDataUrl, setAutoQrDataUrl] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const verifyCode = member.card_number || member.member_number || '';
  const verifyPath = verifyCode ? `/verify?card=${encodeURIComponent(verifyCode)}` : '/verify';

  useEffect(() => {
    setAvatarFailed(false);
  }, [member.avatar_url]);

  useEffect(() => {
    if (qrDataUrl) {
      setAutoQrDataUrl('');
      return;
    }
    let cancelled = false;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const targetUrl = `${origin}${verifyPath}`;
    QRCode.toDataURL(targetUrl, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setAutoQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [qrDataUrl, verifyPath]);

  const effectiveQrDataUrl = qrDataUrl || autoQrDataUrl;

  const frontLogos = logos
    .filter((l) => l.is_active && (l.side === 'front' || l.side === 'both'))
    .sort((a, b) => a.sort_order - b.sort_order);

  const backLogosRaw = logos
    .filter((l) => l.is_active && (l.side === 'back' || l.side === 'both'))
    .sort((a, b) => a.sort_order - b.sort_order);

  const accent = design.accent_color || '#38BDF8';
  const frontBg = design.front_bg || '#062056';
  const backBg = design.back_bg || '#062056';
  const textColor = design.text_color || '#FFFFFF';

  const pickText = (val: string | null | undefined, fallback: string): string =>
    val !== undefined && val !== null && val.trim() !== '' ? val.trim() : fallback;

  const sanitizeFounderText = (txt: string, fallback: string) =>
    txt.includes('معاذ محمود فتحي') ? fallback : txt;

  const headerTitleAr = pickText(design.header_title_ar, 'جيل رقمي آمن');
  const headerTitleEn = pickText(design.header_title_en, 'SAFE DIGITAL GENERATION');
  const headerSubtitleAr = pickText(design.header_subtitle_ar, 'معاً لمستقبل رقمي آمن');
  const cardBadgeAr = pickText(design.card_badge_ar, 'كارنيه عضوية');
  const sideSloganAr = pickText(design.side_slogan_ar, 'جيل واع .. مجتمع أكثر أماناً');
  const verifyBadgeAr = pickText(design.verify_badge_ar, 'تحقق من صحة الكارنيه');
  const vpTitleAr = pickText(design.vp_title_ar, 'نائب رئيس المبادرة');
  const vpNamesRaw =
    design.vp_names_ar && design.vp_names_ar.trim()
      ? design.vp_names_ar
      : 'أ. أحمد نصار\nأ. أماني عبد الفتاح\nد. داليا نصار';
  const vpNamesLines = vpNamesRaw
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const showVpBox = Boolean(vpTitleAr || vpNamesLines.length > 0);
  const presidentTitleAr = pickText(design.president_title_ar, 'رئيس المبادرة');
  const presidentNameAr = sanitizeFounderText(
    pickText(design.president_name_ar, 'م. معاذ محمود الشرقاوي'),
    'م. معاذ محمود الشرقاوي'
  );
  const presidentSignatureUrl = design.president_signature_url?.trim() || '';
  const presidentSignatureText = sanitizeFounderText(
    design.president_signature_text?.trim() || '',
    'م. معاذ محمود الشرقاوي'
  );
  const showPresidentBox = Boolean(presidentTitleAr || presidentNameAr || presidentSignatureUrl);

  const founderLabelAr = pickText(design.founder_label_ar, 'مؤسس المبادرة');
  const founderNameAr = sanitizeFounderText(
    pickText(design.founder_name_ar, 'م / معاذ محمود الشرقاوي'),
    'م / معاذ محمود الشرقاوي'
  );

  const stampUrl = design.stamp_url?.trim() || '';
  const showStamp = Boolean(design.show_stamp) && Boolean(stampUrl);
  const stampPosition = (design.stamp_position || 'over_signature') as
    | 'over_signature'
    | 'right_center'
    | 'right_bottom'
    | 'back_left';
  const backTitleAr = pickText(design.back_title_ar, 'شركاء النجاح والشراكات المؤسسية');
  const backSloganAr = pickText(design.back_slogan_ar, 'معاً لمستقبل رقمي آمن');
  const extraRows = parseExtraRows(design.extra_rows_json);

  // Resolve primary emblems for Header & Emblem
  const sdgLogoUrl =
    frontLogos.find((l) => l.name.includes('جيل رقمي') || l.logo_url.includes('1789831319399'))?.logo_url ||
    OFFICIAL_SDG_LOGO;
  const mossLogoUrl =
    frontLogos.find((l) => l.name.includes('التضامن') || l.logo_url.includes('1792797530698'))?.logo_url ||
    OFFICIAL_MOSS_LOGO;
  const hekayetLogoUrl =
    frontLogos.find((l) => l.name.includes('حكاية') || l.logo_url.includes('1790438684231'))?.logo_url ||
    OFFICIAL_HEKAYET_LOGO;

  // Extra custom front partner logos (beyond the core 3)
  const extraFrontLogos = frontLogos.filter(
    (l) =>
      !l.logo_url.includes('1789831319399') &&
      !l.logo_url.includes('1792797530698') &&
      !l.logo_url.includes('1790438684231')
  );

  // Back showcase logos: ensure MOSS -> Hekayet Watan -> SDG order in the 3 white square tiles + any added back logos
  const orderedBackLogos: { id: string | number; name: string; logo_url: string }[] = (() => {
    const baseThree = [
      { id: 'moss', name: 'وزارة التضامن الاجتماعي', logo_url: mossLogoUrl },
      { id: 'hekayet', name: 'حكاية وطن', logo_url: hekayetLogoUrl },
      { id: 'sdg', name: 'مبادرة جيل رقمي آمن', logo_url: sdgLogoUrl }
    ];
    const extras = backLogosRaw.filter(
      (l) =>
        !l.logo_url.includes('1789831319399') &&
        !l.logo_url.includes('1792797530698') &&
        !l.logo_url.includes('1790438684231')
    );
    return [...baseThree, ...extras];
  })();

  const formattedPosition =
    member.position_title &&
    member.governorate &&
    member.position_title.includes('محافظة') &&
    !member.position_title.includes(member.governorate)
      ? `${member.position_title} — ${member.governorate}`
      : member.position_title || 'عضو';

  const isPresidentMember =
    Boolean(member.position_title?.includes('رئيس المبادرة')) && !Boolean(member.position_title?.includes('نائب'));
  const hasExpiryDate = Boolean(member.expiry_date && member.expiry_date !== 'permanent' && member.expiry_date !== 'none');

  const memberRows = [
    { label: 'الاسم:', value: member.full_name, mono: false },
    { label: 'رقم العضوية:', value: member.member_number || member.card_number, mono: true },
    {
      label: 'اللجنة:',
      value: member.committee_name || (isPresidentMember ? 'القيادة العليا' : 'عام'),
      mono: false
    },
    { label: 'المنصب:', value: formattedPosition, mono: false },
    { label: 'تاريخ الإصدار:', value: formatCardDate(member.issue_date), mono: true },
    ...(design.show_expiry && hasExpiryDate
      ? [{ label: 'تاريخ الانتهاء:', value: formatCardDate(member.expiry_date), mono: true }]
      : []),
    ...extraRows.map((r) => ({
      label: r.label ? (r.label.endsWith(':') ? r.label : `${r.label}:`) : 'بيان:',
      value: r.value,
      mono: false
    }))
  ];

  const sideSloganLines = !sideSloganAr
    ? []
    : sideSloganAr.includes('..')
      ? sideSloganAr
          .split('..')
          .map((part, idx, arr) => (idx < arr.length - 1 ? `${part.trim()} ..` : part.trim()))
          .filter(Boolean)
      : [sideSloganAr];

  const renderCardCanvasDataUrl = async (targetSide: 'front' | 'back'): Promise<string | null> => {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }

    const W = 1200;
    const H = 750;
    const DPI_SCALE = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * DPI_SCALE;
    canvas.height = H * DPI_SCALE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(DPI_SCALE, DPI_SCALE);

    drawCyberBackdrop(ctx, W, H, targetSide === 'front' ? frontBg : backBg, accent, targetSide === 'back');

    if (targetSide === 'front') {
      // 1. Top Curved White/Pearl Header Band
      ctx.save();
      const headerGrad = ctx.createLinearGradient(0, 0, 0, 178);
      headerGrad.addColorStop(0, '#ffffff');
      headerGrad.addColorStop(0.82, '#f8fafc');
      headerGrad.addColorStop(1, '#e2e8f0');

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, 148);
      ctx.bezierCurveTo(W * 0.72, 184, W * 0.28, 184, 0, 148);
      ctx.closePath();
      ctx.fillStyle = headerGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, 148);
      ctx.bezierCurveTo(W * 0.28, 184, W * 0.72, 184, W, 148);
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#1e40af';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, 154);
      ctx.bezierCurveTo(W * 0.28, 190, W * 0.72, 190, W, 154);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#d97706';
      ctx.stroke();
      ctx.restore();

      let exportQrUrl = effectiveQrDataUrl;
      if (!exportQrUrl) {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        exportQrUrl = await QRCode.toDataURL(`${origin}${verifyPath}`, { width: 240, margin: 1 }).catch(() => '');
      }

      const [sdgImg, mossImg, hekayetImg, avatarImg, qrImg, sigImg, stampImg, ...extraImgs] = await Promise.all([
        loadImg(sdgLogoUrl),
        loadImg(mossLogoUrl),
        loadImg(hekayetLogoUrl),
        loadImg(member.avatar_url || ''),
        loadImg(exportQrUrl),
        loadImg(presidentSignatureUrl),
        loadImg(showStamp ? stampUrl : ''),
        ...extraFrontLogos.map((l) => loadImg(l.logo_url))
      ]);

      // Header RIGHT Side (RTL): MOSS + Hekayet Watan Seals (near x=1000..1160)
      const drawCircularHeaderSeal = (img: HTMLImageElement | null, cx: number, cy: number, r: number) => {
        if (!img) return;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#cbd5e1';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, img, cx - r + 4, cy - r + 4, (r - 4) * 2, (r - 4) * 2);
        ctx.restore();
      };

      drawCircularHeaderSeal(hekayetImg, W - 90, 78, 46);
      drawCircularHeaderSeal(mossImg, W - 198, 78, 46);
      extraImgs.forEach((img, idx) => {
        drawCircularHeaderSeal(img, W - 296 - idx * 82, 78, 36);
      });

      // Header LEFT Side: SDG Circular Seal
      drawCircularHeaderSeal(sdgImg, 92, 78, 46);

      // Header CENTER: Gold Title + Gold En Title + Dark Navy Subtitle
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (headerTitleAr) {
        ctx.direction = 'rtl';
        const titleGoldGrad = ctx.createLinearGradient(450, 26, 750, 74);
        titleGoldGrad.addColorStop(0, '#92400e');
        titleGoldGrad.addColorStop(0.5, '#ca8a04');
        titleGoldGrad.addColorStop(1, '#a16207');
        ctx.fillStyle = titleGoldGrad;
        ctx.font = '900 38px Cairo, sans-serif';
        ctx.fillText(headerTitleAr, W / 2, 48, 360);
      }
      if (headerTitleEn) {
        ctx.direction = 'ltr';
        ctx.fillStyle = '#b45309';
        ctx.font = '800 18px Cairo, sans-serif';
        ctx.fillText(headerTitleEn, W / 2, 88, 360);
      }
      if (headerSubtitleAr) {
        ctx.direction = 'rtl';
        ctx.fillStyle = '#061a44';
        ctx.font = '800 18px Cairo, sans-serif';
        ctx.fillText(headerSubtitleAr, W / 2, 120, 360);
      }
      ctx.restore();

      // 2. Centered Metallic Gold Ribbon: كارنيه عضوية
      if (cardBadgeAr) {
        drawGoldRibbon(ctx, 378, 178, 444, 48, cardBadgeAr, true, true);
      }

      // 3. RIGHT COLUMN (x = 948..1164): Portrait -> President Signature Box -> QR -> Verify Pill
      const px = 964;
      const py = 208;
      const pw = 188;
      const ph = 186;

      ctx.save();
      drawRoundedRect(ctx, px, py, pw, ph, 16);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#e2e8f0';
      ctx.stroke();
      ctx.clip();
      if (avatarImg) {
        drawImageCover(ctx, avatarImg, px + 4, py + 4, pw - 8, ph - 8);
      } else {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(px + pw / 2, py + ph * 0.36, 32, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px + pw / 2, py + ph * 0.92, 58, Math.PI, 0, false);
        ctx.fill();
        ctx.fillStyle = 'rgba(100,116,139,0.85)';
        drawRoundedRect(ctx, px + 40, py + ph - 40, pw - 80, 28, 14);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.font = '800 15px Cairo, sans-serif';
        ctx.fillText('صورة العضو', px + pw / 2, py + ph - 25);
      }
      ctx.restore();

      // Cream/white President Name Box right below Photo
      const presBoxX = 944;
      const presBoxY = 402;
      const presBoxW = 228;
      const presBoxH = 104;
      if (showPresidentBox) {
        ctx.save();
        drawRoundedRect(ctx, presBoxX, presBoxY, presBoxW, presBoxH, 14);
        ctx.fillStyle = '#faf8f2';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#d4af37';
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        if (presidentTitleAr) {
          ctx.fillStyle = '#062056';
          ctx.font = '800 17px Cairo, sans-serif';
          ctx.fillText(`${presidentTitleAr} /`, presBoxX + presBoxW / 2, presBoxY + 26, presBoxW - 16);
        }

        if (sigImg) {
          drawImageContain(ctx, sigImg, presBoxX + 24, presBoxY + 42, presBoxW - 48, 36);
        }
        if (presidentNameAr) {
          ctx.fillStyle = '#062056';
          ctx.font = '800 19px Cairo, sans-serif';
          ctx.fillText(presidentNameAr, presBoxX + presBoxW / 2, sigImg ? presBoxY + 86 : presBoxY + 58, presBoxW - 14);
        }
        if (!sigImg && (presidentSignatureText || presidentNameAr)) {
          ctx.beginPath();
          ctx.moveTo(presBoxX + 42, presBoxY + 84);
          ctx.bezierCurveTo(presBoxX + 95, presBoxY + 76, presBoxX + 145, presBoxY + 88, presBoxX + presBoxW - 38, presBoxY + 78);
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#1d4ed8';
          ctx.stroke();
        }
        ctx.restore();
      }

      if (showStamp && stampImg && stampPosition === 'over_signature') {
        const scxS = 955;
        const scyS = 398;
        const sRad = 48;
        ctx.save();
        ctx.translate(scxS, scyS);
        ctx.rotate(-0.18);
        ctx.beginPath();
        ctx.arc(0, 0, sRad, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#1e3a8a';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, stampImg, -sRad + 3, -sRad + 3, (sRad - 3) * 2, (sRad - 3) * 2);
        ctx.restore();
      }

      // QR Frame below President Box
      const qSize = 114;
      const qx = presBoxX + (presBoxW - qSize) / 2;
      const qy = 516;
      ctx.save();
      drawRoundedRect(ctx, qx, qy, qSize, qSize, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#e2e8f0';
      ctx.stroke();
      if (qrImg) {
        ctx.drawImage(qrImg, qx + 7, qy + 7, qSize - 14, qSize - 14);
      }
      ctx.restore();

      // Verify Pill Button at Bottom Right
      if (verifyBadgeAr) {
        const vbx = 944;
        const vby = 642;
        const vbw = 228;
        const vbh = 44;
        ctx.save();
        drawRoundedRect(ctx, vbx, vby, vbw, vbh, vbh / 2);
        ctx.fillStyle = '#061a44';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.72)';
        ctx.stroke();

        // Gold check circle on left of badge
        ctx.beginPath();
        ctx.arc(vbx + 26, vby + vbh / 2, 12, 0, Math.PI * 2);
        ctx.fillStyle = '#e6aa28';
        ctx.fill();

        ctx.strokeStyle = '#061a44';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(vbx + 20, vby + vbh / 2);
        ctx.lineTo(vbx + 25, vby + vbh / 2 + 5);
        ctx.lineTo(vbx + 32, vby + vbh / 2 - 4);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.font = '800 15px Cairo, sans-serif';
        ctx.fillText(verifyBadgeAr, vbx + vbw / 2 + 12, vby + vbh / 2 + 1, vbw - 52);
        ctx.restore();
      }

      // 4. CENTER COLUMN (x = 290..918): 5 Data Pill Rows + Vice Presidents Card
      const rowLeft = 290;
      const rowRight = 918;
      const rowW = rowRight - rowLeft;
      const tagW = 200;
      const totalRows = memberRows.length;
      const maxStackH = showVpBox ? 286 : 420;
      const rowGap = Math.min(54, Math.floor(maxStackH / Math.max(1, totalRows)));
      const rowH = Math.min(44, Math.max(22, rowGap - 8));
      const startY = 242;

      memberRows.forEach((row, idx) => {
        const ry = startY + idx * rowGap;

        ctx.save();
        drawRoundedRect(ctx, rowLeft, ry, rowW, rowH, rowH / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#e2e8f0';
        ctx.stroke();

        ctx.fillStyle = '#04133a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = row.mono ? 'ltr' : 'rtl';
        const fontSize = Math.max(13, Math.min(22, Math.round(rowH * 0.5)));
        ctx.font = row.mono ? `800 ${fontSize}px "IBM Plex Mono", Cairo, monospace` : `800 ${fontSize}px Cairo, sans-serif`;
        const valCenterX = rowLeft + (rowW - tagW) / 2;
        ctx.fillText(row.value || '—', valCenterX, ry + rowH / 2 + 1, rowW - tagW - 24);

        const tagX = rowRight - tagW;
        const tagGrad = ctx.createLinearGradient(tagX, ry, rowRight, ry);
        tagGrad.addColorStop(0, '#0c459f');
        tagGrad.addColorStop(1, '#062056');
        drawRoundedRect(ctx, tagX, ry, tagW, rowH, rowH / 2);
        ctx.fillStyle = tagGrad;
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(rowRight - 22, ry + rowH / 2, Math.min(5.5, rowH * 0.16), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'right';
        ctx.direction = 'rtl';
        const lblFontSize = Math.max(12, Math.min(18, Math.round(rowH * 0.45)));
        ctx.font = `800 ${lblFontSize}px Cairo, sans-serif`;
        ctx.fillText(row.label, rowRight - 36, ry + rowH / 2 + 1, tagW - 42);
        ctx.restore();
      });

      // Vice Presidents Box directly beneath data rows
      if (showVpBox) {
        const vpY = 542;
        const vpH = 148;
        ctx.save();
        drawRoundedRect(ctx, rowLeft, vpY, rowW, vpH, 18);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        if (vpTitleAr) {
          const vpHeaderW = 280;
          const vpHeaderH = 34;
          const vpHeaderX = rowLeft + (rowW - vpHeaderW) / 2;
          const vpHeaderY = vpY + 12;
          const vpHeaderGrad = ctx.createLinearGradient(vpHeaderX, vpHeaderY, vpHeaderX + vpHeaderW, vpHeaderY);
          vpHeaderGrad.addColorStop(0, '#0c459f');
          vpHeaderGrad.addColorStop(1, '#062056');
          drawRoundedRect(ctx, vpHeaderX, vpHeaderY, vpHeaderW, vpHeaderH, vpHeaderH / 2);
          ctx.fillStyle = vpHeaderGrad;
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.direction = 'rtl';
          ctx.font = '800 18px Cairo, sans-serif';
          ctx.fillText(vpTitleAr, vpHeaderX + vpHeaderW / 2, vpHeaderY + vpHeaderH / 2 + 1, vpHeaderW - 24);
        }

        const vpList = vpNamesLines.slice(0, 6);
        ctx.fillStyle = '#04133a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        if (vpList.length > 0 && vpList.length <= 3) {
          const colW = rowW / vpList.length;
          ctx.font = `800 ${vpList.length <= 2 ? 22 : 20}px Cairo, sans-serif`;
          vpList.forEach((name, idx) => {
            const itemCenterX = rowRight - colW * (idx + 0.5);
            ctx.fillText(name, itemCenterX, vpY + (vpTitleAr ? 96 : 74), colW - 20);
            if (idx < vpList.length - 1) {
              ctx.fillStyle = '#cbd5e1';
              ctx.fillRect(rowRight - colW * (idx + 1), vpY + 66, 2, 56);
              ctx.fillStyle = '#04133a';
            }
          });
        } else if (vpList.length > 3) {
          const half = Math.ceil(vpList.length / 2);
          ctx.font = '800 18px Cairo, sans-serif';
          vpList.forEach((name, idx) => {
            const colIdx = Math.floor(idx / half);
            const rowIdx = idx % half;
            const xPos = colIdx === 0 ? rowLeft + rowW * 0.72 : rowLeft + rowW * 0.28;
            ctx.fillText(name, xPos, vpY + 66 + rowIdx * 28, rowW * 0.44);
          });
        }
        ctx.restore();
      }

      // 5. LEFT COLUMN (x = 30..272): Glowing SDG Emblem + Slogan
      ctx.save();
      const lcx = 152;
      if (showStamp && stampImg && (stampPosition === 'right_center' || stampPosition === 'right_bottom')) {
        const stampR = 76;
        const stampCy = 350;
        ctx.beginPath();
        ctx.arc(lcx, stampCy, stampR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#fbbf24';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, stampImg, lcx - stampR + 4, stampCy - stampR + 4, (stampR - 4) * 2, (stampR - 4) * 2);
      } else if (sdgImg) {
        const emblemR = 76;
        const emblemCy = 350;
        ctx.shadowColor = 'rgba(125, 211, 252, 0.75)';
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.arc(lcx, emblemCy, emblemR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#7dd3fc';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, sdgImg, lcx - emblemR + 6, emblemCy - emblemR + 6, (emblemR - 6) * 2, (emblemR - 6) * 2);
      }
      ctx.restore();

      ctx.save();
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'rtl';
      ctx.font = '900 22px Cairo, sans-serif';
      sideSloganLines.slice(0, 2).forEach((ln, idx) => {
        ctx.fillStyle = idx === 0 ? '#f5d061' : '#ffffff';
        ctx.fillText(ln, lcx, 466 + idx * 34, 236);
      });
      ctx.restore();
    } else {
      // BACK SIDE (Strictly matching back reference image)
      const [backStampImg, ...tileImgs] = await Promise.all([
        loadImg(showStamp && stampPosition === 'back_left' ? stampUrl : ''),
        ...orderedBackLogos.map((l) => loadImg(l.logo_url))
      ]);

      // 1. Top Gold Metallic Title Ribbon
      if (backTitleAr) {
        drawGoldRibbon(ctx, 210, 32, 780, 56, backTitleAr, true, true);
      }

      // 2. Centered White Square Partner Tiles (MOSS, Hekayet Watan, SDG + extras)
      const count = orderedBackLogos.length;
      const cols = count <= 3 ? count : Math.min(4, count);
      const rows = Math.ceil(count / cols);
      const tileSize = rows === 1 && count <= 3 ? 216 : rows === 1 ? 180 : 136;
      const gapX = rows === 1 && count <= 3 ? 52 : 28;
      const gapY = 20;
      const gridTopY = rows === 1 ? 148 : 112;

      orderedBackLogos.forEach((_, idx) => {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const itemsInRow = r < rows - 1 ? cols : count - r * cols;
        const rowW = itemsInRow * tileSize + (itemsInRow - 1) * gapX;
        const startX = (W - rowW) / 2;
        // RTL ordering: first item on right
        const tx = startX + (itemsInRow - 1 - c) * (tileSize + gapX);
        const ty = gridTopY + r * (tileSize + gapY);

        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 6;
        drawRoundedRect(ctx, tx, ty, tileSize, tileSize, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();

        const img = tileImgs[idx];
        if (img) {
          drawImageContain(ctx, img, tx + 14, ty + 14, tileSize - 28, tileSize - 28);
        }
      });

      // 3. Founder Label & Name Centered Below Tiles
      const founderBaseY = rows === 1 ? 446 : 472;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'rtl';
      if (founderLabelAr) {
        ctx.fillStyle = '#eab308';
        ctx.font = '900 36px Cairo, sans-serif';
        ctx.fillText(founderLabelAr, W / 2, founderBaseY, 640);
      }
      if (founderNameAr) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 44px Cairo, sans-serif';
        ctx.fillText(founderNameAr, W / 2, founderBaseY + 62, 760);
      }
      ctx.restore();

      // 4. Sweeping Diagonal Egyptian Flag on Bottom-Right with Gold Trim
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(W, 456);
      ctx.bezierCurveTo(W - 150, 520, W - 290, 620, W - 472, H);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = '#ce1126';
      ctx.fillRect(W - 500, 456, 500, 118);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W - 500, 574, 500, 82);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(W - 500, 656, 500, 98);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(W, 456);
      ctx.bezierCurveTo(W - 150, 520, W - 290, 620, W - 472, H);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#f59e0b';
      ctx.stroke();
      ctx.restore();

      // 5. Bottom-Left Gold Slogan Pill + Card ID
      if (backSloganAr) {
        drawGoldRibbon(ctx, 162, H - 118, 565, 58, backSloganAr, false, true);
      }

      if (showStamp && backStampImg && stampPosition === 'back_left') {
        const bsx = 92;
        const bsy = H - 110;
        const bsr = 48;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bsx, bsy, bsr, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fbbf24';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, backStampImg, bsx - bsr + 4, bsy - bsr + 4, (bsr - 4) * 2, (bsr - 4) * 2);
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.textAlign = 'left';
      ctx.direction = 'ltr';
      ctx.font = '700 16px "IBM Plex Mono", monospace';
      ctx.fillText(member.card_number, 28, H - 22);
      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  };

  const exportCardPng = async (targetSide: 'front' | 'back') => {
    setExporting(true);
    try {
      const dataUrl = await renderCardCanvasDataUrl(targetSide);
      if (!dataUrl) return;
      const link = document.createElement('a');
      link.download = `SDG-Card-${member.member_number}-${targetSide}.png`;
      link.href = dataUrl;
      link.click();
      trackEvent('card_png_download', { side: targetSide, member_number: member.member_number });
    } finally {
      setExporting(false);
    }
  };

  const exportCardPdf = async () => {
    setExporting(true);
    try {
      const [frontDataUrl, backDataUrl] = await Promise.all([
        renderCardCanvasDataUrl('front'),
        renderCardCanvasDataUrl('back')
      ]);
      if (!frontDataUrl || !backDataUrl) return;

      const cardW = 85.6;
      const cardH = 54;

      const drawCropMarks = (doc: jsPDF, x: number, y: number, w: number, h: number) => {
        const m = 4;
        const offset = 1.5;
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.25);
        doc.line(x - offset - m, y, x - offset, y);
        doc.line(x, y - offset - m, x, y - offset);
        doc.line(x + w + offset, y, x + w + offset + m, y);
        doc.line(x + w, y - offset - m, x + w, y - offset);
        doc.line(x - offset - m, y + h, x - offset, y + h);
        doc.line(x, y + h + offset, x, y + h + offset + m);
        doc.line(x + w + offset, y + h, x + w + offset + m, y + h);
        doc.line(x + w, y + h + offset, x + w, y + h + offset + m);
      };

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      pdf.setFillColor(6, 32, 86);
      pdf.rect(0, 0, pageWidth, 22, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(12);
      pdf.text('SAFE DIGITAL GENERATION — OFFICIAL ID BADGE (CR80 1:1)', pageWidth / 2, 9.5, { align: 'center' });
      pdf.setFontSize(8.5);
      pdf.setTextColor(253, 230, 138);
      pdf.text(
        `Member: ${member.member_number}  |  Card: ${member.card_number}  |  Print at 100% Scale (85.6 x 54 mm)`,
        pageWidth / 2,
        16,
        { align: 'center' }
      );

      const x = (pageWidth - cardW) / 2;
      const frontY = 38;
      const backY = 108;
      const foldFrontY = 186;
      const foldBackY = foldFrontY + cardH;

      pdf.setTextColor(51, 65, 85);
      pdf.setFontSize(8.5);
      pdf.text('FRONT SIDE — 85.6 x 54 mm (Cut along marks)', x, frontY - 3);
      pdf.addImage(frontDataUrl, 'PNG', x, frontY, cardW, cardH, undefined, 'FAST');
      drawCropMarks(pdf, x, frontY, cardW, cardH);

      pdf.text('BACK SIDE — 85.6 x 54 mm (Cut along marks)', x, backY - 3);
      pdf.addImage(backDataUrl, 'PNG', x, backY, cardW, cardH, undefined, 'FAST');
      drawCropMarks(pdf, x, backY, cardW, cardH);

      pdf.text('FOLD & INSERT INTO ID HOLDER (Back-to-Back 85.6 x 54 mm)', x, foldFrontY - 3);
      pdf.addImage(frontDataUrl, 'PNG', x, foldFrontY, cardW, cardH, undefined, 'FAST');
      pdf.addImage(backDataUrl, 'PNG', x, foldBackY, cardW, cardH, undefined, 'FAST');
      drawCropMarks(pdf, x, foldFrontY, cardW, cardH * 2);
      pdf.setDrawColor(148, 163, 184);
      pdf.setLineWidth(0.2);
      pdf.line(x - 3, foldBackY, x + cardW + 3, foldBackY);

      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        'Print Page 1 at 100% Actual Size for lanyard ID pouch · Pages 2-3 are direct 85.6x54mm PVC printer pages',
        pageWidth / 2,
        290,
        { align: 'center' }
      );

      pdf.addPage([cardW, cardH], 'landscape');
      pdf.addImage(frontDataUrl, 'PNG', 0, 0, cardW, cardH, undefined, 'FAST');
      pdf.addPage([cardW, cardH], 'landscape');
      pdf.addImage(backDataUrl, 'PNG', 0, 0, cardW, cardH, undefined, 'FAST');

      pdf.save(`SDG-ID-Card-${member.member_number}.pdf`);
      trackEvent('card_pdf_download', { member_number: member.member_number, card_number: member.card_number });
    } finally {
      setExporting(false);
    }
  };

  const circuitSvg = (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 750"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
    >
      <g stroke={accent} strokeWidth="2" fill="none">
        <path d="M0 265 H75 L115 305 V425" />
        <path d="M0 345 H52 L88 381 V560 L125 597" />
        <path d="M0 635 H88 L135 682 H265" />
        <path d="M1200 250 H1115 L1065 300 V410" />
        <path d="M1200 330 H1140 L1095 375 V535 L1035 595" />
      </g>
      <g fill={accent}>
        <circle cx="115" cy="425" r="4" />
        <circle cx="125" cy="597" r="4" />
        <circle cx="265" cy="682" r="4" />
        <circle cx="1065" cy="410" r="4" />
        <circle cx="1035" cy="595" r="4" />
      </g>
    </svg>
  );

  const compactRows = memberRows.length > 5;

  const FrontCard = (
    <div
      dir="rtl"
      style={{
        background: `radial-gradient(circle at 14% 52%, rgba(56,189,248,0.26) 0%, rgba(10,58,138,0.18) 38%, transparent 70%), linear-gradient(135deg, ${frontBg} 0%, #083284 52%, #04143c 100%)`,
        color: textColor
      }}
      className="print-id-card relative w-full max-w-[560px] aspect-[85.6/54] min-h-[340px] rounded-xl overflow-hidden shadow-2xl border border-amber-300/35 select-none flex flex-col"
    >
      {circuitSvg}

      {/* Top Curved Pearl-White Header Band matching official front template */}
      <div className="relative z-10 shrink-0 px-3 sm:px-5 pt-2 pb-3.5">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 190"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full"
        >
          <defs>
            <linearGradient id="sdgHeaderPearl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="84%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#e2e8f0" />
            </linearGradient>
          </defs>
          <path d="M0,0 L1200,0 L1200,152 C880,188 320,188 0,152 Z" fill="url(#sdgHeaderPearl)" />
          <path d="M0,152 C320,188 880,188 1200,152" fill="none" stroke="#1e40af" strokeWidth="6" />
          <path d="M0,158 C320,194 880,194 1200,158" fill="none" stroke="#d97706" strokeWidth="3.5" />
        </svg>

        <div className="relative z-10 grid grid-cols-12 items-center gap-1">
          {/* Right (RTL first): Hekayet Watan + Ministry of Social Solidarity */}
          <div className="col-span-4 flex items-center justify-start gap-1.5 sm:gap-2">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white p-0.5 shadow border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={hekayetLogoUrl} alt="حكاية وطن" className="w-full h-full object-contain rounded-full" />
            </div>
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white p-0.5 shadow border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={mossLogoUrl} alt="وزارة التضامن الاجتماعي" className="w-full h-full object-contain rounded-full" />
            </div>
            {extraFrontLogos.slice(0, 2).map((l) => (
              <div
                key={l.id}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white p-0.5 shadow border border-slate-200 overflow-hidden flex items-center justify-center shrink-0"
              >
                <SafeImage src={l.logo_url} alt={l.name} className="w-full h-full object-contain rounded-full" />
              </div>
            ))}
          </div>

          {/* Center: Gold Brand Lockup + Navy Tagline */}
          <div className="col-span-5 text-center leading-tight">
            {headerTitleAr && (
              <p className="text-[14px] sm:text-[18px] font-black text-amber-700 font-display leading-none tracking-tight">
                {headerTitleAr}
              </p>
            )}
            {headerTitleEn && (
              <p className="text-[6.5px] sm:text-[8.5px] font-extrabold tracking-wide text-amber-700 uppercase mt-0.5" dir="ltr">
                {headerTitleEn}
              </p>
            )}
            {headerSubtitleAr && (
              <p className="text-[7px] sm:text-[8.5px] font-extrabold text-[#061a44] mt-0.5">
                {headerSubtitleAr}
              </p>
            )}
          </div>

          {/* Left (RTL last): Circular SDG Initiative Emblem */}
          <div className="col-span-3 flex items-center justify-end">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white p-0.5 shadow border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={sdgLogoUrl} alt={headerTitleAr} className="w-full h-full object-contain rounded-full" />
            </div>
          </div>
        </div>
      </div>

      {/* Centered Metallic Gold Pill Ribbon */}
      {cardBadgeAr ? (
        <div className="relative z-10 flex justify-center -mt-2 mb-1">
          <div
            className="px-6 sm:px-9 py-0.5 rounded-full shadow-md border border-amber-200/90 flex items-center gap-2.5"
            style={{
              background: 'linear-gradient(135deg, #b47a08 0%, #f9e392 26%, #e6aa28 54%, #fde68a 80%, #a16207 100%)'
            }}
          >
            <span className="text-amber-100 drop-shadow text-[9px] sm:text-[11px]">★</span>
            <span className="text-[10px] sm:text-[12.5px] font-black text-[#061844] font-display whitespace-nowrap">
              {cardBadgeAr}
            </span>
            <span className="text-amber-100 drop-shadow text-[9px] sm:text-[11px]">★</span>
          </div>
        </div>
      ) : (
        <div className="mb-1" />
      )}

      {/* Main 3-Column Body (RTL): Right=Photo+President+QR | Center=Rows+VP | Left=Emblem+Slogan */}
      <div className="relative z-10 flex-1 px-2.5 sm:px-3.5 pb-2.5 grid grid-cols-[23%_1fr_21%] gap-2 items-stretch">
        {/* RIGHT Column (RTL first): Member Portrait -> President Name Box -> QR -> Verify Pill */}
        <div className="flex flex-col items-center justify-between gap-1">
          <div className="relative w-full flex flex-col items-center gap-1">
            <div className="relative w-full max-w-[74px] sm:max-w-[88px] aspect-square rounded-xl overflow-hidden bg-slate-100 border-2 border-white shadow-md">
              {member.avatar_url && !avatarFailed ? (
                <img
                  src={member.avatar_url}
                  alt={member.full_name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-b from-slate-100 to-slate-200 flex flex-col items-center justify-end p-1.5 text-center text-slate-600 relative">
                  <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-slate-400/75 flex items-center justify-center mb-1">
                    <User className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-slate-500/80 text-white text-[6.5px] sm:text-[7.5px] font-bold leading-tight">
                    صورة العضو
                  </span>
                </div>
              )}
              {member.card_status === 'suspended' && (
                <div className="absolute inset-x-0 bottom-0 bg-red-700/90 text-white text-[6.5px] font-bold text-center py-0.5">
                  عضوية موقوفة
                </div>
              )}
            </div>

            {showPresidentBox && (
              <div className="w-full rounded-lg bg-[#faf8f2] border border-amber-400/90 shadow-sm px-1 py-1 text-center leading-tight">
                {presidentTitleAr && (
                  <p className="text-[6.5px] sm:text-[7.5px] font-extrabold text-[#062056]">{presidentTitleAr} /</p>
                )}
                {presidentSignatureUrl && (
                  <img src={presidentSignatureUrl} alt="إمضاء رئيس المبادرة" className="h-3.5 sm:h-4 mx-auto object-contain mt-0.5" />
                )}
                {presidentNameAr && (
                  <p className="text-[7px] sm:text-[8.5px] font-black text-[#062056] truncate mt-0.5">{presidentNameAr}</p>
                )}
                {!presidentSignatureUrl && (
                  <svg viewBox="0 0 80 8" className="w-10 sm:w-12 h-1.5 mx-auto text-blue-800">
                    <path d="M4,5 Q28,1 48,5 T76,3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                )}
              </div>
            )}

            {showStamp && stampPosition === 'over_signature' && (
              <div className="pointer-events-none absolute -left-1 top-[42%] z-20 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/95 p-0.5 border border-blue-900/40 shadow-md -rotate-12 overflow-hidden flex items-center justify-center">
                <SafeImage src={stampUrl} alt="الختم الرسمي" className="w-full h-full object-contain rounded-full" />
              </div>
            )}
          </div>

          <a
            href={verifyPath}
            target="_blank"
            rel="noopener noreferrer"
            title="فتح صفحة التحقق الرقمي"
            className="bg-white p-0.5 sm:p-1 rounded-md shadow border border-slate-200 hover:border-amber-300 transition-colors"
          >
            {effectiveQrDataUrl ? (
              <img src={effectiveQrDataUrl} alt="QR Verification" className="w-9 h-9 sm:w-11 sm:h-11 object-contain" />
            ) : (
              <div className="w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center text-slate-500">
                <QrCode className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
            )}
          </a>

          {verifyBadgeAr && (
            <a
              href={verifyPath}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full rounded-full bg-[#061a44] hover:bg-[#0b2a6b] border border-sky-200/75 px-1.5 py-0.5 sm:py-1 flex items-center justify-center gap-1 text-white shadow transition-colors"
            >
              <span className="text-[6px] sm:text-[7.5px] font-bold whitespace-nowrap">{verifyBadgeAr}</span>
              <span className="w-3 h-3 rounded-full bg-amber-400 text-[#061a44] flex items-center justify-center shrink-0">
                <Check className="w-2 h-2 stroke-[3]" />
              </span>
            </a>
          )}
        </div>

        {/* CENTER Column: 5 Info Pill Rows + Vice Presidents Box */}
        <div className="flex flex-col justify-between min-w-0 gap-1.5">
          <div className="space-y-1">
            {memberRows.map((row, idx) => (
              <div
                key={`${row.label}-${idx}`}
                className={`flex items-stretch ${memberRows.length > 7 ? 'min-h-[16px]' : 'min-h-[19px] sm:min-h-[22px]'} rounded-full overflow-hidden shadow-sm border border-white bg-white`}
              >
                <div className="min-w-[66px] sm:min-w-[82px] shrink-0 flex items-center gap-1.5 px-2 bg-gradient-to-l from-[#062056] to-[#0c459f] text-white rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
                  <span className="text-[7px] sm:text-[8.5px] font-bold whitespace-nowrap">{row.label}</span>
                </div>
                <div className="flex-1 min-w-0 flex items-center justify-center px-1.5 py-0.5 text-[#04133a]">
                  <span
                    className={`${compactRows ? 'text-[7px] sm:text-[8.5px]' : 'text-[8px] sm:text-[9.5px]'} font-black leading-tight text-center break-words ${row.mono ? 'font-mono-num' : ''}`}
                    dir={row.mono ? 'ltr' : 'rtl'}
                  >
                    {row.value || '—'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {showVpBox && (
            <div className="rounded-xl bg-white/97 border border-white shadow-inner px-2 py-1.5 text-[#04133a] flex flex-col items-center gap-1">
              {vpTitleAr && (
                <span className="px-3.5 py-0.5 rounded-full bg-gradient-to-l from-[#062056] to-[#0c459f] text-white text-[7px] sm:text-[8.5px] font-black leading-tight">
                  {vpTitleAr}
                </span>
              )}
              {vpNamesLines.length > 0 && (
                <div
                  className={`w-full grid ${
                    vpNamesLines.length <= 1
                      ? 'grid-cols-1'
                      : vpNamesLines.length === 2
                        ? 'grid-cols-2 divide-x divide-x-reverse divide-slate-300'
                        : vpNamesLines.length === 3
                          ? 'grid-cols-3 divide-x divide-x-reverse divide-slate-300'
                          : 'grid-cols-2 gap-x-2'
                  } text-center items-center`}
                >
                  {vpNamesLines.slice(0, 6).map((name, idx) => (
                    <p key={idx} className="text-[6.5px] sm:text-[8px] font-extrabold px-1 leading-snug truncate">
                      {name}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* LEFT Column (RTL last): Glowing SDG Emblem + Two-Tone Slogan */}
        <div className="flex flex-col items-center justify-center gap-2 pt-1 pb-2">
          {showStamp && (stampPosition === 'right_center' || stampPosition === 'right_bottom') ? (
            <div className="w-16 h-16 sm:w-[82px] sm:h-[82px] rounded-full bg-white p-1 border-2 border-amber-300 shadow-[0_0_20px_rgba(125,211,252,0.55)] overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={stampUrl} alt="الختم الرسمي للمبادرة" className="w-full h-full object-contain rounded-full" />
            </div>
          ) : (
            <div className="w-14 h-14 sm:w-[76px] sm:h-[76px] rounded-full bg-white p-1 border-2 border-sky-300 shadow-[0_0_24px_rgba(125,211,252,0.75)] overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={sdgLogoUrl} alt={headerTitleAr} className="w-full h-full object-contain rounded-full" />
            </div>
          )}

          {sideSloganLines.length > 0 && (
            <div className="leading-snug font-black text-[7.5px] sm:text-[9.5px] text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              {sideSloganLines.map((ln, idx) => (
                <p key={idx} className={idx === 0 ? 'text-amber-300' : 'text-white'}>
                  {ln}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const backCount = orderedBackLogos.length;
  const backTileClass =
    backCount <= 3
      ? 'w-20 h-20 sm:w-28 sm:h-28 p-2 sm:p-2.5'
      : backCount <= 6
        ? 'w-16 h-16 sm:w-22 sm:h-22 p-1.5'
        : 'w-14 h-14 sm:w-16 sm:h-16 p-1';

  const BackCard = (
    <div
      dir="rtl"
      style={{
        background: `radial-gradient(circle at 50% 45%, rgba(56,189,248,0.22) 0%, transparent 65%), linear-gradient(135deg, ${backBg} 0%, #083284 52%, #04143c 100%)`,
        color: textColor
      }}
      className="print-id-card relative w-full max-w-[560px] aspect-[85.6/54] min-h-[340px] rounded-xl overflow-hidden shadow-2xl border border-amber-300/35 select-none flex flex-col justify-between"
    >
      {circuitSvg}

      {/* Bottom-left subtle polygon accents + Bottom-right sweeping Egyptian Flag wave */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 750"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full z-0"
      >
        <defs>
          <clipPath id="egyptWaveDiagonal">
            <path d="M1200,456 C1050,520 910,620 728,750 L1200,750 Z" />
          </clipPath>
        </defs>
        <g fill="rgba(56,189,248,0.12)" stroke="rgba(125,211,252,0.22)" strokeWidth="1.5">
          <polygon points="0,750 0,570 130,595" />
          <polygon points="0,750 130,595 220,750" />
          <polygon points="130,595 280,680 220,750" />
        </g>
        <g clipPath="url(#egyptWaveDiagonal)">
          <rect x="700" y="456" width="500" height="118" fill="#ce1126" />
          <rect x="700" y="574" width="500" height="82" fill="#ffffff" />
          <rect x="700" y="656" width="500" height="98" fill="#09090b" />
        </g>
        <path d="M1200,456 C1050,520 910,620 728,750" fill="none" stroke="#f59e0b" strokeWidth="8" />
      </svg>

      {/* Top Centered Wide Gold Metallic Banner */}
      {backTitleAr ? (
        <div className="relative z-10 pt-3 sm:pt-3.5 px-4 flex justify-center">
          <div
            className="px-6 sm:px-10 py-1 rounded-full shadow-md border border-amber-200/90 flex items-center gap-2.5"
            style={{
              background: 'linear-gradient(135deg, #b47a08 0%, #f9e392 26%, #e6aa28 54%, #fde68a 80%, #a16207 100%)'
            }}
          >
            <span className="text-amber-100 drop-shadow text-[10px] sm:text-xs">★</span>
            <span className="text-[10px] sm:text-[13px] font-black text-[#061844] font-display whitespace-nowrap">
              {backTitleAr}
            </span>
            <span className="text-amber-100 drop-shadow text-[10px] sm:text-xs">★</span>
          </div>
        </div>
      ) : (
        <div className="pt-3" />
      )}

      {/* White Square Logo Tiles Row (MOSS, Hekayet Watan, SDG + any extras) */}
      <div className="relative z-10 px-4 sm:px-8 pt-2 flex flex-wrap items-center justify-center gap-3 sm:gap-5">
        {orderedBackLogos.map((logo) => (
          <div
            key={logo.id}
            title={logo.name}
            className={`${backTileClass} rounded-sm bg-white shadow-xl flex items-center justify-center shrink-0`}
          >
            <SafeImage src={logo.logo_url} alt={logo.name} className="w-full h-full object-contain" />
          </div>
        ))}
      </div>

      {/* Centered Founder Block */}
      <div className="relative z-10 text-center px-4 py-1">
        {founderLabelAr && (
          <p className="text-sm sm:text-lg font-black text-amber-400 font-display leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]">
            {founderLabelAr}
          </p>
        )}
        {founderNameAr && (
          <p className="text-base sm:text-2xl font-black text-white font-display leading-tight mt-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
            {founderNameAr}
          </p>
        )}
      </div>

      {/* Bottom Area: Gold Slogan Pill (bottom-left) + Card ID */}
      <div className="relative z-10 h-14 sm:h-16 flex items-center justify-end px-4 sm:px-8 pb-3">
        {backSloganAr && (
          <div
            className="px-6 sm:px-10 py-1 rounded-full shadow-lg border border-amber-200/90 mr-auto sm:ml-6"
            style={{
              background: 'linear-gradient(135deg, #b47a08 0%, #f9e392 26%, #e6aa28 54%, #fde68a 80%, #a16207 100%)'
            }}
          >
            <span className="text-[9.5px] sm:text-[12px] font-black text-[#061844] font-display whitespace-nowrap">
              {backSloganAr}
            </span>
          </div>
        )}

        {showStamp && stampPosition === 'back_left' && (
          <div className="absolute left-4 bottom-8 z-10 w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white p-0.5 border-2 border-amber-300 shadow-lg overflow-hidden flex items-center justify-center">
            <SafeImage src={stampUrl} alt="الختم الرسمي" className="w-full h-full object-contain rounded-full" />
          </div>
        )}

        <span className="absolute left-3 bottom-2 z-10 text-[7.5px] sm:text-[9px] font-mono-num text-cyan-200/90" dir="ltr">
          {member.card_number}
        </span>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div ref={printRef} className="print-area flex flex-col items-center gap-4">
        <div className="w-full flex justify-center print:hidden">{side === 'front' ? FrontCard : BackCard}</div>
        <div className="hidden print:flex flex-col items-center gap-6">
          {FrontCard}
          {BackCard}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 no-print">
        <button
          type="button"
          onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>{side === 'front' ? 'عرض الوجه الخلفي' : 'عرض الوجه الأمامي'}</span>
        </button>

        {allowDownload && (
          <>
            <button
              type="button"
              disabled={exporting}
              onClick={exportCardPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition-colors disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exporting ? 'جارٍ التجهيز...' : 'تحميل للطباعة PDF (مقاس ID)'}</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => exportCardPng(side)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'جارٍ التصدير...' : 'تحميل صورة PNG'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة مباشرة</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
