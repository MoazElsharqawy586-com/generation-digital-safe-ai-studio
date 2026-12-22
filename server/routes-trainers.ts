import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
import QRCode from 'qrcode';
import {
  db,
  PRIVATE_TRAINERS_DIR,
  generateSafeCode,
  generateNextTrainerNumber,
  saveMediaBlob
} from './db.ts';
import {
  type AuthedRequest,
  logAudit,
  requireAnyPermission,
  requireAuth
} from './auth.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { createAdminNotification } from './updates.ts';
import { resolveBaseUrl } from './seo.ts';
import { rankVerificationMatches } from './verifySearchLogic.ts';
import {
  isSmtpConfigured,
  sendTrainerApplicationReceivedEmails,
  sendTrainerStatusUpdateEmail
} from './email.ts';

export const TRAINING_SPECIALIZATIONS = [
  'الأمن السيبراني والأمن الرقمي',
  'الذكاء الاصطناعي',
  'البرمجة وتطوير البرمجيات',
  'تصميم الجرافيك',
  'التصميم الرقمي',
  'التسويق الإلكتروني',
  'صناعة المحتوى والإعلام الرقمي',
  'المهارات الرقمية',
  'التحول الرقمي',
  'ريادة الأعمال التكنولوجية',
  'مهارات الحاسب الآلي',
  'السلامة الرقمية والتوعية الإلكترونية',
  'تخصصات أخرى'
] as const;

export const TRAINER_STATUSES = [
  'new',
  'under_review',
  'needs_info',
  'interview',
  'preliminary_approval',
  'approved',
  'rejected'
] as const;

const STATUS_LABELS_AR: Record<string, string> = {
  new: 'طلب جديد',
  under_review: 'قيد المراجعة',
  needs_info: 'مطلوب استكمال بيانات',
  interview: 'مقابلة أو تقييم فني',
  preliminary_approval: 'قبول مبدئي',
  approved: 'معتمد',
  rejected: 'مرفوض'
};

const DEFAULT_ACCREDITING_BODY = 'لجنة الاعتماد والتدريب — مبادرة جيل رقمي آمن';

function toAsciiDigits(v: unknown): string {
  return String(v || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim();
}

function parseEgyptianNationalIdServer(raw: string): { birthDate: string; gender: 'ذكر' | 'أنثى' } | null {
  const normalized = toAsciiDigits(raw).replace(/\D/g, '');
  if (!/^[23]\d{13}$/.test(normalized)) return null;
  const century = normalized[0] === '2' ? 1900 : 2000;
  const year = century + Number(normalized.slice(1, 3));
  const month = Number(normalized.slice(3, 5));
  const day = Number(normalized.slice(5, 7));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day || dt.getTime() > Date.now()) {
    return null;
  }
  const genderDigit = Number(normalized[12]);
  const gender: 'ذكر' | 'أنثى' = genderDigit % 2 === 1 ? 'ذكر' : 'أنثى';
  const birthDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { birthDate, gender };
}

function inspectMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

const ALLOWED_PRIVATE_UPLOAD_MIMES: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp']
};

const privateTrainerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedExts = ALLOWED_PRIVATE_UPLOAD_MIMES[file.mimetype];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!allowedExts || (ext && !allowedExts.includes(ext))) {
      cb(new Error('صيغة الملف غير مدعومة. الصيغ المسموحة: PDF أو صور (JPG / PNG / WEBP)'));
      return;
    }
    cb(null, true);
  }
});

function sanitizeHttpUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export const publicTrainersRouter = Router();
export const adminTrainersRouter = Router();

// ==================== PUBLIC ROUTES ====================

// Private document upload for trainer applicants (stored outside public /uploads static path)
publicTrainersRouter.post('/upload', (req: Request, res: Response) => {
  privateTrainerUpload.single('file')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (10 ميجابايت)' });
        return;
      }
      res.status(400).json({ error: err.message || 'فشل رفع الملف' });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'لم يتم إرفاق أي ملف' });
      return;
    }

    if (!inspectMagicBytes(req.file.buffer, req.file.mimetype)) {
      res.status(400).json({ error: 'محتوى الملف لا يطابق الصيغة المسموحة (PDF أو صورة صالحة)' });
      return;
    }

    const expectedExts = ALLOWED_PRIVATE_UPLOAD_MIMES[req.file.mimetype] || ['.bin'];
    const rawExt = path.extname(req.file.originalname || '').toLowerCase();
    const safeExt = expectedExts.includes(rawExt) ? rawExt : expectedExts[0];
    const filename = `trn_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`;

    if (!fs.existsSync(PRIVATE_TRAINERS_DIR)) {
      fs.mkdirSync(PRIVATE_TRAINERS_DIR, { recursive: true });
    }
    const targetPath = path.resolve(PRIVATE_TRAINERS_DIR, filename);
    if (!targetPath.startsWith(PRIVATE_TRAINERS_DIR + path.sep)) {
      res.status(400).json({ error: 'مسار الملف غير صالح' });
      return;
    }

    fs.writeFileSync(targetPath, req.file.buffer);
    const privateRef = `/api/admin/trainers/files/${filename}`;

    // Store private blob backup under non-public /private_trainers/ key
    saveMediaBlob({
      publicUrl: `/private_trainers/${filename}`,
      folder: 'private_trainers',
      filename,
      mimeType: req.file.mimetype,
      buffer: req.file.buffer
    });

    res.json({
      url: privateRef,
      filename,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size
    });
  });
});

// Independent Certified Trainers Application Submission
publicTrainersRouter.post('/apply', async (req: Request, res: Response) => {
  try {
    const b = req.body || {};

    const fullName = String(b.full_name || '').trim();
    const birthDate = String(b.birth_date || '').trim();
    const nationalId = toAsciiDigits(b.national_id_number || '').replace(/\D/g, '');
    const governorate = String(b.governorate || '').trim();
    const address = String(b.address || '').trim();
    const phone = toAsciiDigits(b.phone || '');
    const whatsapp = toAsciiDigits(b.whatsapp || b.phone || '');
    const email = String(b.email || '').trim().toLowerCase();

    const qualification = String(b.qualification || '').trim();
    const academicSpecialization = String(b.academic_specialization || '').trim();
    const universityInstitution = String(b.university_institution || '').trim();
    const academicDegree = String(b.academic_degree || '').trim();
    const currentJob = String(b.current_job || '').trim();

    const mainSpecialization = String(b.main_specialization || '').trim();
    const additionalSpecs = Array.isArray(b.additional_specializations)
      ? b.additional_specializations.map((s: unknown) => String(s || '').trim()).filter(Boolean)
      : [];
    const yearsOfExperience = toAsciiDigits(b.years_of_experience || '');
    const workedAsTrainerBefore = String(b.worked_as_trainer_before || 'لا').trim();
    const previousTrainingEntities = String(b.previous_training_entities || '').trim();
    const targetAgeGroups = String(b.target_age_groups || '').trim();
    const traineesCount = toAsciiDigits(b.trainees_count || '');
    const trainingExperienceDesc = String(b.training_experience_desc || '').trim();
    const hasTotCertificate = String(b.has_tot_certificate || 'لا').trim();
    const hasProfessionalCerts = String(b.has_professional_certs || 'لا').trim();

    const cvFileUrl = String(b.cv_file_url || '').trim();
    const qualificationFileUrl = String(b.qualification_file_url || '').trim();
    const certificatesUrls = Array.isArray(b.certificates_urls)
      ? b.certificates_urls.map((u: unknown) => String(u || '').trim()).filter(Boolean)
      : [];
    const totCertificateUrl = String(b.tot_certificate_url || '').trim();
    const portfolioUrl = sanitizeHttpUrl(b.portfolio_url);

    const proposedProgramTitle = String(b.proposed_program_title || '').trim();
    const proposedProgramDesc = String(b.proposed_program_desc || '').trim();
    const trainingObjectives = String(b.training_objectives || '').trim();
    const proposedHours = toAsciiDigits(b.proposed_hours || '');
    const programTargetAudience = String(b.program_target_audience || '').trim();
    const deliveryMode = String(b.delivery_mode || '').trim();

    const declareAccuracy = b.declaration_accuracy === true || b.declaration_accuracy === 1;
    const declareReview = b.declaration_review === true || b.declaration_review === 1;
    const declareStandards = b.declaration_standards === true || b.declaration_standards === 1;
    const directoryConsent = b.directory_consent === true || b.directory_consent === 1 ? 1 : 0;

    if (
      !fullName ||
      !birthDate ||
      !nationalId ||
      !governorate ||
      !address ||
      !phone ||
      !whatsapp ||
      !email ||
      !qualification ||
      !academicSpecialization ||
      !universityInstitution ||
      !academicDegree ||
      !currentJob ||
      !mainSpecialization ||
      !yearsOfExperience ||
      !trainingExperienceDesc ||
      !proposedProgramTitle ||
      !proposedProgramDesc ||
      !trainingObjectives ||
      !proposedHours ||
      !programTargetAudience ||
      !deliveryMode
    ) {
      res.status(400).json({ error: 'يرجى استيفاء جميع الحقول الأساسية المطلوبة في استمارة المدربين' });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
      return;
    }

    const parsedNid = parseEgyptianNationalIdServer(nationalId);
    if (!parsedNid) {
      res.status(400).json({ error: 'الرقم القومي غير صحيح — يجب أن يتكون من 14 رقمًا مصريًا صحيحًا' });
      return;
    }

    if (!cvFileUrl || !qualificationFileUrl) {
      res.status(400).json({ error: 'يرجى رفع السيرة الذاتية (PDF) وصورة المؤهل الدراسي لإتمام الطلب' });
      return;
    }

    if (!declareAccuracy || !declareReview || !declareStandards) {
      res.status(400).json({ error: 'يجب الموافقة على جميع الإقرارات والتعهدات المهنية الثلاثة لإرسال الطلب' });
      return;
    }

    if (String(b.portfolio_url || '').trim() && !portfolioUrl) {
      res.status(400).json({ error: 'رابط نماذج الأعمال غير صالح — يجب أن يبدأ بـ https:// أو http://' });
      return;
    }

    // Prevent duplicate active trainer applications (separate from regular membership_applications)
    const existingActive = db
      .prepare(
        `SELECT application_number, status
         FROM trainer_applications
         WHERE status != 'rejected'
           AND (lower(email) = lower(?) OR phone = ? OR national_id_number = ?)
         ORDER BY id DESC LIMIT 1`
      )
      .get(email, phone, nationalId) as { application_number: string; status: string } | undefined;

    if (existingActive) {
      res.status(409).json({
        error: `يوجد طلب مدرب مسجل بالفعل بنفس البيانات برقم (${existingActive.application_number}). يمكنكم متابعة حالة الطلب باستخدام الرقم المرجعي.`
      });
      return;
    }

    const appNumber = generateSafeCode('TRN-APP');

    const insertTx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO trainer_applications (
            application_number, full_name, birth_date, national_id_number, governorate, address,
            phone, whatsapp, email, qualification, academic_specialization, university_institution,
            academic_degree, current_job, main_specialization, additional_specializations_json,
            years_of_experience, worked_as_trainer_before, previous_training_entities, target_age_groups,
            trainees_count, training_experience_desc, has_tot_certificate, has_professional_certs,
            cv_file_url, qualification_file_url, certificates_urls_json, tot_certificate_url, portfolio_url,
            proposed_program_title, proposed_program_desc, training_objectives, proposed_hours,
            program_target_audience, delivery_mode, declaration_accuracy, declaration_review,
            declaration_standards, directory_consent, status
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, ?, 'new'
          )`
        )
        .run(
          appNumber,
          fullName,
          birthDate,
          nationalId,
          governorate,
          address,
          phone,
          whatsapp,
          email,
          qualification,
          academicSpecialization,
          universityInstitution,
          academicDegree,
          currentJob,
          mainSpecialization,
          JSON.stringify(additionalSpecs),
          yearsOfExperience,
          workedAsTrainerBefore,
          previousTrainingEntities,
          targetAgeGroups,
          traineesCount,
          trainingExperienceDesc,
          hasTotCertificate,
          hasProfessionalCerts,
          cvFileUrl,
          qualificationFileUrl,
          JSON.stringify(certificatesUrls),
          totCertificateUrl,
          portfolioUrl,
          proposedProgramTitle,
          proposedProgramDesc,
          trainingObjectives,
          proposedHours,
          programTargetAudience,
          deliveryMode,
          directoryConsent
        );

      const newId = Number(info.lastInsertRowid);
      db.prepare(
        `INSERT INTO trainer_status_logs (trainer_application_id, old_status, new_status, notes, actor_email)
         VALUES (?, '', 'new', 'تم تسجيل طلب انضمام جديد لفريق المدربين المعتمدين', 'applicant')`
      ).run(newId);

      return newId;
    });

    const appId = insertTx();

    createAdminNotification({
      targetRole: 'training_manager',
      titleAr: 'طلب مدرب معتمد جديد للمراجعة',
      messageAr: `تقدم ${fullName} للتسجيل كمدرب في تخصص (${mainSpecialization}) — رقم ${appNumber}`,
      refType: 'trainer_application',
      refId: appNumber,
      linkTab: 'trainers',
      linkUrl: '/admin?tab=trainers',
      dedupKey: `trainer_app:${appNumber}`
    });

    broadcastLiveSync('trainers');

    // Dispatch applicant confirmation + admin email alert asynchronously without blocking failure
    void sendTrainerApplicationReceivedEmails({
      applicantName: fullName,
      applicantEmail: email,
      applicationNumber: appNumber,
      mainSpecialization,
      governorate,
      phone,
      proposedProgramTitle
    });

    res.status(201).json({
      success: true,
      id: appId,
      application_number: appNumber,
      status: 'new',
      status_label: STATUS_LABELS_AR.new,
      message:
        'تم استلام طلب الانضمام إلى فريق المدربين المعتمدين بنجاح وحُفظ بحالة (طلب جديد). سيصلك بريد إلكتروني بتأكيد الطلب ومتابعة مراحل المراجعة والتقييم الفني.'
    });
  } catch (err) {
    console.error('Error in POST /api/public/trainers/apply:', err);
    res.status(500).json({ error: 'حدث خطأ أثناء تسجيل طلب المدرب، يرجى المحاولة مرة أخرى' });
  }
});

// Public safe status tracker (requires BOTH application_number and phone; never exposes files or national ID)
publicTrainersRouter.get('/status', (req: Request, res: Response) => {
  const code = String(req.query.code || '').trim().toUpperCase();
  const phone = toAsciiDigits(req.query.phone || '');
  if (!code || !phone) {
    res.status(400).json({ error: 'يرجى إدخال رقم الطلب المرجعي ورقم الهاتف المسجل' });
    return;
  }

  const row = db
    .prepare(
      `SELECT ta.application_number, ta.full_name, ta.main_specialization, ta.proposed_program_title,
              ta.status, ta.admin_notes, ta.created_at, ta.reviewed_at,
              tp.trainer_number, tp.card_number, tp.accrediting_body
       FROM trainer_applications ta
       LEFT JOIN trainer_profiles tp ON tp.application_id = ta.id
       WHERE upper(ta.application_number) = ? AND (ta.phone = ? OR ta.whatsapp = ?)`
    )
    .get(code, phone, phone) as any;

  if (!row) {
    res.status(404).json({ error: 'لم يتم العثور على طلب مدرب مطابق لهذه البيانات' });
    return;
  }

  res.json({
    application: {
      application_number: row.application_number,
      full_name: row.full_name,
      main_specialization: row.main_specialization,
      proposed_program_title: row.proposed_program_title,
      status: row.status,
      status_label: STATUS_LABELS_AR[row.status] || row.status,
      admin_notes: row.admin_notes,
      created_at: row.created_at,
      reviewed_at: row.reviewed_at
    },
    trainerProfile:
      row.status === 'approved' && row.trainer_number
        ? {
            trainer_number: row.trainer_number,
            card_number: row.card_number,
            accrediting_body: row.accrediting_body || DEFAULT_ACCREDITING_BODY
          }
        : null
  });
});

// Public Certified Trainers Directory (strictly approved AND consented to directory listing)
publicTrainersRouter.get('/directory', (_req: Request, res: Response) => {
  const trainers = db
    .prepare(
      `SELECT trainer_number, card_number, full_name, governorate, qualification, academic_degree,
              current_job, main_specialization, additional_specializations_json,
              years_of_experience, bio, proposed_program_title, accrediting_body, approved_at
       FROM trainer_profiles
       WHERE status = 'approved' AND directory_consent = 1 AND is_listed_in_directory = 1
       ORDER BY approved_at DESC, id DESC`
    )
    .all() as any[];

  res.json(
    trainers.map((tr) => ({
      ...tr,
      additional_specializations: (() => {
        try {
          return JSON.parse(tr.additional_specializations_json || '[]');
        } catch {
          return [];
        }
      })()
    }))
  );
});

// Public Electronic Trainer Card Verification (/api/public/trainers/verify/:code)
publicTrainersRouter.get('/verify/:code', async (req: Request, res: Response) => {
  const code = decodeURIComponent(toAsciiDigits(req.params.code || '')).trim();
  if (!code) {
    res.status(400).json({ error: 'الاسم أو كود التحقق مطلوب' });
    return;
  }

  let profile = db
    .prepare(
      `SELECT id, trainer_number, card_number, qr_token, full_name, governorate,
              academic_degree, current_job, main_specialization, additional_specializations_json,
              years_of_experience, accrediting_body, status, approved_at
       FROM trainer_profiles
       WHERE upper(trainer_number) = upper(?)
          OR upper(card_number) = upper(?)
          OR lower(qr_token) = lower(?)
       LIMIT 1`
    )
    .get(code, code, code) as any;

  let matchedTrainers: any[] = [];
  if (!profile && code.length >= 2) {
    const allTrainers = db
      .prepare(
        `SELECT id, trainer_number, card_number, qr_token, full_name, governorate,
                academic_degree, current_job, main_specialization, additional_specializations_json,
                years_of_experience, accrediting_body, status, approved_at
         FROM trainer_profiles
         WHERE status = 'approved'
         ORDER BY id DESC`
      )
      .all() as any[];

    const ranked = rankVerificationMatches(allTrainers, code, (r) => ({
      name: r.full_name,
      codes: [r.trainer_number, r.card_number, r.qr_token]
    }), { minNameLength: 2, limit: 20 });

    if (ranked.length > 0) {
      profile = ranked[0].record;
      matchedTrainers = ranked.map((r) => ({
        trainer_number: r.record.trainer_number,
        card_number: r.record.card_number,
        full_name: r.record.full_name,
        main_specialization: r.record.main_specialization
      }));
    }
  }

  if (!profile) {
    res.status(404).json({ valid: false, error: 'بطاقة المدرب غير موجودة أو غير معتمدة' });
    return;
  }

  const isValid = profile.status === 'approved';
  const baseUrl = resolveBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify?trainer=${encodeURIComponent(profile.trainer_number)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });

  res.json({
    valid: isValid,
    statusLabel: isValid ? 'مدرب معتمد ساري' : profile.status === 'suspended' ? 'اعتماد موقوف' : 'غير نشط',
    matches: matchedTrainers,
    matchCount: matchedTrainers.length || 1,
    trainer: {
      trainer_number: profile.trainer_number,
      card_number: profile.card_number,
      full_name: profile.full_name,
      governorate: profile.governorate,
      academic_degree: profile.academic_degree,
      current_job: profile.current_job,
      main_specialization: profile.main_specialization,
      additional_specializations: (() => {
        try {
          return JSON.parse(profile.additional_specializations_json || '[]');
        } catch {
          return [];
        }
      })(),
      years_of_experience: profile.years_of_experience,
      accrediting_body: profile.accrediting_body || DEFAULT_ACCREDITING_BODY,
      status: profile.status,
      approved_at: profile.approved_at
    },
    qrDataUrl,
    verifyUrl
  });
});

// ==================== ADMIN ROUTES ====================
adminTrainersRouter.use(requireAuth);
adminTrainersRouter.use(requireAnyPermission(['trainings', 'applications', 'lms:instructors']));

// Securely serve private trainer applicant files ONLY to authorized admins
adminTrainersRouter.get('/files/:filename', (req: AuthedRequest, res: Response) => {
  const safeName = path.basename(String(req.params.filename || '').trim());
  if (!safeName || safeName !== req.params.filename || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
    res.status(400).json({ error: 'اسم ملف غير صالح' });
    return;
  }

  const targetPath = path.resolve(PRIVATE_TRAINERS_DIR, safeName);
  if (!targetPath.startsWith(PRIVATE_TRAINERS_DIR + path.sep)) {
    res.status(403).json({ error: 'وصول غير مصرح به' });
    return;
  }

  const ext = path.extname(safeName).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp'
  };
  const contentType = mimeMap[ext] || 'application/octet-stream';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
  res.setHeader('Cache-Control', 'private, no-store');

  if (fs.existsSync(targetPath)) {
    res.sendFile(targetPath);
    return;
  }

  const blobRow = db
    .prepare('SELECT mime_type, data_blob FROM persistent_media_blobs WHERE public_url = ? LIMIT 1')
    .get(`/private_trainers/${safeName}`) as { mime_type?: string; data_blob?: Buffer } | undefined;

  if (blobRow?.data_blob) {
    res.setHeader('Content-Type', blobRow.mime_type || contentType);
    res.send(blobRow.data_blob);
    return;
  }

  res.status(404).json({ error: 'المستند غير موجود' });
});

// List trainer applications + filters + live statistics
adminTrainersRouter.get('/applications', (req: AuthedRequest, res: Response) => {
  const search = String(req.query.q || req.query.search || '').trim();
  const status = String(req.query.status || '').trim();
  const governorate = String(req.query.governorate || '').trim();
  const specialization = String(req.query.specialization || '').trim();

  let sql = `SELECT ta.*, tp.trainer_number, tp.card_number, tp.accrediting_body, tp.is_listed_in_directory
             FROM trainer_applications ta
             LEFT JOIN trainer_profiles tp ON tp.application_id = ta.id
             WHERE 1=1`;
  const params: unknown[] = [];

  if (status && status !== 'all') {
    sql += ' AND ta.status = ?';
    params.push(status);
  }
  if (governorate && governorate !== 'all') {
    sql += ' AND ta.governorate = ?';
    params.push(governorate);
  }
  if (specialization && specialization !== 'all') {
    sql += ' AND (ta.main_specialization = ? OR ta.additional_specializations_json LIKE ?)';
    params.push(specialization, `%${specialization}%`);
  }
  if (search) {
    sql += ` AND (
      ta.full_name LIKE ? OR ta.phone LIKE ? OR ta.whatsapp LIKE ? OR ta.email LIKE ? OR
      ta.application_number LIKE ? OR ta.main_specialization LIKE ? OR ta.proposed_program_title LIKE ?
    )`;
    const qLike = `%${search}%`;
    params.push(qLike, qLike, qLike, qLike, qLike, qLike, qLike);
  }

  sql += ' ORDER BY ta.created_at DESC, ta.id DESC';
  const rows = db.prepare(sql).all(...params) as any[];

  const allStatsRows = db.prepare('SELECT status, governorate, main_specialization FROM trainer_applications').all() as any[];
  const byStatus: Record<string, number> = {};
  for (const s of TRAINER_STATUSES) byStatus[s] = 0;
  const byGovernorate: Record<string, number> = {};
  const bySpecialization: Record<string, number> = {};

  for (const r of allStatsRows) {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    if (r.governorate) byGovernorate[r.governorate] = (byGovernorate[r.governorate] || 0) + 1;
    if (r.main_specialization) bySpecialization[r.main_specialization] = (bySpecialization[r.main_specialization] || 0) + 1;
  }

  const approvedProfilesCount = (
    db.prepare("SELECT COUNT(*) as c FROM trainer_profiles WHERE status = 'approved'").get() as { c: number }
  ).c;

  const formatted = rows.map((r) => ({
    ...r,
    status_label: STATUS_LABELS_AR[r.status] || r.status,
    additional_specializations: (() => {
      try {
        return JSON.parse(r.additional_specializations_json || '[]');
      } catch {
        return [];
      }
    })(),
    certificates_urls: (() => {
      try {
        return JSON.parse(r.certificates_urls_json || '[]');
      } catch {
        return [];
      }
    })()
  }));

  res.json({
    applications: formatted,
    stats: {
      total: allStatsRows.length,
      approvedProfilesCount,
      byStatus,
      byGovernorate,
      bySpecialization,
      smtpConfigured: isSmtpConfigured()
    }
  });
});

// Single trainer application detail + status logs + email dispatch logs
adminTrainersRouter.get('/applications/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT ta.*, tp.trainer_number, tp.card_number, tp.qr_token, tp.accrediting_body,
              tp.is_listed_in_directory, tp.status as profile_status, tp.approved_at
       FROM trainer_applications ta
       LEFT JOIN trainer_profiles tp ON tp.application_id = ta.id
       WHERE ta.id = ?`
    )
    .get(id) as any;

  if (!row) {
    res.status(404).json({ error: 'طلب المدرب غير موجود' });
    return;
  }

  const logs = db
    .prepare('SELECT * FROM trainer_status_logs WHERE trainer_application_id = ? ORDER BY id DESC')
    .all(id);

  const emails = db
    .prepare('SELECT * FROM email_logs WHERE related_ref = ? ORDER BY id DESC LIMIT 20')
    .all(row.application_number);

  res.json({
    application: {
      ...row,
      status_label: STATUS_LABELS_AR[row.status] || row.status,
      additional_specializations: (() => {
        try {
          return JSON.parse(row.additional_specializations_json || '[]');
        } catch {
          return [];
        }
      })(),
      certificates_urls: (() => {
        try {
          return JSON.parse(row.certificates_urls_json || '[]');
        } catch {
          return [];
        }
      })()
    },
    logs,
    emails
  });
});

// Review, update status, record interview/evaluation, or approve & generate electronic trainer card
adminTrainersRouter.patch('/applications/:id/status', async (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM trainer_applications WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'طلب المدرب غير موجود' });
    return;
  }

  const b = req.body || {};
  const newStatus = String(b.status || existing.status).trim();
  if (!TRAINER_STATUSES.includes(newStatus as any)) {
    res.status(400).json({ error: 'حالة الاعتماد غير صالحة' });
    return;
  }

  const adminNotes = b.admin_notes !== undefined ? String(b.admin_notes || '').trim() : existing.admin_notes;
  const interviewNotes = b.interview_notes !== undefined ? String(b.interview_notes || '').trim() : existing.interview_notes;
  const evaluationScore = b.evaluation_score !== undefined ? String(b.evaluation_score || '').trim() : existing.evaluation_score;
  const accreditingBody = String(b.accrediting_body || DEFAULT_ACCREDITING_BODY).trim() || DEFAULT_ACCREDITING_BODY;
  const listInDirectory =
    b.is_listed_in_directory !== undefined
      ? Boolean(b.is_listed_in_directory)
      : Boolean(existing.directory_consent);

  const actor = req.user?.email || 'admin';
  let createdProfile: any = null;

  const tx = db.transaction(() => {
    let trainerProfileId = existing.trainer_profile_id || null;

    if (newStatus === 'approved') {
      const existingProfile = db
        .prepare('SELECT * FROM trainer_profiles WHERE application_id = ?')
        .get(existing.id) as any;

      if (existingProfile) {
        db.prepare(
          `UPDATE trainer_profiles
           SET status = 'approved',
               accrediting_body = ?,
               is_listed_in_directory = CASE WHEN directory_consent = 1 THEN ? ELSE 0 END,
               approved_by = ?,
               approved_at = COALESCE(NULLIF(approved_at, ''), datetime('now')),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(accreditingBody, listInDirectory ? 1 : 0, actor, existingProfile.id);
        createdProfile = db.prepare('SELECT * FROM trainer_profiles WHERE id = ?').get(existingProfile.id);
      } else {
        const trainerNumber = generateNextTrainerNumber();
        const cardNumber = generateSafeCode('TRN-CARD');
        const qrToken = crypto.randomBytes(12).toString('hex');
        const canList = existing.directory_consent === 1 && listInDirectory ? 1 : 0;

        const pInfo = db
          .prepare(
            `INSERT INTO trainer_profiles (
              application_id, trainer_number, card_number, qr_token, full_name, email, phone, whatsapp,
              governorate, qualification, academic_degree, current_job, main_specialization,
              additional_specializations_json, years_of_experience, bio, proposed_program_title,
              accrediting_body, status, directory_consent, is_listed_in_directory, approved_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)`
          )
          .run(
            existing.id,
            trainerNumber,
            cardNumber,
            qrToken,
            existing.full_name,
            existing.email,
            existing.phone,
            existing.whatsapp,
            existing.governorate,
            existing.qualification,
            existing.academic_degree,
            existing.current_job,
            existing.main_specialization,
            existing.additional_specializations_json,
            existing.years_of_experience,
            existing.training_experience_desc,
            existing.proposed_program_title,
            accreditingBody,
            existing.directory_consent ? 1 : 0,
            canList,
            actor
          );
        trainerProfileId = Number(pInfo.lastInsertRowid);
        createdProfile = db.prepare('SELECT * FROM trainer_profiles WHERE id = ?').get(trainerProfileId);
      }
    }

    db.prepare(
      `UPDATE trainer_applications
       SET status = ?, admin_notes = ?, interview_notes = ?, evaluation_score = ?,
           reviewed_by = ?, reviewed_at = datetime('now'),
           trainer_profile_id = COALESCE(?, trainer_profile_id),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(newStatus, adminNotes, interviewNotes, evaluationScore, actor, trainerProfileId, id);

    db.prepare(
      `INSERT INTO trainer_status_logs (
         trainer_application_id, old_status, new_status, notes, interview_notes, evaluation_score, actor_email
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, existing.status, newStatus, adminNotes, interviewNotes, evaluationScore, actor);
  });

  tx();

  let emailResult: { sent: boolean; deliveryStatus: string; errorMessage?: string } = {
    sent: false,
    deliveryStatus: 'skipped'
  };

  if (existing.status !== newStatus || b.send_notification_email !== false) {
    emailResult = await sendTrainerStatusUpdateEmail({
      applicantName: existing.full_name,
      applicantEmail: existing.email,
      applicationNumber: existing.application_number,
      newStatus,
      adminNotes,
      interviewNotes,
      trainerNumber: createdProfile?.trainer_number,
      cardNumber: createdProfile?.card_number,
      accreditingBody: createdProfile?.accrediting_body || accreditingBody
    });
  }

  logAudit(req, 'update_trainer_application_status', 'trainer_application', id, {
    application_number: existing.application_number,
    old_status: existing.status,
    new_status: newStatus,
    trainer_number: createdProfile?.trainer_number || null,
    email_status: emailResult.deliveryStatus
  });

  broadcastLiveSync('trainers');

  res.json({
    success: true,
    status: newStatus,
    status_label: STATUS_LABELS_AR[newStatus] || newStatus,
    trainerProfile: createdProfile,
    emailResult
  });
});

// List accredited electronic trainer profiles
adminTrainersRouter.get('/profiles', (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM trainer_profiles ORDER BY approved_at DESC, id DESC')
    .all() as any[];

  res.json(
    rows.map((r) => ({
      ...r,
      additional_specializations: (() => {
        try {
          return JSON.parse(r.additional_specializations_json || '[]');
        } catch {
          return [];
        }
      })()
    }))
  );
});

// List trainer email dispatch logs
adminTrainersRouter.get('/email-logs', (_req: AuthedRequest, res: Response) => {
  const logs = db
    .prepare(
      `SELECT * FROM email_logs
       WHERE category LIKE 'trainer_%' OR related_ref LIKE 'TRN-%'
       ORDER BY id DESC LIMIT 100`
    )
    .all();
  res.json({ logs, smtpConfigured: isSmtpConfigured() });
});

// Update certified trainer profile status or public directory listing
adminTrainersRouter.patch('/profiles/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM trainer_profiles WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'ملف المدرب غير موجود' });
    return;
  }

  const b = req.body || {};
  const allowedProfileStatuses = ['approved', 'suspended', 'inactive'];
  const nextStatus = allowedProfileStatuses.includes(String(b.status)) ? String(b.status) : existing.status;
  const nextConsent =
    b.directory_consent !== undefined ? (b.directory_consent ? 1 : 0) : existing.directory_consent;
  const nextListed =
    nextConsent === 1 && b.is_listed_in_directory !== undefined
      ? b.is_listed_in_directory
        ? 1
        : 0
      : nextConsent === 0
        ? 0
        : existing.is_listed_in_directory;
  const nextBody =
    b.accrediting_body !== undefined ? String(b.accrediting_body || DEFAULT_ACCREDITING_BODY).trim() : existing.accrediting_body;

  db.prepare(
    `UPDATE trainer_profiles
     SET status = ?, directory_consent = ?, is_listed_in_directory = ?, accrediting_body = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextStatus, nextConsent, nextListed, nextBody, id);

  logAudit(req, 'update_trainer_profile', 'trainer_profile', id, {
    trainer_number: existing.trainer_number,
    status: nextStatus,
    is_listed_in_directory: nextListed
  });

  broadcastLiveSync('trainers');
  res.json({ success: true, profile: db.prepare('SELECT * FROM trainer_profiles WHERE id = ?').get(id) });
});

// Export all trainer applications & accredited trainers to Excel (.xlsx)
adminTrainersRouter.get('/export.xlsx', async (req: AuthedRequest, res: Response) => {
  try {
    const status = String(req.query.status || '').trim();
    const governorate = String(req.query.governorate || '').trim();

    let sql = `SELECT ta.*, tp.trainer_number, tp.card_number, tp.accrediting_body
               FROM trainer_applications ta
               LEFT JOIN trainer_profiles tp ON tp.application_id = ta.id
               WHERE 1=1`;
    const params: unknown[] = [];
    if (status && status !== 'all') {
      sql += ' AND ta.status = ?';
      params.push(status);
    }
    if (governorate && governorate !== 'all') {
      sql += ' AND ta.governorate = ?';
      params.push(governorate);
    }
    sql += ' ORDER BY ta.created_at DESC, ta.id DESC';

    const apps = db.prepare(sql).all(...params) as any[];
    const profiles = db.prepare('SELECT * FROM trainer_profiles ORDER BY id DESC').all() as any[];

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Safe Digital Generation Platform';

    const wsApps = wb.addWorksheet('طلبات المدربين', { views: [{ rightToLeft: true }] });
    wsApps.columns = [
      { header: 'رقم الطلب', key: 'application_number', width: 20 },
      { header: 'الحالة', key: 'status_label', width: 20 },
      { header: 'رقم المدرب المعتمد', key: 'trainer_number', width: 18 },
      { header: 'الاسم الرباعي', key: 'full_name', width: 28 },
      { header: 'تاريخ الميلاد', key: 'birth_date', width: 14 },
      { header: 'الرقم القومي', key: 'national_id_number', width: 18 },
      { header: 'المحافظة', key: 'governorate', width: 16 },
      { header: 'العنوان', key: 'address', width: 28 },
      { header: 'رقم الهاتف', key: 'phone', width: 16 },
      { header: 'رقم واتساب', key: 'whatsapp', width: 16 },
      { header: 'البريد الإلكتروني', key: 'email', width: 28 },
      { header: 'المؤهل الدراسي', key: 'qualification', width: 20 },
      { header: 'التخصص الدراسي', key: 'academic_specialization', width: 22 },
      { header: 'الجامعة / المؤسسة', key: 'university_institution', width: 24 },
      { header: 'الدرجة العلمية', key: 'academic_degree', width: 18 },
      { header: 'الوظيفة الحالية', key: 'current_job', width: 22 },
      { header: 'التخصص التدريبي الرئيسي', key: 'main_specialization', width: 26 },
      { header: 'التخصصات الإضافية', key: 'additional_specializations_text', width: 32 },
      { header: 'سنوات الخبرة', key: 'years_of_experience', width: 14 },
      { header: 'سبق العمل كمدرب', key: 'worked_as_trainer_before', width: 16 },
      { header: 'جهات التدريب السابقة', key: 'previous_training_entities', width: 28 },
      { header: 'الفئات العمرية', key: 'target_age_groups', width: 22 },
      { header: 'عدد المتدربين السابقين', key: 'trainees_count', width: 18 },
      { header: 'شهادة TOT', key: 'has_tot_certificate', width: 14 },
      { header: 'شهادات مهنية', key: 'has_professional_certs', width: 14 },
      { header: 'عنوان البرنامج المقترح', key: 'proposed_program_title', width: 28 },
      { header: 'الساعات المقترحة', key: 'proposed_hours', width: 14 },
      { header: 'الفئة المستهدفة', key: 'program_target_audience', width: 24 },
      { header: 'أسلوب التدريب', key: 'delivery_mode', width: 14 },
      { header: 'التقييم الفني', key: 'evaluation_score', width: 14 },
      { header: 'ملاحظات المقابلة', key: 'interview_notes', width: 28 },
      { header: 'ملاحظات الإدارة', key: 'admin_notes', width: 28 },
      { header: 'تاريخ التقديم', key: 'created_at', width: 20 }
    ];

    const header1 = wsApps.getRow(1);
    header1.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
    header1.alignment = { vertical: 'middle', horizontal: 'center' };

    for (const r of apps) {
      let addSpecs = '';
      try {
        addSpecs = (JSON.parse(r.additional_specializations_json || '[]') as string[]).join('، ');
      } catch {
        addSpecs = '';
      }
      wsApps.addRow({
        ...r,
        status_label: STATUS_LABELS_AR[r.status] || r.status,
        trainer_number: r.trainer_number || '-',
        additional_specializations_text: addSpecs
      });
    }

    const wsProfiles = wb.addWorksheet('المدربون المعتمدون', { views: [{ rightToLeft: true }] });
    wsProfiles.columns = [
      { header: 'رقم المدرب', key: 'trainer_number', width: 18 },
      { header: 'رقم البطاقة', key: 'card_number', width: 20 },
      { header: 'الاسم الكامل', key: 'full_name', width: 28 },
      { header: 'التخصص الرئيسي', key: 'main_specialization', width: 26 },
      { header: 'المحافظة', key: 'governorate', width: 16 },
      { header: 'سنوات الخبرة', key: 'years_of_experience', width: 14 },
      { header: 'جهة الاعتماد', key: 'accrediting_body', width: 34 },
      { header: 'الحالة', key: 'status_label', width: 14 },
      { header: 'ظاهر بالدليل العام', key: 'listed_label', width: 18 },
      { header: 'تاريخ الاعتماد', key: 'approved_at', width: 20 }
    ];

    const header2 = wsProfiles.getRow(1);
    header2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    header2.alignment = { vertical: 'middle', horizontal: 'center' };

    for (const p of profiles) {
      wsProfiles.addRow({
        ...p,
        status_label: p.status === 'approved' ? 'معتمد' : p.status === 'suspended' ? 'موقوف' : 'غير نشط',
        listed_label: p.is_listed_in_directory ? 'نعم' : 'لا'
      });
    }

    logAudit(req, 'export_trainers_xlsx', 'trainer_application', 'bulk', {
      applicationsCount: apps.length,
      profilesCount: profiles.length
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="sdg-certified-trainers.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('export trainers xlsx error:', err);
    res.status(500).json({ error: 'تعذر تصدير بيانات المدربين إلى Excel' });
  }
});
