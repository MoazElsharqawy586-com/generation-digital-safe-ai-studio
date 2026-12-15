import { jsPDF } from 'jspdf';

export interface CertificatePdfInput {
  certificate_number: string;
  recipient_name: string;
  course_title: string;
  issue_date: string;
  trainer_name?: string;
  template_style?: string;
  activity_type?: string;
  program_type?: string;
  hours_count?: number;
  days_count?: number;
  start_date?: string;
  end_date?: string;
  grade_ar?: string;
  title_ar?: string;
  subtitle_ar?: string;
  body_text_ar?: string;
  official_signer_name?: string;
  official_signer_title?: string;
  signature_url?: string;
  stamp_url?: string;
  certificate_image_url?: string;
  certificate_image_mime?: string;
  training_title_snapshot?: string;
  training_date_snapshot?: string;
  organizer_snapshot?: string;
  status?: string;
}

const PROGRAM_LABELS: Record<string, string> = {
  course: 'دورة تدريبية معتمدة',
  camp: 'معسكر تدريبي متخصص',
  workshop: 'ورشة عمل تطبيقية',
  program: 'برنامج تدريبي متكامل',
  seminar: 'ندوة توعوية وتثقيفية',
  meetup: 'لقاء تدريبي وتفاعلي',
  training: 'برنامج تدريبي معتمد',
  honor: 'شهادة تكريم وتميز'
};

function loadImage(src?: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const clean = String(src || '').trim();
    if (!clean) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = clean;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  let line = '';
  let currY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currY);
      line = words[i];
      currY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currY);
    currY += lineHeight;
  }
  return currY;
}

export async function renderCertificateCanvas(
  cert: CertificatePdfInput,
  qrDataUrl: string
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // continue cleanly
    }
  }

  const W = 2000;
  const H = 1414;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isImageTemplate =
    Boolean(cert.certificate_image_url) &&
    !/\.pdf(\?|$)/i.test(String(cert.certificate_image_url || '')) &&
    !String(cert.certificate_image_mime || '').toLowerCase().includes('pdf');

  const [bgTemplateImg, logoCenter, logoHekayet, logoMoss, signatureImg, stampImg, qrImg] = await Promise.all([
    isImageTemplate ? loadImage(cert.certificate_image_url) : Promise.resolve(null),
    loadImage('/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg'),
    loadImage('/assets/aistudio/FB_IMG_1790438684231_64912c2d.jpg'),
    loadImage('/assets/aistudio/FB_IMG_1792797530698_77e851bd.jpg'),
    loadImage(cert.signature_url),
    loadImage(cert.stamp_url),
    loadImage(qrDataUrl)
  ]);

  // If admin uploaded a full standalone image template for this program, render it + bottom verification strip
  if (bgTemplateImg) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(bgTemplateImg, 0, 0, W, H - 150);

    // Verification & authentication strip at bottom
    ctx.fillStyle = '#0a192f';
    ctx.fillRect(0, H - 150, W, 150);
    ctx.fillStyle = '#c89b3c';
    ctx.fillRect(0, H - 150, W, 6);

    if (qrImg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(54, H - 134, 118, 118);
      ctx.drawImage(qrImg, 60, H - 128, 106, 106);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px Cairo, sans-serif';
    ctx.fillText(`الاسم: ${cert.recipient_name}`, W - 70, H - 96);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 22px Cairo, sans-serif';
    const programTitle = cert.training_title_snapshot || cert.course_title;
    ctx.fillText(`البرنامج: ${programTitle}  |  رقم الشهادة: ${cert.certificate_number}`, W - 70, H - 54);

    ctx.fillStyle = '#c89b3c';
    ctx.font = 'bold 20px Cairo, sans-serif';
    ctx.fillText(`تاريخ الإصدار: ${cert.issue_date}  |  الموقّع: ${cert.official_signer_name || 'إدارة المبادرة'}`, W - 70, H - 18);
    return canvas;
  }

  // Official SDG Executive Navy / Royal Blue / Gold Certificate Layout
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Subtle ivory radial wash
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#F8FAFC');
  grad.addColorStop(0.5, '#FFFFFF');
  grad.addColorStop(1, '#F1F5F9');
  ctx.fillStyle = grad;
  ctx.fillRect(46, 46, W - 92, H - 92);

  // Outer Navy Frame
  ctx.strokeStyle = '#0a192f';
  ctx.lineWidth = 34;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // Gold Double Rule
  ctx.strokeStyle = '#c89b3c';
  ctx.lineWidth = 6;
  ctx.strokeRect(58, 58, W - 116, H - 116);
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 72, W - 144, H - 144);

  // Top Header Navy Ribbon
  ctx.fillStyle = '#0a192f';
  ctx.fillRect(73, 73, W - 146, 178);
  ctx.fillStyle = '#c89b3c';
  ctx.fillRect(73, 251, W - 146, 6);

  // Partner & Initiative Logos
  if (logoMoss) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(118, 92, 134, 134);
    ctx.drawImage(logoMoss, 124, 98, 122, 122);
  }
  if (logoHekayet) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(268, 92, 134, 134);
    ctx.drawImage(logoHekayet, 274, 98, 122, 122);
  }
  if (logoCenter) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(W - 266, 92, 148, 134);
    ctx.drawImage(logoCenter, W - 258, 98, 132, 122);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 42px Cairo, sans-serif';
  ctx.fillText('مبادرة جيل رقمي آمن — SAFE DIGITAL GENERATION', W / 2 + 40, 154);

  ctx.fillStyle = '#c89b3c';
  ctx.font = 'bold 26px Cairo, sans-serif';
  const programLabel =
    PROGRAM_LABELS[cert.program_type || cert.activity_type || 'course'] || 'برنامج تدريبي معتمد';
  ctx.fillText(`أكاديمية التدريب والتأهيل الرقمي  •  ${programLabel}`, W / 2 + 40, 212);

  // Main Certificate Title
  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 66px Cairo, sans-serif';
  ctx.fillText(cert.title_ar || 'شهادة إتمام واجتياز معتمدة', W / 2, 355);

  ctx.strokeStyle = '#c89b3c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 280, 382);
  ctx.lineTo(W / 2 + 280, 382);
  ctx.stroke();

  // Body statement
  ctx.fillStyle = '#334155';
  ctx.font = '600 30px Cairo, sans-serif';
  const afterBody = wrapText(
    ctx,
    cert.body_text_ar ||
      'تشهد إدارة مبادرة جيل رقمي آمن بأن المشارك / المتدرب قد أتم بنجاح جميع متطلبات الحضور والاجتياز المقررة في:',
    W / 2,
    450,
    1420,
    46
  );

  // Recipient Name Highlight
  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 74px Cairo, sans-serif';
  ctx.fillText(cert.recipient_name, W / 2, Math.max(afterBody + 72, 595));

  // Decorative underline under name
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 340, Math.max(afterBody + 96, 619));
  ctx.lineTo(W / 2 + 340, Math.max(afterBody + 96, 619));
  ctx.stroke();

  // Training Title
  const programTitle = cert.training_title_snapshot || cert.course_title;
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 46px Cairo, sans-serif';
  const afterCourseY = wrapText(ctx, programTitle, W / 2, Math.max(afterBody + 170, 695), 1460, 56);

  // Structured Metrics Box
  const detailsParts: string[] = [];
  if (Number(cert.days_count || 0) > 0) detailsParts.push(`عدد الأيام التدريبية: ${cert.days_count} يوم`);
  if (Number(cert.hours_count || 0) > 0) detailsParts.push(`الساعات المعتمدة: ${cert.hours_count} ساعة`);
  if (cert.start_date && cert.end_date) {
    detailsParts.push(`الفترة: من ${cert.start_date} إلى ${cert.end_date}`);
  } else if (cert.training_date_snapshot || cert.issue_date) {
    detailsParts.push(`التاريخ: ${cert.training_date_snapshot || cert.issue_date}`);
  }
  if (cert.grade_ar) detailsParts.push(`التقدير: ${cert.grade_ar}`);

  const stripY = Math.max(afterCourseY + 34, 830);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(210, stripY, W - 420, 74);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(210, stripY, W - 420, 74);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 25px Cairo, sans-serif';
  ctx.fillText(detailsParts.join('   |   '), W / 2, stripY + 46);

  // Bottom Row: Signer + Stamp + Instructor + QR Verification
  const bottomY = 1040;

  // Left: QR & Certificate Serial
  if (qrImg) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(130, bottomY - 10, 176, 176);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(130, bottomY - 10, 176, 176);
    ctx.drawImage(qrImg, 140, bottomY, 156, 156);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 21px Cairo, sans-serif';
  ctx.fillText(`رقم الشهادة: ${cert.certificate_number}`, 130, bottomY + 198);
  ctx.font = '600 19px Cairo, sans-serif';
  ctx.fillText(`تاريخ الإصدار: ${cert.issue_date}`, 130, bottomY + 230);

  // Center: Official Stamp & Instructor
  ctx.textAlign = 'center';
  if (stampImg) {
    ctx.drawImage(stampImg, W / 2 - 80, bottomY - 10, 160, 160);
  }
  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 25px Cairo, sans-serif';
  ctx.fillText(cert.trainer_name || 'هيئة التدريب المعتمدة', W / 2, bottomY + 175);
  ctx.fillStyle = '#64748B';
  ctx.font = '600 20px Cairo, sans-serif';
  ctx.fillText(cert.organizer_snapshot || 'المدرب / الجهة المنفذة', W / 2, bottomY + 210);

  // Right: Official Signer & Signature
  ctx.textAlign = 'center';
  const signerCenterX = W - 360;
  if (signatureImg) {
    ctx.drawImage(signatureImg, signerCenterX - 110, bottomY - 16, 220, 96);
  }
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(signerCenterX - 170, bottomY + 110);
  ctx.lineTo(signerCenterX + 170, bottomY + 110);
  ctx.stroke();

  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 26px Cairo, sans-serif';
  ctx.fillText(cert.official_signer_name || 'م. معاذ محمود الشرقاوي', signerCenterX, bottomY + 150);
  ctx.fillStyle = '#475569';
  ctx.font = '600 20px Cairo, sans-serif';
  ctx.fillText(cert.official_signer_title || 'مؤسس ورئيس مبادرة جيل رقمي آمن', signerCenterX, bottomY + 186);

  // Legal Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = '600 18px Cairo, sans-serif';
  ctx.fillText(
    'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي',
    W / 2,
    H - 96
  );

  return canvas;
}

export async function downloadCertificatePdf(cert: CertificatePdfInput, qrDataUrl: string): Promise<void> {
  const filename = `SDG-Certificate-${cert.certificate_number || 'official'}.pdf`;

  // If the admin explicitly uploaded a raw PDF certificate file, download it directly
  const url = String(cert.certificate_image_url || '').trim();
  const isRawPdf =
    Boolean(url) &&
    (String(cert.certificate_image_mime || '').toLowerCase().includes('pdf') || /\.pdf(\?|$)/i.test(url));

  if (isRawPdf) {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
      return;
    }
  }

  const canvas = await renderCertificateCanvas(cert, qrDataUrl);
  const imgData = canvas.toDataURL('image/png', 1.0);

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'px',
    format: [2000, 1414],
    compress: true
  });
  pdf.addImage(imgData, 'PNG', 0, 0, 2000, 1414);
  pdf.save(filename);
}
