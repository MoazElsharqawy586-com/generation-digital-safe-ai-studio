import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { jsPDF } from 'jspdf';
import ExcelJS from 'exceljs';
import { initDatabase } from '../db.ts';
import {
  BATCH_2026_CERTIFICATES,
  BATCH_2026_META,
  seedBatch2026Certificates
} from '../batchCertificates2026.ts';
import { OFFICIAL_SITE_ORIGIN } from '../seo.ts';

const OUT_ROOT = path.resolve(process.cwd(), 'public', 'downloads', 'certificates-gd-2026');
const PNG_DIR = path.join(OUT_ROOT, 'png');
const PDF_DIR = path.join(OUT_ROOT, 'pdf');

function ensureDirs() {
  fs.mkdirSync(PNG_DIR, { recursive: true });
  fs.mkdirSync(PDF_DIR, { recursive: true });
}

async function buildDotsErasePatch(templatePath: string, width: number) {
  const raw = await sharp(templatePath).raw().toBuffer();
  const x0 = 438;
  const x1 = 963;
  const y0 = 535;
  const y1 = 554;
  const patchW = x1 - x0;
  const patchH = y1 - y0;
  const patch = Buffer.alloc(patchW * patchH * 3);

  for (let y = y0; y < y1; y++) {
    const t = (y - y0) / patchH;
    for (let x = x0; x < x1; x++) {
      const iTop = (520 * width + x) * 3;
      const iBot = (562 * width + x) * 3;
      const dst = ((y - y0) * patchW + (x - x0)) * 3;
      patch[dst] = Math.round(raw[iTop] * (1 - t) + raw[iBot] * t);
      patch[dst + 1] = Math.round(raw[iTop + 1] * (1 - t) + raw[iBot + 1] * t);
      patch[dst + 2] = Math.round(raw[iTop + 2] * (1 - t) + raw[iBot + 2] * t);
    }
  }

  const buffer = await sharp(patch, { raw: { width: patchW, height: patchH, channels: 3 } })
    .png()
    .toBuffer();

  return { buffer, left: x0, top: y0 };
}

function escapePangoText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function renderSingleCertificatePng(params: {
  templatePath: string;
  erasePatch: { buffer: Buffer; left: number; top: number };
  whiteInner: Buffer;
  certificateNumber: string;
  recipientName: string;
  verifyUrl: string;
  outPath: string;
}): Promise<Buffer> {
  // Single-line connected Arabic text via HarfBuzz/Pango
  let nameBuf = await sharp({
    text: {
      text: `<span foreground="#0a192f">${escapePangoText(params.recipientName)}</span>`,
      font: 'Noto Sans Arabic Bold 14',
      rgba: true,
      dpi: 225,
      align: 'center'
    }
  })
    .png()
    .toBuffer();

  let nm = await sharp(nameBuf).metadata();
  let nw = nm.width || 300;
  let nh = nm.height || 40;

  const maxW = 505;
  const maxH = 46;
  if (nw > maxW || nh > maxH) {
    nameBuf = await sharp(nameBuf)
      .resize({ width: maxW, height: maxH, fit: 'inside' })
      .png()
      .toBuffer();
    nm = await sharp(nameBuf).metadata();
    nw = nm.width || nw;
    nh = nm.height || nh;
  }

  // Center name horizontally inside dotted-line slot (443..958, center 700, nudged slightly toward colon)
  const centerX = 708;
  const left = Math.max(442, Math.min(960 - nw, Math.round(centerX - nw / 2)));
  const top = Math.round(534 - nh / 2);

  // Unique high-contrast QR code inside original rounded black border (1296..1454 x 743..905)
  const qrBuf = await QRCode.toBuffer(params.verifyUrl, {
    type: 'png',
    width: 146,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#FFFFFF' }
  });

  // Certificate number label cleanly centered right above QR box (zero overlap with border)
  const labelBuf = await sharp({
    text: {
      text:
        `<span foreground="#1e3a8a" size="10000"><b>رقم الشهادة</b></span>\n` +
        `<span foreground="#0a192f" size="10500" font_family="DejaVu Sans Mono"><b>${escapePangoText(params.certificateNumber)}</b></span>`,
      font: 'Noto Sans Arabic Bold',
      rgba: true,
      dpi: 145,
      spacing: 2,
      align: 'center'
    }
  })
    .png()
    .toBuffer();
  const lm = await sharp(labelBuf).metadata();
  const lw = lm.width || 130;
  const lh = lm.height || 52;

  const finalPng = await sharp(params.templatePath)
    .composite([
      { input: params.erasePatch.buffer, left: params.erasePatch.left, top: params.erasePatch.top },
      { input: nameBuf, left, top },
      { input: params.whiteInner, left: 1299, top: 746 },
      { input: qrBuf, left: 1302, top: 751 },
      { input: labelBuf, left: Math.round(1375 - lw / 2), top: Math.round(735 - lh) }
    ])
    .png({ compressionLevel: 6 })
    .toBuffer();

  fs.writeFileSync(params.outPath, finalPng);
  return finalPng;
}

async function decodeQrFromCertificatePng(pngBuffer: Buffer): Promise<string | null> {
  // Crop the QR region with generous white margin so jsQR reads it reliably
  const cropped = await sharp(pngBuffer)
    .extract({ left: 1296, top: 743, width: 158, height: 162 })
    .resize(316, 324, { kernel: 'nearest' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const decoded = jsQR(
    new Uint8ClampedArray(cropped.data),
    cropped.info.width,
    cropped.info.height
  );
  return decoded?.data || null;
}

async function writeSinglePdf(pngBuffer: Buffer, outPath: string) {
  // Exact 3:2 landscape (297mm x 198mm) with visually lossless 4:4:4 JPEG Q=94 for crisp fast printing
  const jpgBuf = await sharp(pngBuffer).jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toBuffer();
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [297, 198],
    compress: true
  });
  const base64 = `data:image/jpeg;base64,${jpgBuf.toString('base64')}`;
  doc.addImage(base64, 'JPEG', 0, 0, 297, 198, undefined, 'FAST');
  fs.writeFileSync(outPath, Buffer.from(doc.output('arraybuffer')));
}

async function writeCombinedPdf(pngBuffers: { certificateNumber: string; png: Buffer }[], outPath: string) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [297, 198],
    compress: true
  });

  for (let i = 0; i < pngBuffers.length; i++) {
    if (i > 0) doc.addPage([297, 198], 'landscape');
    const jpgBuf = await sharp(pngBuffers[i].png).jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toBuffer();
    const base64 = `data:image/jpeg;base64,${jpgBuf.toString('base64')}`;
    doc.addImage(base64, 'JPEG', 0, 0, 297, 198, undefined, 'FAST');
  }
  fs.writeFileSync(outPath, Buffer.from(doc.output('arraybuffer')));
}

async function writeExcelRegistry(outPath: string) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'مبادرة جيل رقمي آمن';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('سجل الشهادات GD-2026', {
    views: [{ rightToLeft: true }]
  });

  sheet.columns = [
    { header: 'م', key: 'index', width: 7 },
    { header: 'رقم الشهادة', key: 'certificateNumber', width: 16 },
    { header: 'اسم المستفيد', key: 'recipientName', width: 34 },
    { header: 'عنوان الشهادة', key: 'titleAr', width: 20 },
    { header: 'اسم الورشة التدريبية', key: 'workshopTitle', width: 52 },
    { header: 'تاريخ الإصدار', key: 'issueDate', width: 14 },
    { header: 'الجهة / المبادرة', key: 'organizer', width: 36 },
    { header: 'المديرية', key: 'directorate', width: 26 },
    { header: 'رئيس المبادرة', key: 'head', width: 26 },
    { header: 'الحالة', key: 'status', width: 14 },
    { header: 'رابط التحقق الإلكتروني', key: 'verifyUrl', width: 54 },
    { header: 'رابط تحميل PNG', key: 'pngUrl', width: 54 },
    { header: 'رابط تحميل PDF', key: 'pdfUrl', width: 54 }
  ];

  // Style header row
  const headerRow = sheet.getRow(1);
  headerRow.height = 30;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC89B3C' } },
      bottom: { style: 'medium', color: { argb: 'FFC89B3C' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
  });

  for (const cert of BATCH_2026_CERTIFICATES) {
    const fullPngUrl = `${OFFICIAL_SITE_ORIGIN}${cert.pngUrl}`;
    const fullPdfUrl = `${OFFICIAL_SITE_ORIGIN}${cert.pdfUrl}`;
    const row = sheet.addRow({
      index: cert.index,
      certificateNumber: cert.certificateNumber,
      recipientName: cert.recipientName,
      titleAr: BATCH_2026_META.titleAr,
      workshopTitle: BATCH_2026_META.workshopTitleAr,
      issueDate: BATCH_2026_META.issueDateDisplay,
      organizer: `${BATCH_2026_META.entityAr} — ${BATCH_2026_META.initiativeAr}`,
      directorate: BATCH_2026_META.directorateSignerAr,
      head: BATCH_2026_META.initiativeHeadAr,
      status: 'سارية ومعتمدة',
      verifyUrl: { text: cert.verifyUrl, hyperlink: cert.verifyUrl },
      pngUrl: { text: fullPngUrl, hyperlink: fullPngUrl },
      pdfUrl: { text: fullPdfUrl, hyperlink: fullPdfUrl }
    });
    row.height = 24;
    row.eachCell((cell, colNumber) => {
      const isZebra = cert.index % 2 === 0;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isZebra ? 'FFF8FAFC' : 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: colNumber === 3 || colNumber === 5 ? 'right' : 'center' };
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: colNumber === 2 || colNumber === 3,
        color: {
          argb:
            colNumber >= 11
              ? 'FF1D4ED8'
              : colNumber === 10
                ? 'FF047857'
                : 'FF0F172A'
        },
        underline: colNumber >= 11
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
    });
  }

  sheet.autoFilter = { from: 'A1', to: 'M1' };
  await workbook.xlsx.writeFile(outPath);
}

async function main() {
  ensureDirs();
  initDatabase();

  // Remove any temporary preview images
  for (const tmp of ['_test_001.png', '_test_018.png', '_test_021.png']) {
    const p = path.join(OUT_ROOT, tmp);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }

  const templatePath = path.resolve(process.cwd(), BATCH_2026_META.templateImagePath);
  const meta = await sharp(templatePath).metadata();
  if (!meta.width || !meta.height) {
    throw new Error(`Invalid template image: ${templatePath}`);
  }

  // Assert exact uniqueness of names and numbers
  const seenNames = new Set<string>();
  const seenNums = new Set<string>();
  const seenQr = new Set<string>();

  for (const c of BATCH_2026_CERTIFICATES) {
    if (seenNames.has(c.recipientName)) throw new Error(`Duplicate name: ${c.recipientName}`);
    if (seenNums.has(c.certificateNumber)) throw new Error(`Duplicate number: ${c.certificateNumber}`);
    seenNames.add(c.recipientName);
    seenNums.add(c.certificateNumber);
  }
  if (BATCH_2026_CERTIFICATES.length !== 22) {
    throw new Error(`Expected 22 certificates, got ${BATCH_2026_CERTIFICATES.length}`);
  }

  const erasePatch = await buildDotsErasePatch(templatePath, meta.width);
  const whiteInner = await sharp({
    create: { width: 152, height: 156, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } }
  })
    .png()
    .toBuffer();

  const generatedPngs: { certificateNumber: string; png: Buffer }[] = [];

  for (const cert of BATCH_2026_CERTIFICATES) {
    const pngPath = path.join(PNG_DIR, `${cert.certificateNumber}.png`);
    const pdfPath = path.join(PDF_DIR, `${cert.certificateNumber}.pdf`);

    const pngBuf = await renderSingleCertificatePng({
      templatePath,
      erasePatch,
      whiteInner,
      certificateNumber: cert.certificateNumber,
      recipientName: cert.recipientName,
      verifyUrl: cert.verifyUrl,
      outPath: pngPath
    });

    // Decode & strictly verify QR code inside the actual generated PNG
    const decodedUrl = await decodeQrFromCertificatePng(pngBuf);
    if (decodedUrl !== cert.verifyUrl) {
      throw new Error(`QR verification FAILED for ${cert.certificateNumber}: got "${decodedUrl}", expected "${cert.verifyUrl}"`);
    }
    if (seenQr.has(decodedUrl)) {
      throw new Error(`Duplicate QR decoded value: ${decodedUrl}`);
    }
    seenQr.add(decodedUrl);

    await writeSinglePdf(pngBuf, pdfPath);
    generatedPngs.push({ certificateNumber: cert.certificateNumber, png: pngBuf });
    console.log(`✓ ${cert.certificateNumber} | ${cert.recipientName} | QR VERIFIED`);
  }

  const combinedPdfPath = path.join(OUT_ROOT, 'GD-2026-ALL-22-CERTIFICATES.pdf');
  await writeCombinedPdf(generatedPngs, combinedPdfPath);
  console.log(`✓ Combined PDF written: ${combinedPdfPath}`);

  const excelPath = path.join(OUT_ROOT, 'GD-2026-CERTIFICATES-REGISTRY.xlsx');
  await writeExcelRegistry(excelPath);
  console.log(`✓ Excel registry written: ${excelPath}`);

  const seedResult = seedBatch2026Certificates();
  console.log(`✓ Database seeded:`, seedResult);

  // Summary sizes
  const stats = {
    pngCount: fs.readdirSync(PNG_DIR).filter((f) => f.endsWith('.png')).length,
    pdfCount: fs.readdirSync(PDF_DIR).filter((f) => f.endsWith('.pdf')).length,
    combinedPdfBytes: fs.statSync(combinedPdfPath).size,
    excelBytes: fs.statSync(excelPath).size
  };
  console.log('SUMMARY:', JSON.stringify(stats));
}

main().catch((err) => {
  console.error('Batch generation failed:', err);
  process.exit(1);
});
