import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { apiFetch, extractApiError } from '../lib/authFetch';
import { useApp } from './AppContext';

export interface CloudMetaSummary {
  updatedByEmail: string;
  membersCount: number;
  cardsCount: number;
  applicationsCount: number;
  auditCount: number;
  committeesCount: number;
  cmsSectionsCount: number;
  sourceOrigin: string;
  updatedAtText: string;
  updatedAtMs: number;
}

interface FirebaseVaultContextValue {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  cloudMeta: CloudMetaSummary | null;
  syncing: boolean;
  restoring: boolean;
  externalSyncing: boolean;
  autoSyncActive: boolean;
  lastMessage: string;
  lastError: string;
  connectGoogleVault: () => Promise<void>;
  disconnectGoogleVault: () => Promise<void>;
  refreshCloudMeta: () => Promise<CloudMetaSummary | null>;
  syncSnapshotToCloud: (silent?: boolean) => Promise<boolean>;
  restoreFromCloudVault: (silent?: boolean, mergeUpdates?: boolean) => Promise<boolean>;
  pullExternalNow: (silent?: boolean, mergeUpdates?: boolean) => Promise<boolean>;
  syncBothWaysNow: () => Promise<void>;
  scheduleAutoSync: () => void;
}

const ALLOWED_SITE_SECTIONS = [
  'settings',
  'leadership',
  'committees_full',
  'partners',
  'join_questions',
  'news',
  'events',
  'trainings',
  'projects',
  'gallery',
  'digital_library',
  'card_designs',
  'card_logos',
  'certificates',
  'contact_messages',
] as const;

const MAX_SECTION_UTF8_BYTES = 340000;
const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  return textEncoder ? textEncoder.encode(str).length : str.length * 2;
}

function computeContentHash(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `v1_${str.length}_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

function serializeSectionRows(rows: unknown[]): { itemsJson: string; contentHash: string; itemCount: number } | null {
  let itemsJson = JSON.stringify(rows);
  if (utf8ByteLength(itemsJson) > MAX_SECTION_UTF8_BYTES) {
    // Strip oversized inline data URIs first so structured CMS content still syncs within Firestore rule limits
    const stripped = rows.map((row) => {
      if (!row || typeof row !== 'object') return row;
      const copy: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
        if (typeof v === 'string' && v.startsWith('data:') && v.length > 20000) {
          copy[k] = '';
        } else {
          copy[k] = v;
        }
      }
      return copy;
    });
    itemsJson = JSON.stringify(stripped);
  }
  if (utf8ByteLength(itemsJson) > MAX_SECTION_UTF8_BYTES || itemsJson.length < 2) {
    return null;
  }
  return {
    itemsJson,
    contentHash: computeContentHash(itemsJson),
    itemCount: Math.min(rows.length, 5000),
  };
}

const FirebaseVaultContext = createContext<FirebaseVaultContextValue | null>(null);

const cleanId = (raw: unknown, fallbackPrefix: string, idx: number | string) => {
  const s = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 120);
  return s || `${fallbackPrefix}_${idx}`;
};

const strLimit = (val: unknown, maxLen: number): string => {
  const s = String(val ?? '').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
};

const normTrackStatus = (val: unknown, wants: boolean): 'none' | 'pending' | 'approved' | 'rejected' => {
  const v = String(val ?? '').trim();
  if (v === 'approved' || v === 'rejected' || v === 'pending' || v === 'none') {
    return v;
  }
  return wants ? 'pending' : 'none';
};

const normMemberStatus = (val: unknown): 'active' | 'suspended' | 'expired' | 'archived' => {
  const v = String(val ?? '').trim();
  if (v === 'suspended' || v === 'expired' || v === 'archived' || v === 'active') return v;
  return 'active';
};

const normCardStatus = (val: unknown): 'active' | 'suspended' | 'archived' => {
  const v = String(val ?? '').trim();
  if (v === 'suspended' || v === 'archived' || v === 'active') return v;
  return 'active';
};

const normAppStatus = (val: unknown): 'new' | 'pending' | 'accepted' | 'rejected' | 'needs_info' => {
  const v = String(val ?? '').trim();
  if (v === 'new' || v === 'pending' || v === 'accepted' || v === 'rejected' || v === 'needs_info') return v;
  return 'pending';
};

function omitUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function sameComparableFields(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown> | undefined
): boolean {
  if (!existing) return false;
  const keys = new Set([...Object.keys(incoming), ...Object.keys(existing)]);
  for (const k of keys) {
    if (k === 'updatedAt' || k === 'syncedAt' || k === 'ownerUid') continue;
    if ((incoming[k] ?? undefined) !== (existing[k] ?? undefined)) {
      return false;
    }
  }
  return true;
}

export const FirebaseVaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, refreshBootstrap } = useApp();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudMeta, setCloudMeta] = useState<CloudMetaSummary | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [externalSyncing, setExternalSyncing] = useState(false);
  const [lastMessage, setLastMessage] = useState('');
  const [lastError, setLastError] = useState('');
  const syncTimerRef = useRef<number | null>(null);
  const autoCheckedRef = useRef(false);
  const lastCloudWriteAtRef = useRef(0);
  const lastLocalHydrateAtRef = useRef(0);
  const lastSeenMetaMsRef = useRef(0);
  const lastVisibilityCheckAtRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const restoreInFlightRef = useRef(false);

  const isLocalAdmin = Boolean(user?.adminRole);
  const autoSyncActive = Boolean(authReady && firebaseUser && isLocalAdmin);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const flashMsg = (msg: string) => {
    setLastError('');
    setLastMessage(msg);
    window.setTimeout(() => setLastMessage(''), 5500);
  };

  const flashErr = (msg: string) => {
    setLastMessage('');
    setLastError(msg);
  };

  const formatCloudError = useCallback((err: unknown, fallback: string): string => {
    const raw = err instanceof Error ? err.message : String(err ?? '');
    let innerMsg = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') innerMsg = parsed.error;
    } catch {
      // plain string
    }
    if (innerMsg.includes('Missing or insufficient permissions') || innerMsg.includes('permission-denied')) {
      return 'البريد المتصل بحساب جوجل غير مدرج ضمن قائمة مسؤولي السحابة المعتمدين (يرجى استخدام البريد الإداري المعتمد).';
    }
    return innerMsg || fallback;
  }, []);

  const refreshCloudMeta = useCallback(async (): Promise<{ summary: CloudMetaSummary | null; permissionDenied: boolean }> => {
    if (!auth.currentUser) return { summary: null, permissionDenied: false };
    try {
      const snap = await getDoc(doc(db, 'cloud_meta', 'latest'));
      if (!snap.exists()) {
        setCloudMeta(null);
        return { summary: null, permissionDenied: false };
      }
      const d = snap.data() || {};
      let updatedAtText = '';
      let updatedAtMs = 0;
      if (d.updatedAt && typeof d.updatedAt.toDate === 'function') {
        const dt = d.updatedAt.toDate() as Date;
        updatedAtText = dt.toISOString().replace('T', ' ').slice(0, 19);
        updatedAtMs = dt.getTime();
        if (updatedAtMs > lastSeenMetaMsRef.current) {
          lastSeenMetaMsRef.current = updatedAtMs;
        }
      }
      const summary: CloudMetaSummary = {
        updatedByEmail: String(d.updatedByEmail || ''),
        membersCount: Number(d.membersCount || 0),
        cardsCount: Number(d.cardsCount || 0),
        applicationsCount: Number(d.applicationsCount || 0),
        auditCount: Number(d.auditCount || 0),
        committeesCount: Number(d.committeesCount || 0),
        cmsSectionsCount: Number(d.cmsSectionsCount || 0),
        sourceOrigin: String(d.sourceOrigin || ''),
        updatedAtText,
        updatedAtMs,
      };
      setCloudMeta(summary);
      return { summary, permissionDenied: false };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
        flashErr(formatCloudError(error, ''));
        return { summary: null, permissionDenied: true };
      }
      handleFirestoreError(error, OperationType.GET, 'cloud_meta/latest');
    }
  }, [formatCloudError]);

  const connectGoogleVault = async () => {
    setLastError('');
    try {
      await signInWithPopup(auth, googleProvider);
      const { summary, permissionDenied } = await refreshCloudMeta();
      if (permissionDenied) return;
      flashMsg(
        summary
          ? `تم الاتصال وتفعيل المزامنة الدائمة مع السحابة (${summary.membersCount} عضو) ✓`
          : 'تم تسجيل الدخول وتفعيل المزامنة السحابية الدائمة ✓'
      );
    } catch (error: any) {
      const code = error?.code || '';
      if (code === 'auth/popup-closed-by-user') return;
      flashErr(formatCloudError(error, 'تعذر الاتصال بحساب جوجل للخزنة السحابية'));
    }
  };

  const disconnectGoogleVault = async () => {
    try {
      await signOut(auth);
      setCloudMeta(null);
      autoCheckedRef.current = false;
      flashMsg('تم فصل اتصال الخزنة السحابية.');
    } catch (error: any) {
      flashErr(error?.message || 'تعذر تسجيل الخروج من السحابة');
    }
  };

  const syncSnapshotToCloud = useCallback(
    async (silent = false): Promise<boolean> => {
      const uid = auth.currentUser?.uid;
      const email = auth.currentUser?.email || user?.email || 'admin';
      if (!uid || !isLocalAdmin) {
        if (!silent) flashErr('يجب تسجيل الدخول بحساب جوجل الإداري أولاً للمزامنة السحابية.');
        return false;
      }
      if (syncInFlightRef.current) return false;
      syncInFlightRef.current = true;
      setSyncing(true);
      if (!silent) setLastError('');

      try {
        const snapRes = await apiFetch('/api/admin/recovery/snapshot');
        if (!snapRes.ok) {
          if (!silent) flashErr(await extractApiError(snapRes, 'تعذر جلب لقطة البيانات المحلية'));
          return false;
        }
        const snap = await snapRes.json();
        const committees: any[] = Array.isArray(snap.committees) ? snap.committees : [];
        const members: any[] = Array.isArray(snap.members) ? snap.members : [];
        const cards: any[] = Array.isArray(snap.cards) ? snap.cards : [];
        const applications: any[] = Array.isArray(snap.applications) ? snap.applications : [];
        const auditLogs: any[] = Array.isArray(snap.auditLogs) ? snap.auditLogs : [];
        const siteContent: Record<string, any[]> =
          snap.siteContent && typeof snap.siteContent === 'object' ? snap.siteContent : {};

        const [exComSnap, exMemSnap, exCardSnap, exAppSnap, exAuditSnap, exPublicCardSnap, exSiteSnap] =
          await Promise.all([
            getDocs(query(collection(db, 'cloud_committees'), limit(500))),
            getDocs(query(collection(db, 'cloud_members'), limit(500))),
            getDocs(query(collection(db, 'cloud_cards'), limit(500))),
            getDocs(query(collection(db, 'cloud_applications'), limit(500))),
            getDocs(query(collection(db, 'cloud_audit'), limit(500))),
            getDocs(query(collection(db, 'public_cards_index'), limit(500))),
            getDocs(query(collection(db, 'cloud_site_content'), limit(30))),
          ]).catch((err) => handleFirestoreError(err, OperationType.LIST, 'cloud_vault_collections'));

        const exCommittees = new Map<string, any>(exComSnap.docs.map((d) => [d.id, d.data()]));
        const exMembers = new Map<string, any>(exMemSnap.docs.map((d) => [d.id, d.data()]));
        const exCards = new Map<string, any>(exCardSnap.docs.map((d) => [d.id, d.data()]));
        const exApps = new Map<string, any>(exAppSnap.docs.map((d) => [d.id, d.data()]));
        const exAuditIds = new Set<string>(exAuditSnap.docs.map((d) => d.id));
        const exPublicCards = new Map<string, any>(exPublicCardSnap.docs.map((d) => [d.id, d.data()]));
        const exSiteContent = new Map<string, any>(exSiteSnap.docs.map((d) => [d.id, d.data()]));

        const memberById = new Map<number, any>(members.map((m) => [Number(m.id), m]));

        let writeOps = 0;

        // 1. Committees
        for (const c of committees) {
          const cid = Number(c.id);
          if (!Number.isFinite(cid) || cid < 1) continue;
          const docId = `committee_${cid}`;
          const payload = {
            ownerUid: uid,
            committeeId: cid,
            slug: strLimit(c.slug || `committee-${cid}`, 100),
            nameAr: strLimit(c.name_ar || `لجنة ${cid}`, 180),
            nameEn: strLimit(c.name_en || '', 180),
            sortOrder: Number(c.sort_order || 0),
            isActive: Boolean(c.is_active ?? true),
            updatedAt: serverTimestamp(),
          };
          if (sameComparableFields(payload, exCommittees.get(docId))) continue;
          try {
            await setDoc(doc(db, 'cloud_committees', docId), payload);
            writeOps++;
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `cloud_committees/${docId}`);
          }
        }

        // 2. Members
        for (let i = 0; i < members.length; i++) {
          const m = members[i];
          const memberNumber = cleanId(m.member_number, 'MBR', m.id ?? i + 1).slice(0, 64);
          const existingDoc = exMembers.get(memberNumber);
          const wantsTraining = Boolean(m.wants_training_team);
          const wantsAdmin = Boolean(m.wants_admin_role);
          const joinedAt = existingDoc?.joinedAt
            ? String(existingDoc.joinedAt)
            : strLimit(m.joined_at || new Date().toISOString().slice(0, 10), 40);
          const rawCommitteeId = Number(m.committee_id);

          const payload = omitUndefined({
            ownerUid: uid,
            memberNumber,
            fullName: strLimit(m.full_name || memberNumber, 200),
            fullNameEn: strLimit(m.full_name_en || '', 200),
            age: strLimit(m.age || '', 16),
            governorate: strLimit(m.governorate || '', 120),
            area: strLimit(m.area || '', 120),
            phone: strLimit(m.phone || '', 40),
            whatsapp: strLimit(m.whatsapp || '', 40),
            email: strLimit(m.email || '', 160),
            nationalIdNumber: strLimit(m.national_id_number || '', 32),
            qualification: strLimit(m.qualification || '', 160),
            universitySchool: strLimit(m.university_school || '', 200),
            major: strLimit(m.major || '', 160),
            graduationYear: strLimit(m.graduation_year || '', 40),
            committeeId: Number.isFinite(rawCommitteeId) && rawCommitteeId > 0 ? rawCommitteeId : undefined,
            committeeName: strLimit(m.committee_name || '', 180),
            positionTitle: strLimit(m.position_title || 'عضو عامل', 160),
            avatarUrl: strLimit(m.avatar_url || '', 500),
            status: normMemberStatus(m.status),
            joinedAt,
            expiresAt: strLimit(m.expires_at || '', 40),
            wantsTrainingTeam: wantsTraining,
            trainingSpecialization: strLimit(m.training_specialization || '', 240),
            trainingExperienceYears: strLimit(m.training_experience_years || '', 60),
            trainerRequestStatus: normTrackStatus(m.trainer_request_status, wantsTraining),
            trainerReviewNotes: strLimit(m.trainer_review_notes || '', 500),
            wantsAdminRole: wantsAdmin,
            requestedAdminRole: strLimit(m.requested_admin_role || '', 180),
            requestedAdminDepartment: strLimit(m.requested_admin_department || '', 180),
            requestedAdminGovernorate: strLimit(m.requested_admin_governorate || '', 120),
            adminLeadershipExperience: strLimit(m.admin_leadership_experience || '', 2000),
            adminSkillsSummary: strLimit(m.admin_skills_summary || '', 2000),
            adminRoleMotivation: strLimit(m.admin_role_motivation || '', 2000),
            adminRoleRequestStatus: normTrackStatus(m.admin_role_request_status, wantsAdmin),
            approvedAdminRole: strLimit(m.approved_admin_role || '', 180),
            archivedAt: strLimit(m.archived_at || '', 40),
            archivedBy: strLimit(m.archived_by || '', 160),
            archiveReason: strLimit(m.archive_reason || '', 400),
            updatedAt: serverTimestamp(),
          });

          if (sameComparableFields(payload, existingDoc)) continue;
          try {
            await setDoc(doc(db, 'cloud_members', memberNumber), payload);
            writeOps++;
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `cloud_members/${memberNumber}`);
          }
        }

        // 3. Cards + Non-PII Public Card Index
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          const cardNumber = cleanId(c.card_number, 'CARD', c.id ?? i + 1).slice(0, 80);
          const existingDoc = exCards.get(cardNumber);
          const memberNumber = existingDoc?.memberNumber
            ? String(existingDoc.memberNumber)
            : cleanId(c.member_number, 'MBR', c.member_id ?? i + 1).slice(0, 64);
          const rawQr = strLimit(c.qr_token || `qr_${cardNumber}`, 128);
          const qrToken = rawQr.length >= 4 ? rawQr : `qr_${cardNumber}`.slice(0, 128);

          const payload = {
            ownerUid: uid,
            cardNumber,
            memberNumber,
            issueDate: strLimit(c.issue_date || '', 40),
            expiryDate: strLimit(c.expiry_date || '', 40),
            status: normCardStatus(c.status),
            qrToken,
            issuedBy: strLimit(c.issued_by || '', 160),
            designId: Math.max(1, Number(c.design_id || 1)),
            archivedAt: strLimit(c.archived_at || '', 40),
            archivedBy: strLimit(c.archived_by || '', 160),
            archiveReason: strLimit(c.archive_reason || '', 400),
            updatedAt: serverTimestamp(),
          };
          if (!sameComparableFields(payload, existingDoc)) {
            try {
              await setDoc(doc(db, 'cloud_cards', cardNumber), payload);
              writeOps++;
            } catch (err) {
              handleFirestoreError(err, OperationType.WRITE, `cloud_cards/${cardNumber}`);
            }
          }

          // Mirror non-PII verification summary for cross-site /verify lookups
          const mem = memberById.get(Number(c.member_id));
          if (mem) {
            const pubPayload = {
              ownerUid: uid,
              cardNumber,
              memberNumber,
              fullName: strLimit(mem.full_name || memberNumber, 200),
              fullNameEn: strLimit(mem.full_name_en || '', 200),
              committeeName: strLimit(mem.committee_name || 'عضوية عامة', 180),
              positionTitle: strLimit(mem.position_title || 'عضو عامل', 160),
              governorate: strLimit(mem.governorate || '', 120),
              avatarUrl: strLimit(mem.avatar_url || '', 500),
              issueDate: strLimit(c.issue_date || '', 40),
              expiryDate: strLimit(c.expiry_date || '', 40),
              cardStatus: normCardStatus(c.status),
              memberStatus: normMemberStatus(mem.status),
              updatedAt: serverTimestamp(),
            };
            for (const lookupKey of new Set([cardNumber, memberNumber])) {
              if (!sameComparableFields(pubPayload, exPublicCards.get(lookupKey))) {
                try {
                  await setDoc(doc(db, 'public_cards_index', lookupKey), pubPayload);
                  writeOps++;
                } catch (err) {
                  handleFirestoreError(err, OperationType.WRITE, `public_cards_index/${lookupKey}`);
                }
              }
            }
          }
        }

        // 4. Applications
        for (let i = 0; i < applications.length; i++) {
          const a = applications[i];
          const applicationNumber = cleanId(a.application_number, 'APP', a.id ?? i + 1).slice(0, 80);
          const existingDoc = exApps.get(applicationNumber);
          const wantsTraining = Boolean(a.wants_training_team);
          const wantsAdmin = Boolean(a.wants_admin_role);
          const createdAtStr = existingDoc?.createdAtStr
            ? String(existingDoc.createdAtStr)
            : strLimit(a.created_at || new Date().toISOString().replace('T', ' ').slice(0, 19), 40);
          const prefComId = Number(a.preferred_committee_id);
          const assignComId = Number(a.assigned_committee_id);

          const payload = omitUndefined({
            ownerUid: uid,
            applicationNumber,
            fullName: strLimit(a.full_name || applicationNumber, 200),
            age: strLimit(a.age || '', 16),
            governorate: strLimit(a.governorate || '', 120),
            area: strLimit(a.area || '', 120),
            phone: strLimit(a.phone || '', 40),
            whatsapp: strLimit(a.whatsapp || '', 40),
            email: strLimit(a.email || '', 160),
            nationalIdNumber: strLimit(a.national_id_number || '', 32),
            qualification: strLimit(a.qualification || '', 160),
            universitySchool: strLimit(a.university_school || '', 200),
            major: strLimit(a.major || '', 160),
            graduationYear: strLimit(a.graduation_year || '', 40),
            preferredCommitteeId: Number.isFinite(prefComId) && prefComId > 0 ? prefComId : undefined,
            assignedCommitteeId: Number.isFinite(assignComId) && assignComId > 0 ? assignComId : undefined,
            experiences: strLimit(a.experiences || '', 2500),
            skills: strLimit(a.skills || '', 2500),
            reason: strLimit(a.reason || '', 2500),
            availability: strLimit(a.availability || '', 200),
            aboutYourself: strLimit(a.about_yourself || '', 2500),
            aboutInitiative: strLimit(a.about_initiative || '', 2500),
            learningGoals: strLimit(a.learning_goals || '', 2500),
            commitmentLevel: strLimit(a.commitment_level || '', 160),
            previousInitiatives: strLimit(a.previous_initiatives || '', 2500),
            conflictHandling: strLimit(a.conflict_handling || '', 2500),
            distinctiveQualities: strLimit(a.distinctive_qualities || '', 2500),
            inquiriesNotes: strLimit(a.inquiries_notes || '', 2500),
            wantsTrainingTeam: wantsTraining,
            trainingSpecialization: strLimit(a.training_specialization || '', 240),
            trainingExperienceYears: strLimit(a.training_experience_years || '', 60),
            trainerRequestStatus: normTrackStatus(a.trainer_request_status, wantsTraining),
            trainerReviewNotes: strLimit(a.trainer_review_notes || '', 500),
            wantsAdminRole: wantsAdmin,
            requestedAdminRole: strLimit(a.requested_admin_role || '', 180),
            requestedAdminDepartment: strLimit(a.requested_admin_department || '', 180),
            requestedAdminGovernorate: strLimit(a.requested_admin_governorate || '', 120),
            adminLeadershipExperience: strLimit(a.admin_leadership_experience || '', 2000),
            adminSkillsSummary: strLimit(a.admin_skills_summary || '', 2000),
            adminRoleMotivation: strLimit(a.admin_role_motivation || '', 2000),
            adminRoleRequestStatus: normTrackStatus(a.admin_role_request_status, wantsAdmin),
            approvedAdminRole: strLimit(a.approved_admin_role || '', 180),
            status: normAppStatus(a.status),
            adminNotes: strLimit(a.admin_notes || '', 2000),
            reviewedBy: strLimit(a.reviewed_by || '', 160),
            reviewedAt: strLimit(a.reviewed_at || '', 40),
            createdAtStr,
            isArchived: Boolean(a.is_archived),
            archivedAt: strLimit(a.archived_at || '', 40),
            archivedBy: strLimit(a.archived_by || '', 160),
            archiveReason: strLimit(a.archive_reason || '', 400),
            updatedAt: serverTimestamp(),
          });

          if (sameComparableFields(payload, existingDoc)) continue;
          try {
            await setDoc(doc(db, 'cloud_applications', applicationNumber), payload);
            writeOps++;
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `cloud_applications/${applicationNumber}`);
          }
        }

        // 5. Immutable Audit Logs (create only)
        for (const al of auditLogs) {
          const aid = Number(al.id);
          if (!Number.isFinite(aid) || aid < 1) continue;
          const docId = `audit_${aid}`;
          if (exAuditIds.has(docId)) continue;
          const payload = {
            ownerUid: uid,
            auditId: aid,
            adminEmail: strLimit(al.admin_email || 'system', 160) || 'system',
            action: strLimit(al.action || 'log', 120) || 'log',
            entityType: strLimit(al.entity_type || 'system', 120) || 'system',
            entityId: strLimit(al.entity_id || '', 120),
            detailsSummary: strLimit(al.details_json || '', 2000),
            ipAddress: strLimit(al.ip_address || '', 80),
            createdAtStr: strLimit(al.created_at || new Date().toISOString().replace('T', ' ').slice(0, 19), 40) || '2026-01-01',
            syncedAt: serverTimestamp(),
          };
          try {
            await setDoc(doc(db, 'cloud_audit', docId), payload);
            writeOps++;
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `cloud_audit/${docId}`);
          }
        }

        // 5b. Full Site / CMS Content Sections (diff-checked by contentHash -> 0 writes when unchanged)
        const syncedSectionKeys = new Set<string>(exSiteContent.keys());
        for (const sectionKey of ALLOWED_SITE_SECTIONS) {
          const rows = Array.isArray(siteContent[sectionKey]) ? siteContent[sectionKey] : [];
          const existingSec = exSiteContent.get(sectionKey);
          if (rows.length === 0 && !existingSec) continue;
          const serialized = serializeSectionRows(rows);
          if (!serialized) continue;
          if (
            existingSec &&
            existingSec.contentHash === serialized.contentHash &&
            Number(existingSec.itemCount) === serialized.itemCount
          ) {
            continue;
          }
          const payload = {
            ownerUid: uid,
            sectionKey,
            itemsJson: serialized.itemsJson,
            itemCount: serialized.itemCount,
            contentHash: serialized.contentHash,
            updatedAt: serverTimestamp(),
          };
          try {
            await setDoc(doc(db, 'cloud_site_content', sectionKey), payload);
            syncedSectionKeys.add(sectionKey);
            writeOps++;
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `cloud_site_content/${sectionKey}`);
          }
        }

        // 6. Cloud Meta Summary (write only when there were changes or meta doesn't exist)
        const existingMetaSnap = await getDoc(doc(db, 'cloud_meta', 'latest'));
        if (writeOps > 0 || !existingMetaSnap.exists()) {
          const metaPayload = {
            ownerUid: uid,
            updatedByEmail: strLimit(email, 160) || 'admin',
            membersCount: members.length,
            cardsCount: cards.length,
            applicationsCount: applications.length,
            auditCount: Math.max(auditLogs.length, exAuditIds.size),
            committeesCount: committees.length,
            cmsSectionsCount: syncedSectionKeys.size,
            sourceOrigin: strLimit(typeof window !== 'undefined' ? window.location.host : 'web', 160),
            schemaVersion: 2,
            updatedAt: serverTimestamp(),
          };
          try {
            lastCloudWriteAtRef.current = Date.now();
            await setDoc(doc(db, 'cloud_meta', 'latest'), metaPayload);
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, 'cloud_meta/latest');
          }
        }

        await refreshCloudMeta();
        if (!silent) {
          flashMsg(
            writeOps > 0
              ? `تمت مزامنة ${writeOps} سجل/قسم متغير إلى السحابة (${members.length} عضو، ${cards.length} كارنيه، ${syncedSectionKeys.size} قسم محتوى) ✓`
              : `الموقعان متطابقان بالكامل مع السحابة (${members.length} عضو، ${cards.length} كارنيه، ${syncedSectionKeys.size} قسم محتوى) ✓`
          );
        }
        return true;
      } catch (err: any) {
        if (!silent) flashErr(formatCloudError(err, 'حدث خطأ أثناء المزامنة السحابية'));
        return false;
      } finally {
        syncInFlightRef.current = false;
        setSyncing(false);
      }
    },
    [formatCloudError, isLocalAdmin, refreshCloudMeta, user?.email]
  );

  const restoreFromCloudVault = useCallback(
    async (silent = false, mergeUpdates = false): Promise<boolean> => {
      if (!auth.currentUser || !isLocalAdmin) {
        if (!silent) flashErr('يرجى الاتصال بحساب جوجل الإداري أولاً للاستعادة من السحابة.');
        return false;
      }
      if (restoreInFlightRef.current) return false;
      restoreInFlightRef.current = true;
      setRestoring(true);
      if (!silent) setLastError('');

      try {
        const [comSnap, memSnap, cardSnap, appSnap, inboxSnap, siteSnap] = await Promise.all([
          getDocs(query(collection(db, 'cloud_committees'), limit(500))),
          getDocs(query(collection(db, 'cloud_members'), limit(500))),
          getDocs(query(collection(db, 'cloud_cards'), limit(500))),
          getDocs(query(collection(db, 'cloud_applications'), limit(500))),
          getDocs(query(collection(db, 'public_join_inbox'), limit(100))),
          getDocs(query(collection(db, 'cloud_site_content'), limit(30))),
        ]).catch((err) => handleFirestoreError(err, OperationType.LIST, 'cloud_vault_restore'));

        const siteContent: Record<string, unknown[]> = {};
        for (const docSnap of siteSnap.docs) {
          const d = docSnap.data();
          const secKey = String(d.sectionKey || docSnap.id);
          if (typeof d.itemsJson !== 'string') continue;
          try {
            const parsed = JSON.parse(d.itemsJson);
            if (Array.isArray(parsed)) {
              siteContent[secKey] = parsed;
            }
          } catch {
            // Skip malformed section payload
          }
        }

        const payload = {
          source: 'firestore_vault',
          mergeUpdates,
          committees: comSnap.docs.map((d) => d.data()),
          members: memSnap.docs.map((d) => d.data()),
          cards: cardSnap.docs.map((d) => d.data()),
          applications: appSnap.docs.map((d) => d.data()),
          inboxSubmissions: inboxSnap.docs.map((d) => d.data()),
          siteContent,
        };

        lastLocalHydrateAtRef.current = Date.now();
        const res = await apiFetch('/api/admin/recovery/hydrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          if (!silent) flashErr(await extractApiError(res, 'تعذر استعادة البيانات من السحابة'));
          return false;
        }
        const result = await res.json();
        await refreshBootstrap();
        await refreshCloudMeta();
        if (
          !silent ||
          result.restoredMembers > 0 ||
          result.restoredCards > 0 ||
          result.restoredApps > 0 ||
          result.restoredContent > 0 ||
          result.updatedRecords > 0
        ) {
          flashMsg(result.message || 'تمت المزامنة السحابية الآمنة بنجاح ✓');
        }
        return true;
      } catch (error: any) {
        if (!silent) flashErr(formatCloudError(error, 'حدث خطأ أثناء الاستعادة من السحابة'));
        return false;
      } finally {
        restoreInFlightRef.current = false;
        setRestoring(false);
      }
    },
    [formatCloudError, isLocalAdmin, refreshBootstrap, refreshCloudMeta]
  );

  const pullExternalNow = useCallback(
    async (silent = false, mergeUpdates = false): Promise<boolean> => {
      if (!isLocalAdmin) return false;
      setExternalSyncing(true);
      if (!silent) setLastError('');
      try {
        lastLocalHydrateAtRef.current = Date.now();
        const res = await apiFetch('/api/admin/sync/pull-external-public', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mergeUpdates }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!silent) flashErr(data.message || data.error || 'تعذر جلب المحتوى العام من الموقع الخارجي');
          return false;
        }
        if (data.added > 0 || data.updated > 0) {
          await refreshBootstrap();
        }
        if (!silent || data.added > 0 || data.updated > 0) {
          flashMsg(data.message || 'تمت مزامنة المحتوى العام من الموقع الخارجي ✓');
        }
        return true;
      } catch (err: any) {
        if (!silent) flashErr(err?.message || 'تعذر الاتصال بالموقع الخارجي');
        return false;
      } finally {
        setExternalSyncing(false);
      }
    },
    [isLocalAdmin, refreshBootstrap]
  );

  const syncBothWaysNow = useCallback(async (): Promise<void> => {
    const isExternalLive =
      typeof window !== 'undefined' && window.location.hostname === 'generation-digital-safe.ai.studio';
    if (!isExternalLive) {
      await pullExternalNow(true, false);
    }
    if (auth.currentUser && isLocalAdmin) {
      await restoreFromCloudVault(true, true);
      await syncSnapshotToCloud(false);
    } else if (!isExternalLive) {
      await pullExternalNow(false, false);
    }
  }, [isLocalAdmin, pullExternalNow, restoreFromCloudVault, syncSnapshotToCloud]);

  const scheduleAutoSync = useCallback(() => {
    if (!auth.currentUser || !isLocalAdmin) return;
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      void syncSnapshotToCloud(true);
    }, 1300);
  }, [isLocalAdmin, syncSnapshotToCloud]);

  // 1. Initial bidirectional sync when Admin connects to Google Vault
  useEffect(() => {
    if (!authReady || !firebaseUser || !isLocalAdmin || autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    const runInitialBidirectionalSync = async () => {
      try {
        await restoreFromCloudVault(true, false);
        await syncSnapshotToCloud(true);
      } catch {
        // Non-blocking
      }
    };
    void runInitialBidirectionalSync();
  }, [authReady, firebaseUser, isLocalAdmin, restoreFromCloudVault, syncSnapshotToCloud]);

  // 2. Real-time Firestore listener: pull remote updates from the other site (External <-> Internal)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isLocalAdmin) return;

    let initialMetaSkipped = false;
    const unsubMeta = onSnapshot(
      doc(db, 'cloud_meta', 'latest'),
      () => {
        if (!initialMetaSkipped) {
          initialMetaSkipped = true;
          return;
        }
        // Ignore our own write echo within 6 seconds
        if (Date.now() - lastCloudWriteAtRef.current < 6000) return;
        void restoreFromCloudVault(true, true);
      },
      (error) => {
        if (String(error?.message || '').includes('Missing or insufficient permissions')) return;
        handleFirestoreError(error, OperationType.GET, 'cloud_meta/latest');
      }
    );

    let initialInboxSkipped = false;
    const unsubInbox = onSnapshot(
      query(collection(db, 'public_join_inbox'), limit(100)),
      async (snapshot) => {
        if (snapshot.empty) {
          initialInboxSkipped = true;
          return;
        }
        if (!initialInboxSkipped) {
          initialInboxSkipped = true;
          return;
        }
        try {
          lastLocalHydrateAtRef.current = Date.now();
          const res = await apiFetch('/api/admin/recovery/hydrate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'public_join_inbox_realtime',
              inboxSubmissions: snapshot.docs.map((d) => d.data()),
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.restoredMembers > 0 || data.restoredApps > 0 || data.restoredCards > 0) {
              await refreshBootstrap();
              flashMsg(`تم استلام ومزامنة ${data.restoredApps || data.restoredMembers} طلب/عضو جديد من الموقع الخارجي تلقائيًا ✓`);
              scheduleAutoSync();
            }
          }
        } catch {
          // Non-blocking
        }
      },
      (error) => {
        if (String(error?.message || '').includes('Missing or insufficient permissions')) return;
        handleFirestoreError(error, OperationType.LIST, 'public_join_inbox');
      }
    );

    return () => {
      unsubMeta();
      unsubInbox();
    };
  }, [authReady, firebaseUser, isLocalAdmin, refreshBootstrap, restoreFromCloudVault, scheduleAutoSync]);

  // 3. Real-time Server SSE listener: push ANY local DB mutation (including public /join or admin edits) to Cloud Vault
  useEffect(() => {
    if (!authReady || !firebaseUser || !isLocalAdmin || typeof EventSource === 'undefined') return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/public/live-stream');
      es.addEventListener('sync', () => {
        // Ignore the SSE broadcast fired immediately by our own cloud-hydrate endpoint
        if (Date.now() - lastLocalHydrateAtRef.current < 4000) return;
        scheduleAutoSync();
      });
    } catch {
      // Ignore SSE errors
    }
    return () => {
      es?.close();
    };
  }, [authReady, firebaseUser, isLocalAdmin, scheduleAutoSync]);

  // 4. Lightweight visibilitychange check (throttled to 20s; 1 read when unchanged)
  useEffect(() => {
    if (!autoSyncActive || typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibilityCheckAtRef.current < 20000) return;
      lastVisibilityCheckAtRef.current = now;
      const prevMs = lastSeenMetaMsRef.current;
      void refreshCloudMeta().then(({ summary }) => {
        if (summary && summary.updatedAtMs > prevMs && now - lastCloudWriteAtRef.current > 6000) {
          void restoreFromCloudVault(true, true);
        }
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [autoSyncActive, refreshCloudMeta, restoreFromCloudVault]);

  // 5. Silent automatic external public content pull on preview host (boot + tab focus, throttled to 60s)
  const lastExternalAutoPullRef = useRef(0);
  useEffect(() => {
    if (!isLocalAdmin || typeof window === 'undefined') return;
    if (window.location.hostname === 'generation-digital-safe.ai.studio') return;
    const triggerSilentPull = () => {
      const now = Date.now();
      if (now - lastExternalAutoPullRef.current < 60000) return;
      lastExternalAutoPullRef.current = now;
      void pullExternalNow(true, true);
    };
    triggerSilentPull();
    const onFocusVisible = () => {
      if (document.visibilityState === 'visible') triggerSilentPull();
    };
    document.addEventListener('visibilitychange', onFocusVisible);
    return () => document.removeEventListener('visibilitychange', onFocusVisible);
  }, [isLocalAdmin, pullExternalNow]);

  const refreshCloudMetaPublic = useCallback(async (): Promise<CloudMetaSummary | null> => {
    const { summary } = await refreshCloudMeta();
    return summary;
  }, [refreshCloudMeta]);

  return (
    <FirebaseVaultContext.Provider
      value={{
        firebaseUser,
        authReady,
        cloudMeta,
        syncing,
        restoring,
        externalSyncing,
        autoSyncActive,
        lastMessage,
        lastError,
        connectGoogleVault,
        disconnectGoogleVault,
        refreshCloudMeta: refreshCloudMetaPublic,
        syncSnapshotToCloud,
        restoreFromCloudVault,
        pullExternalNow,
        syncBothWaysNow,
        scheduleAutoSync,
      }}
    >
      {children}
    </FirebaseVaultContext.Provider>
  );
};

export function useFirebaseVault() {
  const ctx = useContext(FirebaseVaultContext);
  if (!ctx) {
    throw new Error('useFirebaseVault must be used within FirebaseVaultProvider');
  }
  return ctx;
}
