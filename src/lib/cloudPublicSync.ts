import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { maskEgyptianNationalId } from './egyptianNationalId';
import { db } from '../firebase';

const cleanDocId = (raw: unknown): string =>
  String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 80);

const strCap = (val: unknown, maxLen: number): string => {
  const s = String(val ?? '').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
};

const normStatus = (val: unknown): 'new' | 'pending' | 'accepted' | 'rejected' | 'needs_info' => {
  const s = String(val ?? '').trim();
  if (s === 'new' || s === 'pending' || s === 'accepted' || s === 'rejected' || s === 'needs_info') return s;
  return 'new';
};

const normTrack = (val: unknown, wants: boolean): 'none' | 'pending' | 'approved' | 'rejected' => {
  const s = String(val ?? '').trim();
  if (s === 'none' || s === 'pending' || s === 'approved' || s === 'rejected') return s;
  return wants ? 'pending' : 'none';
};

export async function pushPublicJoinToCloudInbox(input: Record<string, unknown>): Promise<boolean> {
  try {
    const applicationNumber = cleanDocId(input.application_number || input.applicationNumber);
    const fullName = strCap(input.full_name || input.fullName, 200);
    if (!applicationNumber || !fullName) return false;

    const wantsTraining = Boolean(input.wants_training_team ?? input.wantsTrainingTeam);
    const wantsAdmin = Boolean(input.wants_admin_role ?? input.wantsAdminRole);
    const prefCommitteeId = Number(input.preferred_committee_id ?? input.preferredCommitteeId);

    const payload: Record<string, unknown> = {
      applicationNumber,
      memberNumber: strCap(input.member_number || input.memberNumber, 64),
      cardNumber: strCap(input.card_number || input.cardNumber, 80),
      qrToken: strCap(input.qr_token || input.qrToken, 128),
      fullName,
      age: strCap(input.age, 16),
      governorate: strCap(input.governorate, 120),
      area: strCap(input.area, 120),
      phone: strCap(input.phone, 40),
      whatsapp: strCap(input.whatsapp, 40),
      email: strCap(input.email, 160),
      nationalIdNumber: maskEgyptianNationalId(String(input.national_id_number || input.nationalIdNumber || '')),
      qualification: strCap(input.qualification, 160),
      universitySchool: strCap(input.university_school || input.universitySchool, 200),
      major: strCap(input.major, 160),
      graduationYear: strCap(input.graduation_year || input.graduationYear, 40),
      ...(Number.isFinite(prefCommitteeId) && prefCommitteeId > 0 ? { preferredCommitteeId: prefCommitteeId } : {}),
      committeeName: strCap(input.committee_name || input.committeeName, 180),
      experiences: strCap(input.experiences, 2500),
      skills: strCap(input.skills, 2500),
      reason: strCap(input.reason, 2500),
      availability: strCap(input.availability, 200),
      aboutYourself: strCap(input.about_yourself || input.aboutYourself, 2500),
      aboutInitiative: strCap(input.about_initiative || input.aboutInitiative, 2500),
      learningGoals: strCap(input.learning_goals || input.learningGoals, 2500),
      commitmentLevel: strCap(input.commitment_level || input.commitmentLevel, 160),
      previousInitiatives: strCap(input.previous_initiatives || input.previousInitiatives, 2500),
      conflictHandling: strCap(input.conflict_handling || input.conflictHandling, 2500),
      distinctiveQualities: strCap(input.distinctive_qualities || input.distinctiveQualities, 2500),
      inquiriesNotes: strCap(input.inquiries_notes || input.inquiriesNotes, 2500),
      wantsTrainingTeam: wantsTraining,
      trainingSpecialization: strCap(input.training_specialization || input.trainingSpecialization, 240),
      trainingExperienceYears: strCap(input.training_experience_years || input.trainingExperienceYears, 60),
      trainerRequestStatus: normTrack(input.trainer_request_status ?? input.trainerRequestStatus, wantsTraining),
      wantsAdminRole: wantsAdmin,
      requestedAdminRole: strCap(input.requested_admin_role || input.requestedAdminRole, 180),
      requestedAdminDepartment: strCap(input.requested_admin_department || input.requestedAdminDepartment, 180),
      requestedAdminGovernorate: strCap(input.requested_admin_governorate || input.requestedAdminGovernorate, 120),
      adminLeadershipExperience: strCap(input.admin_leadership_experience || input.adminLeadershipExperience, 2000),
      adminSkillsSummary: strCap(input.admin_skills_summary || input.adminSkillsSummary, 2000),
      adminRoleMotivation: strCap(input.admin_role_motivation || input.adminRoleMotivation, 2000),
      adminRoleRequestStatus: normTrack(input.admin_role_request_status ?? input.adminRoleRequestStatus, wantsAdmin),
      status: normStatus(input.status),
      originSite: typeof window !== 'undefined' ? strCap(window.location.origin, 200) : '',
      createdAtStr: strCap(input.created_at || new Date().toISOString().replace('T', ' ').slice(0, 19), 40) || '2026-01-01',
      submittedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'public_join_inbox', applicationNumber), payload);
    return true;
  } catch (err) {
    console.warn('Cloud intake push skipped:', err);
    return false;
  }
}

export async function lookupPublicCardInCloud(rawCode: string): Promise<{
  valid: boolean;
  card: Record<string, unknown>;
  design: Record<string, unknown>;
  logos: unknown[];
  qrDataUrl: string;
  verifiedViaCloud: boolean;
} | null> {
  try {
    const trimmed = String(rawCode || '').trim();
    if (!trimmed) return null;
    const candidates = new Set<string>();
    const cleanRaw = cleanDocId(trimmed);
    if (cleanRaw) candidates.add(cleanRaw);
    const upperRaw = cleanDocId(trimmed.toUpperCase());
    if (upperRaw) candidates.add(upperRaw);
    if (/^\d+$/.test(trimmed) && trimmed.length <= 6) {
      candidates.add(trimmed.padStart(6, '0'));
    }

    for (const key of candidates) {
      if (!/^[a-zA-Z0-9_\-]+$/.test(key)) continue;
      const snap = await getDoc(doc(db, 'public_cards_index', key));
      if (snap.exists()) {
        const d = snap.data();
        const isActive = d.cardStatus === 'active' && d.memberStatus === 'active';
        let design: Record<string, unknown> = { id: 1, name: 'التصميم الرسمي' };
        let logos: unknown[] = [];
        let qrDataUrl = '';
        try {
          const tplRes = await fetch(`/api/public/card-template?code=${encodeURIComponent(String(d.memberNumber || d.cardNumber || key))}`, {
            cache: 'no-store',
          });
          if (tplRes.ok) {
            const tpl = await tplRes.json();
            if (tpl.design) design = tpl.design;
            if (Array.isArray(tpl.logos)) logos = tpl.logos;
            if (tpl.qrDataUrl) qrDataUrl = tpl.qrDataUrl;
          }
        } catch {
          // Non-fatal fallback
        }
        return {
          valid: isActive,
          verifiedViaCloud: true,
          design,
          logos,
          qrDataUrl,
          card: {
            card_number: d.cardNumber,
            member_number: d.memberNumber,
            full_name: d.fullName,
            full_name_en: d.fullNameEn || '',
            committee_name: d.committeeName || 'عضوية عامة',
            position_title: d.positionTitle || 'عضو عامل',
            governorate: d.governorate || '',
            avatar_url: d.avatarUrl || '',
            issue_date: d.issueDate || '',
            expiry_date: d.expiryDate || '',
            card_status: d.cardStatus || 'active',
            member_status: d.memberStatus || 'active',
          },
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}
