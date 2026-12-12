import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Printer,
  QrCode
} from 'lucide-react';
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

function getFrontSealPriority(logo: CardLogo): number {
  const n = logo.name || '';
  if (n.includes('حكاية وطن') || logo.logo_url.includes('1790438684231')) return 1;
  if (n.includes('التضامن') || logo.logo_url.includes('1792797530698')) return 2;
  return 10 + (logo.sort_order || 0);
}

function getBackLogoPriority(logo: CardLogo): number {
  const n = logo.name || '';
  if (n.includes('التضامن') || logo.logo_url.includes('1792797530698')) return 1;
  if (n.includes('حكاية وطن') || logo.logo_url.includes('1790438684231')) return 2;
  if (n.includes('جيل رقمي آمن') || logo.logo_url.includes('1789831319399')) return 3;
  return 10 + (logo.sort_order || 0);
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

function drawCyberBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  baseBg: string,
  accent: string,
  side: 'front' | 'back'
) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, baseBg || '#031742');
  grad.addColorStop(0.48, '#062b72');
  grad.addColorStop(1, '#021030');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const centerGlow = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, 520);
  centerGlow.addColorStop(0, 'rgba(29, 78, 216, 0.22)');
  centerGlow.addColorStop(1, 'rgba(2, 16, 48, 0)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, W, H);

  if (side === 'front') {
    const leftGlow = ctx.createRadialGradient(W * 0.126, H * 0.468, 22, W * 0.126, H * 0.468, 210);
    leftGlow.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
    leftGlow.addColorStop(1, 'rgba(3, 18, 56, 0)');
    ctx.fillStyle = leftGlow;
    ctx.fillRect(0, 0, W, H);
  } else {
    const midGlow = ctx.createRadialGradient(W * 0.48, H * 0.38, 30, W * 0.48, H * 0.38, 420);
    midGlow.addColorStop(0, 'rgba(30, 64, 175, 0.22)');
    midGlow.addColorStop(1, 'rgba(2, 16, 48, 0)');
    ctx.fillStyle = midGlow;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(96, 195, 245, 0.28)';
  ctx.lineWidth = 1.6;
  const traces: [number, number][][] =
    side === 'front'
      ? [
          [[0, 286], [92, 286], [92, 566], [152, 624]],
          [[0, 622], [92, 622], [148, 670], [286, 670]],
          [[W, 276], [W - 60, 276]],
          [[W, 566], [W - 110, 566]],
          [[W, 594], [W - 86, 594], [W - 86, 640], [922, 640]]
        ]
      : [
          [[0, 260], [74, 260], [114, 300], [114, 418]],
          [[0, 564], [58, 564], [88, 596], [88, 680]],
          [[W, 250], [W - 88, 250], [W - 134, 296], [W - 134, 410]],
          [[W - 104, 520], [W - 104, 310], [W - 72, 278], [W, 278]]
        ];

  for (const trace of traces) {
    ctx.beginPath();
    trace.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
    const last = trace[trace.length - 1];
    if (last[0] > 4 && last[0] < W - 4) {
      ctx.fillStyle = accent || '#38bdf8';
      ctx.beginPath();
      ctx.arc(last[0], last[1], 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const stars: [number, number, number][] =
    side === 'front'
      ? [
          [226, 240, 1.8],
          [86, 520, 2.2],
          [454, 708, 1.6],
          [922, 636, 3.6],
          [1140, 240, 1.4],
          [1045, 706, 1.5]
        ]
      : [
          [758, 214, 1.9],
          [910, 476, 1.9],
          [450, 712, 1.8],
          [214, 206, 1.5],
          [1048, 286, 1.6]
        ];
  ctx.fillStyle = 'rgba(224, 242, 254, 0.58)';
  for (const [sx, sy, sr] of stars) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGoldRibbon(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, showStars = true) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;

  const gold = ctx.createLinearGradient(x, y, x + w, y);
  gold.addColorStop(0, '#bc7a20');
  gold.addColorStop(0.14, '#e5b342');
  gold.addColorStop(0.28, '#fae37b');
  gold.addColorStop(0.52, '#f2ca38');
  gold.addColorStop(0.74, '#f9e176');
  gold.addColorStop(0.88, '#dd9f2f');
  gold.addColorStop(1, '#b67118');

  drawRoundedRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = gold;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.stroke();

  drawRoundedRect(ctx, x + 3, y + 3, w - 6, h - 6, (h - 6) / 2);
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.28)';
  ctx.stroke();

  ctx.fillStyle = '#06142e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.font = `800 ${Math.round(h * 0.54)}px Cairo, sans-serif`;
  ctx.fillText(label, x + w / 2, y + h / 2 + 1, w - (showStars ? 104 : 56));

  if (showStars) {
    ctx.fillStyle = '#fef6c4';
    ctx.strokeStyle = '#6f4209';
    ctx.lineWidth = 1.5;
    drawStar(ctx, x + 30, y + h / 2, 5, h * 0.26, h * 0.11);
    ctx.stroke();
    drawStar(ctx, x + w - 30, y + h / 2, 5, h * 0.26, h * 0.11);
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
  const [viewMode, setViewMode] = useState<'both' | 'front' | 'back'>('both');
  const [exporting, setExporting] = useState(false);
  const [autoQrDataUrl, setAutoQrDataUrl] = useState('');
  const printRef = useRef<HTMLDivElement>(null);
  const svgUid = useId().replace(/:/g, '');
  const headerGradId = `sdgHeaderBandFill-${svgUid}`;
  const egyptWaveClipId = `egyptWaveBackClip-${svgUid}`;

  const verifyCode = member.member_number || member.card_number || '';
  const verifyPath = verifyCode ? `/verify?card=${encodeURIComponent(verifyCode)}` : '/verify';

  useEffect(() => {
    if (qrDataUrl) {
      setAutoQrDataUrl('');
      return;
    }
    let cancelled = false;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const targetUrl = `${origin}${verifyPath}`;
    import('qrcode')
      .then((m) => m.default.toDataURL(targetUrl, { width: 220, margin: 1 }))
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
    .sort((a, b) => getBackLogoPriority(a) - getBackLogoPriority(b) || a.sort_order - b.sort_order);

  const accent = design.accent_color || '#38BDF8';
  const frontBg = design.front_bg || '#031742';
  const backBg = design.back_bg || '#031742';
  const textColor = design.text_color || '#FFFFFF';

  const pickText = (val: string | null | undefined, fallback: string): string =>
    val !== undefined && val !== null ? val.trim() : fallback;

  const headerTitleAr = pickText(design.header_title_ar, 'جيل رقمي آمن');
  const headerTitleEn = pickText(design.header_title_en, 'SAFE DIGITAL GENERATION');
  const headerSubtitleAr = pickText(design.header_subtitle_ar, 'معا لمستقبل رقمي آمن');
  const cardBadgeAr = pickText(design.card_badge_ar, 'كارنيه عضوية');
  const sideSloganAr = pickText(design.side_slogan_ar, 'جيل واع .. مجتمع أكثر أماناً');
  const verifyBadgeAr = pickText(design.verify_badge_ar, 'تحقق من صحة الكارنيه');
  const vpTitleAr = pickText(design.vp_title_ar, 'نائب رئيس المبادرة');
  const vpNamesRaw =
    design.vp_names_ar !== undefined && design.vp_names_ar !== null
      ? design.vp_names_ar
      : 'أ. أحمد نصار\nأ. أماني عبد الفتاح\nد. داليا نصار';
  const vpNamesLines = vpNamesRaw
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const showVpBox = Boolean(vpTitleAr || vpNamesLines.length > 0);
  const presidentTitleAr = pickText(design.president_title_ar, 'رئيس المبادرة');
  const presidentNameAr = pickText(design.president_name_ar, 'أ. معاذ الشرقاوي');
  const presidentSignatureUrl = design.president_signature_url?.trim() || '';
  const presidentSignatureText = design.president_signature_text?.trim() || '';
  const showPresidentBox = Boolean(
    presidentTitleAr || presidentNameAr || presidentSignatureUrl || presidentSignatureText
  );
  const founderTitleAr = pickText(design.founder_title_ar, 'مؤسس المبادرة');
  const founderNameAr = pickText(design.founder_name_ar, 'م / معاذ محمود الشرقاوي');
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

  const centerFrontLogo =
    frontLogos.find((l) => l.name.trim() === 'شعار مبادرة جيل رقمي آمن') ||
    frontLogos.find((l) => l.id === 1) ||
    frontLogos.find((l) => l.logo_url.includes('1789831319399')) ||
    null;
  const centerInitiativeLogo = centerFrontLogo?.logo_url || '';
  const displaySealLogos = frontLogos
    .filter((l) => l.id !== centerFrontLogo?.id)
    .sort((a, b) => getFrontSealPriority(a) - getFrontSealPriority(b) || a.sort_order - b.sort_order);
  const displayBackLogos = backLogosRaw;

  const formattedPosition =
    member.position_title && member.governorate && member.position_title.includes('محافظة') && !member.position_title.includes(member.governorate)
      ? `${member.position_title} — ${member.governorate}`
      : member.position_title || 'عضو';

  const isPresidentMember =
    Boolean(member.position_title?.includes('رئيس المبادرة')) && !Boolean(member.position_title?.includes('نائب'));
  const hasExpiryDate = Boolean(member.expiry_date && member.expiry_date !== 'permanent' && member.expiry_date !== 'none');

  const memberRows: { label: string; value: string; mono: boolean; emphasis?: 'lg' | 'md' }[] = [
    { label: 'الاسم:', value: member.full_name, mono: false },
    { label: 'رقم العضوية:', value: member.member_number || member.card_number, mono: true, emphasis: 'lg' },
    {
      label: 'اللجنة:',
      value: member.committee_name || (isPresidentMember ? 'القيادة العليا' : 'عام'),
      mono: false
    },
    { label: 'المنصب:', value: formattedPosition, mono: false },
    { label: 'تاريخ الإصدار:', value: formatCardDate(member.issue_date), mono: true, emphasis: 'md' },
    ...(design.show_expiry && hasExpiryDate
      ? [{ label: 'تاريخ الانتهاء:', value: formatCardDate(member.expiry_date), mono: true }]
      : []),
    ...extraRows.map((r) => ({
      label: r.label ? (r.label.endsWith(':') ? r.label : `${r.label}:`) : 'بيان:',
      value: r.value,
      mono: false
    }))
  ];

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

    drawCyberBackdrop(ctx, W, H, targetSide === 'front' ? frontBg : backBg, accent, targetSide);

    if (targetSide === 'front') {
      // 1. Flat-Top, Downward-Curved White Header Band with Blue Rim + Gold Hairline
      ctx.save();
      const headerGrad = ctx.createLinearGradient(0, 80, 0, 214);
      headerGrad.addColorStop(0, '#fbfcfd');
      headerGrad.addColorStop(0.6, '#ffffff');
      headerGrad.addColorStop(1, '#f0f4f8');

      ctx.beginPath();
      ctx.moveTo(0, 81);
      ctx.lineTo(W, 81);
      ctx.lineTo(W, 187);
      ctx.bezierCurveTo(W * 0.72, 219, W * 0.28, 219, 0, 187);
      ctx.closePath();
      ctx.fillStyle = headerGrad;
      ctx.fill();

      // Subtle royal-blue bevel directly below curved white bottom
      ctx.beginPath();
      ctx.moveTo(0, 188);
      ctx.bezierCurveTo(W * 0.28, 220, W * 0.72, 220, W, 188);
      ctx.lineWidth = 6.5;
      ctx.strokeStyle = '#1b6dc1';
      ctx.stroke();

      // Thin metallic gold hairline underneath the bevel
      ctx.beginPath();
      ctx.moveTo(0, 195);
      ctx.bezierCurveTo(W * 0.28, 227, W * 0.72, 227, W, 195);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#d9ae44';
      ctx.stroke();
      ctx.restore();

      let exportQrUrl = effectiveQrDataUrl;
      if (!exportQrUrl) {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const QRCodeMod = (await import('qrcode')).default;
        exportQrUrl = await QRCodeMod.toDataURL(`${origin}${verifyPath}`, { width: 240, margin: 1 }).catch(() => '');
      }

      const [sdgImg, avatarImg, qrImg, sigImg, stampImg, ...sealImgs] = await Promise.all([
        loadImg(centerInitiativeLogo),
        loadImg(member.avatar_url || ''),
        loadImg(exportQrUrl),
        loadImg(presidentSignatureUrl),
        loadImg(showStamp ? stampUrl : ''),
        ...displaySealLogos.map((l) => loadImg(l.logo_url))
      ]);

      // Header Right Zone: Institutional Partner Seals (حكاية وطن far right, وزارة التضامن next to it)
      const sealCount = displaySealLogos.length;
      const sealSize = sealCount <= 2 ? 96 : sealCount === 3 ? 74 : 56;
      const sealGap = sealCount <= 2 ? 16 : 10;
      sealImgs.forEach((img, idx) => {
        const logoMeta = displaySealLogos[idx];
        const sizeScale = Math.min(1.06, Math.max(0.86, (logoMeta?.width_px || 42) / 42));
        const dSize = Math.round(sealSize * sizeScale);
        const sx = W - 48 - dSize - idx * (sealSize + sealGap);
        const sy = 90 + Math.round((98 - dSize) / 2);
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx + dSize / 2, sy + dSize / 2, dSize / 2, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#cbd5e1';
        ctx.stroke();
        ctx.clip();
        if (img) drawImageContain(ctx, img, sx + 4, sy + 4, dSize - 8, dSize - 8);
        ctx.restore();
      });

      // Header Center Zone: Warm Soft Metallic Gold Bilingual Title + Deep Charcoal Subtitle
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const titleCenterX = W / 2;

      if (headerTitleAr) {
        const titleGold = ctx.createLinearGradient(titleCenterX - 150, 96, titleCenterX + 150, 146);
        titleGold.addColorStop(0, '#c29e3b');
        titleGold.addColorStop(0.5, '#d6b65a');
        titleGold.addColorStop(1, '#aa8423');
        ctx.direction = 'rtl';
        ctx.fillStyle = titleGold;
        ctx.font = '800 44px Cairo, sans-serif';
        ctx.fillText(headerTitleAr, titleCenterX, 121, 410);
      }
      if (headerTitleEn) {
        ctx.direction = 'ltr';
        ctx.fillStyle = '#bd9731';
        ctx.font = '800 19px Cairo, sans-serif';
        ctx.fillText(headerTitleEn, titleCenterX, 160, 410);
      }
      if (headerSubtitleAr) {
        ctx.direction = 'rtl';
        ctx.fillStyle = '#071633';
        ctx.font = '800 17px Cairo, sans-serif';
        ctx.fillText(headerSubtitleAr, titleCenterX, 189, 410);
      }
      ctx.restore();

      // Header Left Zone: Initiative Circular Emblem
      if (sdgImg) {
        const lx = 87;
        const ly = 139;
        const lr = 48;
        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#38bdf8';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, sdgImg, lx - lr + 5, ly - lr + 5, (lr - 5) * 2, (lr - 5) * 2);
        ctx.restore();
      }

      // 2. Centered Gold Membership Ribbon ("كارنيه عضوية") tucked right beneath wave apex
      if (cardBadgeAr) {
        drawGoldRibbon(ctx, 378, 217, 444, 49, cardBadgeAr, true);
      }

      // 3. RIGHT COLUMN (RTL Start): Portrait (elevated) -> President Box -> QR -> Verify Pill
      const px = 944;
      const py = 241;
      const pw = 197;
      const ph = 175;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      drawRoundedRect(ctx, px, py, pw, ph, 18);
      ctx.fillStyle = '#f2f5f8';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#e5ebf2';
      ctx.stroke();
      ctx.clip();
      if (avatarImg) {
        drawImageCover(ctx, avatarImg, px, py, pw, ph);
      } else {
        ctx.fillStyle = '#eef2f6';
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = '#9aa5b1';
        ctx.beginPath();
        ctx.arc(px + pw / 2, py + ph * 0.36, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px + pw / 2, py + ph * 0.9, 56, Math.PI, 0, false);
        ctx.fill();
        ctx.fillStyle = '#e6dec9';
        ctx.font = '800 18px Cairo, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.fillText('صورة العضو', px + pw / 2, py + ph - 22);
      }
      ctx.restore();

      const presBoxX = 928;
      const presBoxY = 420;
      const presBoxW = 230;
      const presBoxH = 104;
      if (showPresidentBox) {
        ctx.save();
        drawRoundedRect(ctx, presBoxX, presBoxY, presBoxW, presBoxH, 14);
        ctx.fillStyle = '#f5f7f9';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#d7b65a';
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        if (presidentTitleAr) {
          ctx.fillStyle = '#041432';
          ctx.font = '800 18px Cairo, sans-serif';
          ctx.fillText(`${presidentTitleAr} /`, presBoxX + presBoxW / 2, presBoxY + 34, presBoxW - 18);
        }
        if (presidentNameAr) {
          ctx.fillStyle = '#041432';
          ctx.font = '800 20px Cairo, sans-serif';
          ctx.fillText(presidentNameAr, presBoxX + presBoxW / 2, presBoxY + 64, presBoxW - 16);
        }
        if (sigImg) {
          drawImageContain(ctx, sigImg, presBoxX + 40, presBoxY + 72, presBoxW - 80, 26);
        } else {
          ctx.beginPath();
          ctx.moveTo(presBoxX + 42, presBoxY + 84);
          ctx.bezierCurveTo(presBoxX + 94, presBoxY + 78, presBoxX + 148, presBoxY + 85, presBoxX + presBoxW - 40, presBoxY + 79);
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#247f9e';
          ctx.stroke();
        }
        ctx.restore();
      }

      if (showStamp && stampImg && stampPosition === 'over_signature') {
        const scxRight = 958;
        const scyRight = 420;
        const sRad = 48;
        ctx.save();
        ctx.translate(scxRight, scyRight);
        ctx.rotate(-0.15);
        ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, sRad, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(30, 58, 138, 0.45)';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, stampImg, -sRad + 3, -sRad + 3, (sRad - 3) * 2, (sRad - 3) * 2);
        ctx.restore();
      }

      const qSize = 118;
      const qx = presBoxX + (presBoxW - qSize) / 2;
      const qy = 528;
      ctx.save();
      drawRoundedRect(ctx, qx, qy, qSize, qSize, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if (qrImg) {
        ctx.drawImage(qrImg, qx + 8, qy + 8, qSize - 16, qSize - 16);
      }
      ctx.restore();

      if (verifyBadgeAr) {
        const vbx = 926;
        const vby = 650;
        const vbw = 232;
        const vbh = 40;
        ctx.save();
        drawRoundedRect(ctx, vbx, vby, vbw, vbh, vbh / 2);
        ctx.fillStyle = '#061c46';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.9)';
        ctx.stroke();

        // Gold circular check mark on the left end of pill
        ctx.beginPath();
        ctx.arc(vbx + 22, vby + vbh / 2, 12, 0, Math.PI * 2);
        ctx.fillStyle = '#dfb547';
        ctx.fill();
        ctx.fillStyle = '#041432';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 14px sans-serif';
        ctx.fillText('✓', vbx + 22, vby + vbh / 2 + 1);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.direction = 'rtl';
        ctx.font = '800 15px Cairo, sans-serif';
        ctx.fillText(`✓ ${verifyBadgeAr}`, vbx + vbw / 2 + 12, vby + vbh / 2 + 1, vbw - 52);
        ctx.restore();
      }

      // 4. CENTER COLUMN: Stacked Split-Pill Info Rows (emphasis tall rows matching reference) + VP Box
      const rowLeft = 288;
      const rowRight = 892;
      const rowW = rowRight - rowLeft;
      const tagW = 198;
      const totalRows = memberRows.length;
      const startY = 277;
      const gap = 5;
      const maxStackH = showVpBox ? 275 : 418;

      const useReferenceProportions = showVpBox && totalRows <= 6;
      const computedHeights = memberRows.map((row) => {
        if (!useReferenceProportions) {
          return Math.min(42, Math.max(22, Math.floor((maxStackH - gap * Math.max(0, totalRows - 1)) / Math.max(1, totalRows))));
        }
        if (totalRows === 5) {
          if (row.emphasis === 'lg') return 78;
          if (row.emphasis === 'md') return 62;
          return 38;
        }
        // 6 rows (e.g. if national ID or expiry is displayed)
        if (row.emphasis === 'lg') return 58;
        if (row.emphasis === 'md') return 48;
        return 35;
      });

      const rawTotal = computedHeights.reduce((a, b) => a + b, 0) + gap * Math.max(0, totalRows - 1);
      const scaleY = rawTotal > maxStackH ? maxStackH / rawTotal : 1;

      let cursorY = startY;
      memberRows.forEach((row, idx) => {
        const rowH = Math.round(computedHeights[idx] * scaleY);
        const ry = cursorY;
        cursorY += rowH + gap;
        const cornerR = Math.min(20, rowH / 2);

        ctx.save();
        const barGrad = ctx.createLinearGradient(rowLeft, ry, rowRight, ry);
        barGrad.addColorStop(0, '#f5f7fa');
        barGrad.addColorStop(0.5, '#ffffff');
        barGrad.addColorStop(1, '#eef2f6');
        drawRoundedRect(ctx, rowLeft, ry, rowW, rowH, cornerR);
        ctx.fillStyle = barGrad;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.stroke();

        // Dark-navy right label cap with crisp inner curve
        const tagX = rowRight - tagW;
        const tagGrad = ctx.createLinearGradient(tagX, ry, rowRight, ry);
        tagGrad.addColorStop(0, '#07317a');
        tagGrad.addColorStop(0.55, '#052562');
        tagGrad.addColorStop(1, '#031a4b');
        drawRoundedRect(ctx, tagX, ry, tagW, rowH, cornerR);
        ctx.fillStyle = tagGrad;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(191, 219, 254, 0.42)';
        ctx.stroke();

        // Subtle crisp white circular bullet on far right of cap
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(rowRight - 22, ry + rowH / 2, Math.min(6, Math.max(4, rowH * 0.14)), 0, Math.PI * 2);
        ctx.fill();

        // Bold white RTL label
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        const lblFontSize = Math.max(12, Math.min(20, rowH >= 54 ? 20 : Math.round(rowH * 0.48)));
        ctx.font = `800 ${lblFontSize}px Cairo, sans-serif`;
        ctx.fillText(row.label, rowRight - 36, ry + rowH / 2 + 1, tagW - 44);

        // Bold dark-navy centered value
        ctx.fillStyle = '#041432';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = row.mono ? 'ltr' : 'rtl';
        const fontSize = Math.max(13, Math.min(22, rowH >= 54 ? 21 : Math.round(rowH * 0.54)));
        ctx.font = row.mono ? `800 ${fontSize}px "IBM Plex Mono", Cairo, monospace` : `800 ${fontSize}px Cairo, sans-serif`;
        const valCenterX = rowLeft + (rowW - tagW) / 2;
        ctx.fillText(row.value || '—', valCenterX, ry + rowH / 2 + 1, rowW - tagW - 26);
        ctx.restore();
      });

      if (showVpBox) {
        const vpY = 560;
        const vpH = 146;
        ctx.save();
        drawRoundedRect(ctx, rowLeft, vpY, rowW, vpH, 20);
        ctx.fillStyle = '#f2f5f8';
        ctx.fill();

        if (vpTitleAr) {
          const vpHeaderW = 278;
          const vpHeaderH = 34;
          const vpHeaderX = rowLeft + (rowW - vpHeaderW) / 2;
          const vpHeaderY = vpY + 12;
          const vpHeaderGrad = ctx.createLinearGradient(vpHeaderX, vpHeaderY, vpHeaderX + vpHeaderW, vpHeaderY);
          vpHeaderGrad.addColorStop(0, '#07317a');
          vpHeaderGrad.addColorStop(0.5, '#04225b');
          vpHeaderGrad.addColorStop(1, '#021742');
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
        ctx.fillStyle = '#041432';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        if (vpList.length > 0 && vpList.length <= 3) {
          const colW = rowW / vpList.length;
          ctx.font = `800 ${vpList.length <= 2 ? 22 : 20}px Cairo, sans-serif`;
          vpList.forEach((name, idx) => {
            const itemCenterX = rowRight - colW * (idx + 0.5);
            ctx.fillText(name, itemCenterX, vpY + (vpTitleAr ? 94 : 72), colW - 20);
            if (idx < vpList.length - 1) {
              ctx.fillStyle = '#d1d8e0';
              ctx.fillRect(rowRight - colW * (idx + 1), vpY + 66, 1.8, 54);
              ctx.fillStyle = '#041432';
            }
          });
        } else if (vpList.length > 3) {
          const half = Math.ceil(vpList.length / 2);
          ctx.font = '800 17px Cairo, sans-serif';
          vpList.forEach((name, idx) => {
            const colIdx = Math.floor(idx / half);
            const rowIdx = idx % half;
            const xPos = colIdx === 0 ? rowLeft + rowW * 0.72 : rowLeft + rowW * 0.28;
            ctx.fillText(name, xPos, vpY + 68 + rowIdx * 26, rowW * 0.44);
          });
        }
        ctx.restore();
      }

      // 5. LEFT COLUMN (RTL End): Luminous Cyan-Halo Initiative Emblem + Warm Pale-Gold Slogan
      ctx.save();
      const lcx = 152;
      if (showStamp && stampImg && stampPosition === 'right_center') {
        const stampR = 82;
        const stampCy = 350;
        ctx.save();
        ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
        ctx.shadowBlur = 26;
        ctx.beginPath();
        ctx.arc(lcx, stampCy, stampR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#fbbf24';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, stampImg, lcx - stampR + 4, stampCy - stampR + 4, (stampR - 4) * 2, (stampR - 4) * 2);
        ctx.restore();
      } else if (sdgImg) {
        const emblemR = 78;
        const emblemCy = 350;
        const halo = ctx.createRadialGradient(lcx, emblemCy, emblemR * 0.82, lcx, emblemCy, emblemR + 28);
        halo.addColorStop(0, 'rgba(103, 232, 249, 0.72)');
        halo.addColorStop(0.5, 'rgba(56, 189, 248, 0.34)');
        halo.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(lcx, emblemCy, emblemR + 28, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(lcx, emblemCy, emblemR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#7dd3fc';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, sdgImg, lcx - emblemR + 8, emblemCy - emblemR + 8, (emblemR - 8) * 2, (emblemR - 8) * 2);
        ctx.restore();
      }

      if (sideSloganAr) {
        ctx.fillStyle = '#e8cf82';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
        ctx.shadowBlur = 8;
        ctx.font = '800 21px Cairo, sans-serif';
        ctx.fillText(sideSloganAr, lcx, 462, 254);
        ctx.shadowBlur = 0;
      }

      if (showStamp && stampImg && stampPosition === 'right_bottom') {
        const stampR = 78;
        const stampCy = 588;
        ctx.save();
        ctx.shadowColor = 'rgba(56, 189, 248, 0.5)';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(lcx, stampCy, stampR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#fbbf24';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, stampImg, lcx - stampR + 4, stampCy - stampR + 4, (stampR - 4) * 2, (stampR - 4) * 2);
        ctx.restore();
      }
      ctx.restore();
    } else {
      // BACK SIDE (Matches official back reference image)
      const [backStampImg, ...partnerImgs] = await Promise.all([
        loadImg(showStamp && stampPosition === 'back_left' ? stampUrl : ''),
        ...displayBackLogos.map((l) => loadImg(l.logo_url))
      ]);

      // Bottom-left faceted geometric translucent blue triangles
      ctx.save();
      const facets: { pts: [number, number][]; fill: string }[] = [
        { pts: [[0, H], [0, 620], [102, H]], fill: 'rgba(14, 116, 178, 0.24)' },
        { pts: [[0, 620], [128, 594], [102, H]], fill: 'rgba(56, 189, 248, 0.16)' },
        { pts: [[34, H], [128, 594], [228, H]], fill: 'rgba(56, 189, 248, 0.26)' },
        { pts: [[128, 594], [228, H], [348, H]], fill: 'rgba(2, 132, 199, 0.22)' },
        { pts: [[128, 594], [250, 668], [348, H]], fill: 'rgba(103, 232, 249, 0.15)' }
      ];
      facets.forEach((f) => {
        ctx.beginPath();
        f.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      });
      ctx.restore();

      // Sweeping Egyptian Flag Wave on Bottom-Right with Metallic Gold Border
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(W, 466);
      ctx.bezierCurveTo(W - 135, 514, W - 268, 616, W - 472, H);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = '#ce1126';
      ctx.fillRect(W - 500, 466, 500, 118);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W - 500, 584, 500, 80);
      ctx.fillStyle = '#050507';
      ctx.fillRect(W - 500, 664, 500, 90);
      ctx.restore();

      ctx.save();
      const flagBorderGrad = ctx.createLinearGradient(W - 472, H, W, 466);
      flagBorderGrad.addColorStop(0, '#d99a1e');
      flagBorderGrad.addColorStop(0.5, '#f6c744');
      flagBorderGrad.addColorStop(1, '#e5a824');
      ctx.beginPath();
      ctx.moveTo(W, 466);
      ctx.bezierCurveTo(W - 135, 514, W - 268, 616, W - 472, H);
      ctx.lineWidth = 7;
      ctx.strokeStyle = flagBorderGrad;
      ctx.stroke();
      ctx.restore();

      // Top Gold Ribbon ("شركاء النجاح والشراكات المؤسسية")
      if (backTitleAr) {
        drawGoldRibbon(ctx, 208, 32, 784, 56, backTitleAr, true);
      }

      // Partner Logos inside Crisp White Square Tiles (RTL right-to-left)
      const count = displayBackLogos.length;
      if (count === 3) {
        const sizes = [208, 208, 240]; // RTL: التضامن (right), حكاية وطن (center), جيل رقمي آمن (left)
        const gapX = 56;
        const totalW = sizes[0] + sizes[1] + sizes[2] + gapX * 2;
        let rightCursor = (W + totalW) / 2;
        const midY = 278;

        displayBackLogos.forEach((_, idx) => {
          const s = sizes[idx];
          const tx = rightCursor - s;
          const ty = Math.round(midY - s / 2);
          rightCursor = tx - gapX;

          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(tx, ty, s, s);
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;

          const img = partnerImgs[idx];
          if (img) {
            const pad = idx === 1 ? 8 : Math.round(s * 0.06);
            drawImageContain(ctx, img, tx + pad, ty + pad, s - pad * 2, s - pad * 2);
          }
          ctx.restore();
        });
      } else {
        const maxPerRow = count <= 5 ? count : count <= 12 ? Math.ceil(count / 2) : Math.ceil(count / 3);
        const cols = Math.max(1, maxPerRow);
        const rows = Math.max(1, Math.ceil(count / cols));
        const gapX = count <= 4 ? 54 : count <= 8 ? 24 : 14;
        const gapY = rows === 1 ? 0 : 18;
        const areaW = W - 140;
        const areaH = 260;
        const topCardY = 148;

        const tileSize = Math.min(
          rows === 1 && cols <= 3 ? 215 : rows === 1 ? 170 : 120,
          Math.floor((areaW - (cols - 1) * gapX) / cols),
          Math.floor((areaH - (rows - 1) * gapY) / rows)
        );
        const totalGridH = rows * tileSize + (rows - 1) * gapY;
        const startGridY = topCardY + Math.max(0, Math.floor((areaH - totalGridH) / 2));

        displayBackLogos.forEach((_, idx) => {
          const rowIdx = Math.floor(idx / cols);
          const colIdx = idx % cols;
          const itemsInThisRow = rowIdx < rows - 1 ? cols : count - rowIdx * cols;
          const rowW = itemsInThisRow * tileSize + (itemsInThisRow - 1) * gapX;
          const rowRightX = (W + rowW) / 2;
          const tx = rowRightX - (colIdx + 1) * tileSize - colIdx * gapX;
          const ty = startGridY + rowIdx * (tileSize + gapY);

          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(tx, ty, tileSize, tileSize);
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;

          const img = partnerImgs[idx];
          if (img) {
            const pad = Math.max(8, Math.round(tileSize * 0.08));
            drawImageContain(ctx, img, tx + pad, ty + pad, tileSize - pad * 2, tileSize - pad * 2);
          }
          ctx.restore();
        });
      }

      // Centered Founder Title + Name (clean 2-line centerpiece — no duplicate subtitle line)
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'rtl';

      if (founderTitleAr) {
        const fGrad = ctx.createLinearGradient(W / 2 - 140, 444, W / 2 + 140, 494);
        fGrad.addColorStop(0, '#e0b94a');
        fGrad.addColorStop(0.5, '#f6df85');
        fGrad.addColorStop(1, '#d3a533');
        ctx.fillStyle = fGrad;
        ctx.font = '800 42px Cairo, sans-serif';
        ctx.fillText(founderTitleAr, W / 2, 470, 760);
      }

      if (founderNameAr) {
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 2;
        ctx.font = '800 54px Cairo, sans-serif';
        ctx.fillText(founderNameAr, W / 2, 542, 880);
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      }
      ctx.restore();

      // Bottom Gold Slogan Ribbon (starless, offset left clear of the diagonal Egyptian flag)
      if (backSloganAr) {
        drawGoldRibbon(ctx, 162, 645, 566, 54, backSloganAr, false);
      }

      if (showStamp && backStampImg && stampPosition === 'back_left') {
        const bsx = 96;
        const bsy = 610;
        const bsr = 60;
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.4)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(bsx, bsy, bsr, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fbbf24';
        ctx.stroke();
        ctx.clip();
        drawImageContain(ctx, backStampImg, bsx - bsr + 4, bsy - bsr + 4, (bsr - 4) * 2, (bsr - 4) * 2);
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
      ctx.textAlign = 'left';
      ctx.direction = 'ltr';
      ctx.font = '600 15px "IBM Plex Mono", monospace';
      ctx.fillText(member.card_number, 28, H - 18);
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
    if (exporting) return;
    setExporting(true);
    try {
      const [frontDataUrl, backDataUrl] = await Promise.all([
        renderCardCanvasDataUrl('front'),
        renderCardCanvasDataUrl('back')
      ]);
      if (!frontDataUrl || !backDataUrl) return;

      const cardW = 85.6;
      const cardH = 54;

      const { jsPDF: JsPDFCtor } = await import('jspdf');
      // Single PDF with strictly Page 1 = Front (85.6 x 54 mm) and Page 2 = Back (85.6 x 54 mm)
      const pdf = new JsPDFCtor({
        orientation: 'landscape',
        unit: 'mm',
        format: [cardW, cardH]
      });

      pdf.addImage(frontDataUrl, 'PNG', 0, 0, cardW, cardH, undefined, 'FAST');
      pdf.addPage([cardW, cardH], 'landscape');
      pdf.addImage(backDataUrl, 'PNG', 0, 0, cardW, cardH, undefined, 'FAST');

      const safeFileCode = member.member_number || member.card_number || 'card';
      pdf.save(`SDG-ID-Card-${safeFileCode}.pdf`);
      trackEvent('card_pdf_download', { member_number: member.member_number, card_number: member.card_number });
    } finally {
      setExporting(false);
    }
  };

  const frontCircuitSvg = (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 750"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
    >
      <g stroke={accent} strokeWidth="1.6" fill="none">
        <path d="M0 286 H92 V566 L152 624" />
        <path d="M0 622 H92 L148 670 H286" />
        <path d="M1200 276 H1140" />
        <path d="M1200 566 H1090" />
        <path d="M1200 594 H1114 V640 H922" />
      </g>
      <g fill={accent}>
        <circle cx="152" cy="624" r="4.5" />
        <circle cx="286" cy="670" r="4.2" />
        <circle cx="922" cy="640" r="4.5" />
      </g>
      <g fill="#e0f2fe" opacity="0.6">
        <circle cx="226" cy="240" r="2" />
        <circle cx="86" cy="520" r="2.2" />
        <circle cx="454" cy="708" r="1.8" />
      </g>
    </svg>
  );

  const backCircuitSvg = (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 750"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
    >
      <g stroke={accent} strokeWidth="1.6" fill="none">
        <path d="M0 260 H74 L114 300 V418" />
        <path d="M0 564 H58 L88 596 V680" />
        <path d="M1200 250 H1112 L1066 296 V410" />
        <path d="M1096 520 V310 L1128 278 H1200" />
      </g>
      <g fill={accent}>
        <circle cx="114" cy="418" r="4.5" />
        <circle cx="1066" cy="410" r="4.5" />
      </g>
      <g fill="#e0f2fe" opacity="0.6">
        <circle cx="758" cy="214" r="2" />
        <circle cx="910" cy="476" r="2" />
        <circle cx="450" cy="712" r="1.8" />
      </g>
    </svg>
  );

  const ribbonStarSvg = (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0">
      <polygon
        points="12,2 15.1,8.3 22,9.3 17,14.2 18.2,21 12,17.8 5.8,21 7,14.2 2,9.3 8.9,8.3"
        fill="#fef6c4"
        stroke="#6f4209"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );

  const compactRows = memberRows.length > 6;
  const goldRibbonBg =
    'linear-gradient(90deg, #bc7a20 0%, #e5b342 14%, #fae37b 28%, #f2ca38 52%, #f9e176 74%, #dd9f2f 88%, #b67118 100%)';

  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => {
    setAvatarFailed(false);
  }, [member.avatar_url]);

  const FrontCard = (
    <div
      dir="rtl"
      style={{
        background: `radial-gradient(circle at 12.6% 46.8%, rgba(56,189,248,0.24) 0%, transparent 32%), radial-gradient(circle at 50% 50%, rgba(29,78,216,0.22) 0%, transparent 64%), linear-gradient(135deg, ${frontBg} 0%, #062b72 48%, #021030 100%)`,
        color: textColor
      }}
      className="print-id-card relative w-full max-w-[560px] aspect-[16/10] min-h-[330px] rounded-xl overflow-hidden shadow-xl border border-white/15 select-none flex flex-col"
    >
      {frontCircuitSvg}

      {/* Top Deep Navy Margin + Flat-Top Downward-Curved White Header Band */}
      <div className="relative z-10 shrink-0 pt-[9.5%]">
        <div className="relative px-3.5 sm:px-5 pt-1 pb-2.5 sm:pb-3">
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 144"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            <defs>
              <linearGradient id={headerGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fbfcfd" />
                <stop offset="60%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#f0f4f8" />
              </linearGradient>
            </defs>
            <path d="M0,0 L1200,0 L1200,104 C870,136 330,136 0,104 Z" fill={`url(#${headerGradId})`} />
            <path d="M0,105 C330,137 870,137 1200,105" fill="none" stroke="#1b6dc1" strokeWidth="6.5" />
            <path d="M0,112 C330,144 870,144 1200,112" fill="none" stroke="#d9ae44" strokeWidth="3" />
          </svg>

          <div className="relative z-10 grid grid-cols-12 items-center gap-1 text-slate-900">
            {/* Header Right Zone: حكاية وطن (far right) + وزارة التضامن الاجتماعي */}
            <div className="col-span-3 flex items-center justify-start gap-1.5 flex-wrap">
              {displaySealLogos.map((logo) => {
                const scale = Math.min(1.06, Math.max(0.86, (logo.width_px || 42) / 42));
                const basePx =
                  displaySealLogos.length > 4 ? 22 : displaySealLogos.length > 2 ? 30 : 40;
                const pxSize = Math.round(basePx * scale);
                return (
                  <div
                    key={logo.id}
                    title={logo.name}
                    style={{ width: `${pxSize}px`, height: `${pxSize}px` }}
                    className="rounded-full bg-white p-0.5 shadow-sm border border-slate-300 overflow-hidden flex items-center justify-center shrink-0"
                  >
                    <SafeImage src={logo.logo_url} alt={logo.name} className="w-full h-full object-contain rounded-full" />
                  </div>
                );
              })}
            </div>

            {/* Header Center Zone: Warm Metallic Gold Bilingual Title + Dark Subtitle */}
            <div className="col-span-6 text-center min-w-0 leading-none">
              {headerTitleAr && (
                <p
                  className="text-[15px] sm:text-[20px] font-black font-display leading-tight bg-clip-text text-transparent"
                  style={{
                    backgroundImage: 'linear-gradient(180deg, #d8ba60 0%, #c29c37 58%, #9f7a1d 100%)'
                  }}
                >
                  {headerTitleAr}
                </p>
              )}
              {headerTitleEn && (
                <p className="text-[6.5px] sm:text-[8.5px] font-extrabold tracking-tight text-[#bd9731] uppercase mt-0.5" dir="ltr">
                  {headerTitleEn}
                </p>
              )}
              {headerSubtitleAr && (
                <p className="text-[7px] sm:text-[8.5px] font-extrabold text-[#071633] leading-tight mt-0.5">
                  {headerSubtitleAr}
                </p>
              )}
            </div>

            {/* Header Left Zone: Initiative Circular Emblem */}
            <div className="col-span-3 flex items-center justify-end">
              {centerInitiativeLogo && (
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white shadow-sm border border-sky-400 p-0.5 shrink-0 overflow-hidden flex items-center justify-center">
                  <SafeImage src={centerInitiativeLogo} alt={headerTitleAr || 'شعار المبادرة'} className="w-full h-full object-contain rounded-full" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Centered Gold Membership Ribbon ("كارنيه عضوية") */}
      {cardBadgeAr ? (
        <div className="relative z-20 flex justify-center -mt-1 mb-1">
          <div
            className="w-[37%] min-w-[156px] px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full shadow-md border border-white flex items-center justify-between gap-1.5"
            style={{ background: goldRibbonBg }}
          >
            {ribbonStarSvg}
            <span className="text-[9.5px] sm:text-[12px] font-black text-[#06142e] font-display whitespace-nowrap">
              {cardBadgeAr}
            </span>
            {ribbonStarSvg}
          </div>
        </div>
      ) : (
        <div className="mb-1" />
      )}

      {/* Main 3-Column Body */}
      <div className="relative z-10 flex-1 px-2.5 sm:px-3.5 pb-2.5 grid grid-cols-[21.5%_1fr_21.5%] gap-2 items-stretch">
        {/* RIGHT COLUMN: Elevated Portrait -> President Box -> QR -> Verify Pill */}
        <div className="flex flex-col items-center justify-between gap-1 -mt-3 sm:-mt-4">
          <div className="relative w-full flex flex-col items-center gap-1">
            <div className="relative w-[86%] max-w-[92px] aspect-[1.12/1] rounded-xl overflow-hidden bg-[#eef2f6] border border-[#e5ebf2] shadow-md">
              {member.avatar_url && !avatarFailed ? (
                <img
                  src={member.avatar_url}
                  alt={member.full_name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-[#eef2f6] relative flex items-end justify-center overflow-hidden">
                  <svg aria-hidden="true" viewBox="0 0 120 108" className="w-full h-full">
                    <circle cx="60" cy="39" r="19" fill="#9aa5b1" />
                    <path d="M24,99 A36,36 0 0 1 96,99 Z" fill="#9aa5b1" />
                  </svg>
                  <span className="absolute bottom-1.5 inset-x-0 text-center text-[7px] sm:text-[8.5px] font-extrabold text-[#e6dec9] leading-none">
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
              <div className="w-full rounded-lg bg-[#f5f7f9] border-[1.5px] border-[#d7b65a] shadow-sm px-1.5 py-1 text-center leading-tight">
                {presidentTitleAr && (
                  <p className="text-[6.5px] sm:text-[8px] font-extrabold text-[#041432]">{presidentTitleAr} /</p>
                )}
                {presidentNameAr && (
                  <p className="text-[7px] sm:text-[8.8px] font-black text-[#041432] truncate">{presidentNameAr}</p>
                )}
                {presidentSignatureUrl ? (
                  <img src={presidentSignatureUrl} alt="إمضاء رئيس المبادرة" className="h-3 sm:h-3.5 mx-auto object-contain mt-0.5" />
                ) : (
                  <svg viewBox="0 0 80 8" className="w-11 sm:w-14 h-1.5 mx-auto text-[#247f9e] mt-0.5">
                    <path d="M4,5 Q30,2 50,5 T76,3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                )}
              </div>
            )}

            {showStamp && stampPosition === 'over_signature' && (
              <div className="pointer-events-none absolute -left-1 top-[42%] z-20 w-11 h-11 sm:w-[54px] sm:h-[54px] rounded-full bg-white/95 p-0.5 border border-blue-900/40 shadow-md -rotate-12 overflow-hidden flex items-center justify-center">
                <SafeImage src={stampUrl} alt="الختم الرسمي" className="w-full h-full object-contain rounded-full" />
              </div>
            )}
          </div>

          <a
            href={verifyPath}
            target="_blank"
            rel="noopener noreferrer"
            title="فتح صفحة التحقق الرقمي"
            className="bg-white p-1 rounded-lg shadow transition-transform hover:scale-105"
          >
            {effectiveQrDataUrl ? (
              <img src={effectiveQrDataUrl} alt="QR Verification" className="w-10 h-10 sm:w-[46px] sm:h-[46px] object-contain" />
            ) : (
              <div className="w-10 h-10 sm:w-[46px] sm:h-[46px] flex items-center justify-center text-slate-500">
                <QrCode className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
            )}
          </a>

          {verifyBadgeAr && (
            <a
              href={verifyPath}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full rounded-full bg-[#061c46] hover:bg-[#0b2a6b] border border-slate-200/90 px-1.5 py-0.5 sm:py-1 flex items-center justify-between gap-1 text-white shadow transition-colors"
            >
              <span className="text-[5.8px] sm:text-[7px] font-bold whitespace-nowrap flex-1 text-center">
                ✓ {verifyBadgeAr}
              </span>
              <span className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full bg-[#dfb547] text-[#041432] flex items-center justify-center text-[7px] sm:text-[8px] font-black shrink-0 leading-none">
                ✓
              </span>
            </a>
          )}
        </div>

        {/* CENTER COLUMN: Stacked Split-Pill Info Rows (emphasis tall rows) + Vice Presidents Card */}
        <div className="flex flex-col justify-between min-w-0 gap-1.5">
          <div className="flex flex-col gap-[3px]">
            {memberRows.map((row, idx) => {
              const heightClass =
                memberRows.length > 8
                  ? 'min-h-[14px]'
                  : compactRows
                    ? 'min-h-[17px] sm:min-h-[19px]'
                    : row.emphasis === 'lg'
                      ? 'min-h-[30px] sm:min-h-[36px]'
                      : row.emphasis === 'md'
                        ? 'min-h-[25px] sm:min-h-[29px]'
                        : 'min-h-[16px] sm:min-h-[18px]';
              const radiusClass = row.emphasis && !compactRows ? 'rounded-xl' : 'rounded-full';
              return (
                <div
                  key={`${row.label}-${idx}`}
                  className={`flex items-stretch ${heightClass} ${radiusClass} overflow-hidden shadow-sm bg-gradient-to-l from-[#eef2f6] via-white to-[#f5f7fa]`}
                >
                  <div
                    className={`w-[33%] min-w-[68px] sm:min-w-[88px] shrink-0 flex items-center gap-1.5 px-2 sm:px-2.5 bg-gradient-to-l from-[#031a4b] via-[#052562] to-[#07317a] text-white ${radiusClass} border border-blue-200/35`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" aria-hidden="true" />
                    <span className="text-[6.8px] sm:text-[8.5px] font-bold whitespace-nowrap">{row.label}</span>
                  </div>
                  <div className="flex-1 min-w-0 flex items-center justify-center px-1.5 text-[#041432]">
                    <span
                      className={`${
                        memberRows.length > 8
                          ? 'text-[6.2px] sm:text-[7.2px]'
                          : compactRows
                            ? 'text-[7px] sm:text-[8px]'
                            : row.emphasis
                              ? 'text-[8px] sm:text-[9.8px]'
                              : 'text-[7.5px] sm:text-[9.2px]'
                      } font-black leading-tight text-center break-words ${row.mono ? 'font-mono-num tracking-wide' : ''}`}
                      dir={row.mono ? 'ltr' : 'rtl'}
                    >
                      {row.value || '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {showVpBox && (
            <div className="flex-1 min-h-[52px] sm:min-h-[62px] rounded-xl bg-[#f2f5f8] px-2 py-1.5 text-[#041432] flex flex-col items-center justify-between gap-1">
              {vpTitleAr && (
                <span className="px-4 sm:px-6 py-0.5 rounded-full bg-gradient-to-l from-[#021742] via-[#04225b] to-[#07317a] text-white text-[7px] sm:text-[8.5px] font-black leading-tight">
                  {vpTitleAr}
                </span>
              )}
              {vpNamesLines.length > 0 && (
                <div
                  className={`w-full flex-1 grid ${
                    vpNamesLines.length <= 1
                      ? 'grid-cols-1'
                      : vpNamesLines.length === 2
                        ? 'grid-cols-2 divide-x divide-x-reverse divide-[#d1d8e0]'
                        : vpNamesLines.length === 3
                          ? 'grid-cols-3 divide-x divide-x-reverse divide-[#d1d8e0]'
                          : 'grid-cols-2 gap-x-2'
                  } text-center items-center py-0.5`}
                >
                  {vpNamesLines.slice(0, 6).map((name, idx) => (
                    <p key={idx} className="text-[6.8px] sm:text-[8.5px] font-extrabold px-1 leading-snug truncate">
                      {name}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* LEFT COLUMN: Luminous Cyan-Halo Initiative Emblem + Pale-Gold Slogan */}
        <div className="flex flex-col items-center justify-start pt-4 sm:pt-5 gap-2.5">
          {showStamp && stampPosition === 'right_center' && (
            <div className="w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-full bg-white p-0.5 sm:p-1 border-2 border-amber-300 shadow-[0_0_22px_rgba(56,189,248,0.65)] overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={stampUrl} alt="الختم الرسمي للمبادرة" className="w-full h-full object-contain rounded-full" />
            </div>
          )}

          {centerInitiativeLogo && (!showStamp || (stampPosition !== 'right_center' && stampPosition !== 'right_bottom')) && (
            <div className="w-15 h-15 sm:w-[74px] sm:h-[74px] rounded-full bg-white p-1 border-2 border-sky-300 shadow-[0_0_18px_rgba(103,232,249,0.85),0_0_36px_rgba(14,165,233,0.45)] overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={centerInitiativeLogo} alt={headerTitleAr || 'شعار المبادرة'} className="w-full h-full object-contain rounded-full" />
            </div>
          )}

          {sideSloganAr && (
            <p className="leading-snug font-black text-[7.2px] sm:text-[9px] text-[#e8cf82] text-center whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
              {sideSloganAr}
            </p>
          )}

          {showStamp && stampPosition === 'right_bottom' && (
            <div className="w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-full bg-white p-0.5 sm:p-1 border-2 border-amber-300 shadow-[0_0_18px_rgba(56,189,248,0.45)] overflow-hidden flex items-center justify-center shrink-0">
              <SafeImage src={stampUrl} alt="الختم الرسمي للمبادرة" className="w-full h-full object-contain rounded-full" />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const backCount = displayBackLogos.length;
  const backLayoutClass =
    backCount <= 4
      ? 'flex flex-wrap items-center justify-center gap-4 sm:gap-6'
      : backCount <= 10
        ? 'grid grid-cols-5 gap-2 sm:gap-3 place-items-center'
        : 'grid grid-cols-6 gap-1.5 sm:gap-2 place-items-center';

  const getBackTileClass = (idx: number) => {
    if (backCount === 3) {
      return idx === 2
        ? 'w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] p-1.5'
        : 'w-[84px] h-[84px] sm:w-[96px] sm:h-[96px] p-1';
    }
    if (backCount <= 5) return 'w-16 h-16 sm:w-20 sm:h-20 p-1.5';
    return 'w-12 h-12 sm:w-14 sm:h-14 p-1';
  };

  const BackCard = (
    <div
      dir="rtl"
      style={{
        background: `radial-gradient(circle at 48% 38%, rgba(30,64,175,0.22) 0%, transparent 62%), linear-gradient(135deg, ${backBg} 0%, #062b72 48%, #021030 100%)`,
        color: textColor
      }}
      className="print-id-card relative w-full max-w-[560px] aspect-[16/10] min-h-[330px] rounded-xl overflow-hidden shadow-xl border border-white/15 select-none flex flex-col justify-between"
    >
      {backCircuitSvg}

      {/* Bottom-Left Faceted Geometric Triangles + Bottom-Right Sweeping Egyptian Flag Wave */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 750"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full z-0"
      >
        <defs>
          <clipPath id={egyptWaveClipId}>
            <path d="M1200,466 C1065,514 932,616 728,750 L1200,750 Z" />
          </clipPath>
        </defs>
        <g stroke="rgba(125,211,252,0.34)" strokeWidth="1.2">
          <polygon points="0,750 0,620 102,750" fill="rgba(14,116,178,0.24)" />
          <polygon points="0,620 128,594 102,750" fill="rgba(56,189,248,0.16)" />
          <polygon points="34,750 128,594 228,750" fill="rgba(56,189,248,0.26)" />
          <polygon points="128,594 228,750 348,750" fill="rgba(2,132,199,0.22)" />
          <polygon points="128,594 250,668 348,750" fill="rgba(103,232,249,0.15)" />
        </g>
        <g clipPath={`url(#${egyptWaveClipId})`}>
          <rect x="700" y="466" width="500" height="118" fill="#ce1126" />
          <rect x="700" y="584" width="500" height="80" fill="#ffffff" />
          <rect x="700" y="664" width="500" height="90" fill="#050507" />
        </g>
        <path d="M1200,466 C1065,514 932,616 728,750" fill="none" stroke="#f2b830" strokeWidth="7" />
      </svg>

      {/* Top Gold Metallic Ribbon */}
      {backTitleAr ? (
        <div className="relative z-10 pt-3 sm:pt-3.5 px-4 flex justify-center">
          <div
            className="w-[66%] min-w-[230px] px-3 sm:px-4 py-1 rounded-full shadow-md border border-white flex items-center justify-between gap-2"
            style={{ background: goldRibbonBg }}
          >
            {ribbonStarSvg}
            <span className="text-[9.5px] sm:text-[12.5px] font-black text-[#06142e] font-display whitespace-nowrap">
              {backTitleAr}
            </span>
            {ribbonStarSvg}
          </div>
        </div>
      ) : (
        <div className="pt-2" />
      )}

      {/* Partner Logos in Crisp White Square Tiles (RTL Right-to-Left) */}
      <div className={`relative z-10 px-4 sm:px-6 flex-1 content-center ${backLayoutClass}`}>
        {displayBackLogos.map((logo, idx) => (
          <div
            key={logo.id}
            title={logo.name}
            className={`${getBackTileClass(idx)} bg-white shadow-[0_8px_22px_rgba(0,0,0,0.42)] flex items-center justify-center shrink-0`}
          >
            <SafeImage
              src={logo.logo_url}
              alt={logo.name}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        ))}
      </div>

      {/* Centered 2-Line Founder Block + Left-Offset Starless Bottom Gold Ribbon */}
      <div className="relative z-10 pb-3.5 sm:pb-4 pt-1 flex flex-col items-center justify-end gap-3">
        <div className="text-center leading-tight px-4">
          {founderTitleAr && (
            <p
              className="text-[14px] sm:text-[18px] font-extrabold bg-clip-text text-transparent leading-snug"
              style={{
                backgroundImage: 'linear-gradient(180deg, #f6df85 0%, #dfb646 65%, #cfa12d 100%)'
              }}
            >
              {founderTitleAr}
            </p>
          )}
          {founderNameAr && (
            <p className="text-[18px] sm:text-[23px] font-black text-white font-display drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)] leading-snug">
              {founderNameAr}
            </p>
          )}
        </div>

        {backSloganAr && (
          <div dir="ltr" className="w-full flex justify-start pl-[13.5%]">
            <div
              dir="rtl"
              className="w-[54.5%] py-1 rounded-full shadow-md border border-white text-center"
              style={{ background: goldRibbonBg }}
            >
              <span className="text-[9.5px] sm:text-[12px] font-black text-[#06142e] font-display whitespace-nowrap">
                {backSloganAr}
              </span>
            </div>
          </div>
        )}

        {showStamp && stampPosition === 'back_left' && (
          <div className="absolute left-3 bottom-7 z-10 w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white p-0.5 border-2 border-amber-300 shadow-lg overflow-hidden flex items-center justify-center">
            <SafeImage src={stampUrl} alt="الختم الرسمي" className="w-full h-full object-contain rounded-full" />
          </div>
        )}

        <span className="absolute left-3 bottom-1.5 z-10 text-[7px] sm:text-[8.5px] font-mono-num text-slate-100/90" dir="ltr">
          {member.card_number}
        </span>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 w-full">
      <div
        ref={printRef}
        className={`print-area w-full ${
          viewMode === 'both'
            ? 'grid grid-cols-1 xl:grid-cols-2 gap-5 items-start justify-items-center'
            : 'flex flex-col items-center gap-4'
        }`}
      >
        <div
          className={
            viewMode === 'back'
              ? 'hidden print:flex flex-col items-center w-full'
              : 'flex flex-col items-center gap-2 w-full'
          }
        >
          <span className="print-hide-label text-[11px] font-bold text-slate-600 no-print">
            الوجه الأمامي — مقاس 85.6 × 54 مم
          </span>
          {FrontCard}
        </div>
        <div
          className={
            viewMode === 'front'
              ? 'hidden print:flex flex-col items-center w-full'
              : 'flex flex-col items-center gap-2 w-full'
          }
        >
          <span className="print-hide-label text-[11px] font-bold text-slate-600 no-print">
            الظهر الخلفي — مقاس 85.6 × 54 مم
          </span>
          {BackCard}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 no-print">
        <button
          type="button"
          onClick={() =>
            setViewMode((prev) => (prev === 'both' ? 'front' : prev === 'front' ? 'back' : 'both'))
          }
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap border ${
            viewMode === 'both'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>
            {viewMode === 'both'
              ? 'معاينة الوجه الأمامي والخلفي'
              : viewMode === 'front'
                ? 'عرض الوجه الأمامي (اضغط للتبديل)'
                : 'عرض الظهر الخلفي (اضغط للعودة معًا)'}
          </span>
        </button>

        {allowDownload && (
          <>
            <button
              type="button"
              disabled={exporting}
              onClick={exportCardPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exporting ? 'جارٍ التجهيز...' : 'تحميل الكارنيه كاملًا PDF'}</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => exportCardPng('front')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'جارٍ التصدير...' : 'تحميل الوجه الأمامي PNG'}</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => exportCardPng('back')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'جارٍ التصدير...' : 'تحميل الظهر الخلفي PNG'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة الوجه والظهر بمقاس صحيح</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
