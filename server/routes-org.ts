import { Router, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  BACKUPS_DIR,
  DB_PATH,
  UPLOADS_DIR,
  createVerifiedBackupSnapshot,
  db,
  issueOrUpdateSingleCardForMember,
  recordCardHistory
} from './db.ts';
import {
  type AuthedRequest,
  getAdminCommitteeScope,
  isUpperInitiativeAdmin,
  logAudit,
  requireAnyPermission,
  requirePermission
} from './auth.ts';
import { broadcastLiveSync } from './liveSync.ts';

const orgRouter = Router();

const ROLE_TITLES_AR: Record<string, string> = {
  president: 'رئيس المبادرة',
  vice_president: 'نائب رئيس المبادرة',
  assistant_president: 'مساعد رئيس المبادرة',
  committee_head: 'رئيس اللجنة',
  committee_vp: 'نائب رئيس اللجنة',
  committee_assistant: 'مساعد رئيس اللجنة',
  committee_member: 'عضو لجنة'
};

function syncMemberCommitteeLink(memberId: number, committeeId: number | null, fullName: string, roleTitle: string, avatarUrl: string) {
  if (!committeeId) {
    db.prepare('DELETE FROM committee_members WHERE member_id = ?').run(memberId);
    return;
  }
  const existing = db.prepare('SELECT id FROM committee_members WHERE member_id = ?').get(memberId) as { id: number } | undefined;
  if (existing) {
    db.prepare(
      'UPDATE committee_members SET committee_id = ?, person_name = ?, role_title = ?, avatar_url = ? WHERE id = ?'
    ).run(committeeId, fullName, roleTitle, avatarUrl || '', existing.id);
  } else {
    db.prepare(
      'INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url) VALUES (?, ?, ?, ?, ?)'
    ).run(committeeId, memberId, fullName, roleTitle, avatarUrl || '');
  }
}

function syncCommitteeLeadershipColumns(committeeId: number) {
  const head = db
    .prepare(
      `SELECT full_name FROM members
       WHERE committee_id = ? AND status = 'active'
         AND (committee_role = 'committee_head' OR position_title = 'رئيس اللجنة' OR position_title = 'رئيس لجنة')
       ORDER BY id ASC LIMIT 1`
    )
    .get(committeeId) as { full_name: string } | undefined;

  const vps = db
    .prepare(
      `SELECT full_name FROM members
       WHERE committee_id = ? AND status = 'active'
         AND (committee_role = 'committee_vp' OR position_title LIKE '%نائب رئيس اللجنة%')
       ORDER BY id ASC`
    )
    .all(committeeId) as { full_name: string }[];

  const assistants = db
    .prepare(
      `SELECT full_name FROM members
       WHERE committee_id = ? AND status = 'active'
         AND (committee_role = 'committee_assistant' OR position_title LIKE '%مساعد رئيس اللجنة%')
       ORDER BY id ASC`
    )
    .all(committeeId) as { full_name: string }[];

  db.prepare('UPDATE committees SET head_name = ?, deputy_head_name = ?, coordinator_name = ? WHERE id = ?').run(
    head?.full_name || '',
    vps.map((v) => v.full_name).join(' ، '),
    assistants.map((a) => a.full_name).join(' ، '),
    committeeId
  );
}

// ==================== PENDING PHOTO QUEUE & REVIEW ====================
orgRouter.get('/members/photo-queue', requireAnyPermission(['members:photo_review', 'members:edit', 'members']), (req: AuthedRequest, res: Response) => {
  const scopeId = getAdminCommitteeScope(req.user);
  let sql = `
    SELECT m.id, m.member_number, m.full_name, m.email, m.phone, m.avatar_url,
           m.pending_avatar_url, m.avatar_approval_status, m.avatar_review_notes,
           m.avatar_reviewed_by, m.avatar_reviewed_at, m.committee_id, m.position_title,
           c.name_ar as committee_name
    FROM members m
    LEFT JOIN committees c ON c.id = m.committee_id
    WHERE m.status != 'archived'
      AND (m.pending_avatar_url != '' OR m.avatar_approval_status IN ('pending', 'rejected'))
  `;
  const params: unknown[] = [];
  if (scopeId) {
    sql += ' AND m.committee_id = ?';
    params.push(scopeId);
  }
  sql += ` ORDER BY CASE m.avatar_approval_status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, m.id DESC`;
  res.json(db.prepare(sql).all(...params));
});

orgRouter.patch('/members/:id/photo-review', requireAnyPermission(['members:photo_review', 'members:edit']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف العضو غير صالح' });
    return;
  }
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const scopeId = getAdminCommitteeScope(req.user);
  if (scopeId && Number(member.committee_id) !== scopeId) {
    res.status(403).json({ error: 'غير مصرح لك بمراجعة صور أعضاء خارج لجنتك' });
    return;
  }

  const decision = String(req.body?.decision || '').trim();
  const notes = String(req.body?.notes || '').trim();
  if (decision !== 'approve' && decision !== 'reject') {
    res.status(400).json({ error: 'يرجى تحديد قرار المراجعة (approve أو reject)' });
    return;
  }
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const actor = req.user?.email || 'admin';

  if (decision === 'approve') {
    const newPhoto = String(member.pending_avatar_url || '').trim();
    if (!newPhoto) {
      res.status(400).json({ error: 'لا توجد صورة معلقة لهذا العضو للاعتماد' });
      return;
    }
    db.transaction(() => {
      db.prepare(
        `UPDATE members
         SET avatar_url = ?, pending_avatar_url = '', avatar_approval_status = 'approved',
             avatar_review_notes = ?, avatar_reviewed_by = ?, avatar_reviewed_at = ?
         WHERE id = ?`
      ).run(newPhoto, notes || 'تم اعتماد الصورة الشخصية الجديدة للكارنيه', actor, nowStr, id);
      db.prepare('UPDATE committee_members SET avatar_url = ? WHERE member_id = ?').run(newPhoto, id);
      if (member.user_id) {
        db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(newPhoto, member.user_id);
      }
      db.prepare(
        `INSERT INTO member_profile_logs (member_id, field_name, old_value, new_value, actor_email, actor_role)
         VALUES (?, 'avatar_url', ?, ?, ?, ?)`
      ).run(id, member.avatar_url || '', newPhoto, actor, req.user?.adminRole || 'admin');

      const card = db.prepare('SELECT id, card_number FROM membership_cards WHERE member_id = ? ORDER BY id ASC LIMIT 1').get(id) as
        | { id: number; card_number: string }
        | undefined;
      if (card) {
        recordCardHistory(card.id, id, card.card_number, 'photo_approved', 'اعتماد الصورة الشخصية الجديدة على الكارنيه الرسمي', actor);
      }
      if (member.email) {
        db.prepare(
          `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
           VALUES (?, 'اعتماد الصورة الشخصية الجديدة', ?, 'member_photo', ?)`
        ).run(member.email, 'تمت مراجعة واعتماد صورتك الشخصية الجديدة وظهورها الآن على الكارنيه الإلكتروني الرسمي ✓', member.member_number);
      }
    })();

    logAudit(req, 'approve_member_photo', 'member', id, { member_number: member.member_number, newPhoto });
    broadcastLiveSync('members');
    res.json({ success: true, status: 'approved', avatar_url: newPhoto, message: 'تم اعتماد الصورة الجديدة وتحديث الكارنيه بنجاح ✓' });
    return;
  }

  // Reject: preserve current official avatar_url on the card
  db.transaction(() => {
    db.prepare(
      `UPDATE members
       SET avatar_approval_status = 'rejected',
           avatar_review_notes = ?, avatar_reviewed_by = ?, avatar_reviewed_at = ?
       WHERE id = ?`
    ).run(notes || 'الصورة المرفوعة غير مطابقة للمواصفات الرسمية؛ يرجى رفع صورة شخصية واضحة بخلفية هادئة.', actor, nowStr, id);
    db.prepare(
      `INSERT INTO member_profile_logs (member_id, field_name, old_value, new_value, actor_email, actor_role)
       VALUES (?, 'pending_avatar_rejected', ?, ?, ?, ?)`
    ).run(id, member.pending_avatar_url || '', notes || 'rejected', actor, req.user?.adminRole || 'admin');
    if (member.email) {
      db.prepare(
        `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
         VALUES (?, 'ملاحظة على الصورة الشخصية المرفوعة', ?, 'member_photo', ?)`
      ).run(
        member.email,
        notes || 'لم يتم اعتماد الصورة المرفوعة؛ تظل صورتك السابقة سارية على الكارنيه ويمكنك رفع صورة أوضح من بوابة العضو.',
        member.member_number
      );
    }
  })();

  logAudit(req, 'reject_member_photo', 'member', id, { member_number: member.member_number, notes });
  broadcastLiveSync('members');
  res.json({ success: true, status: 'rejected', message: 'تم تسجيل رفض الصورة المعلقة مع بقاء الصورة المعتمدة السابقة على الكارنيه' });
});

// ==================== TRAINER ACCREDITATION REVIEW ====================
orgRouter.patch('/members/:id/trainer-review', requireAnyPermission(['members:edit', 'applications']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const scopeId = getAdminCommitteeScope(req.user);
  if (scopeId && Number(member.committee_id) !== scopeId) {
    res.status(403).json({ error: 'غير مصرح لك بتعديل عضو خارج لجنتك' });
    return;
  }

  const decision = String(req.body?.decision || '').trim();
  const notes = String(req.body?.notes || '').trim();
  if (!['approved', 'rejected', 'pending'].includes(decision)) {
    res.status(400).json({ error: 'حالة الاعتماد غير صالحة' });
    return;
  }
  if (decision === 'approved' && !String(member.trainer_certificate_url || '').trim()) {
    res.status(400).json({ error: 'لا يمكن اعتماد العضو كمدرب معتمد بدون إرفاق شهادة اعتماد سارية' });
    return;
  }

  db.transaction(() => {
    db.prepare(
      `UPDATE members
       SET trainer_request_status = ?, trainer_review_notes = ?, is_certified_trainer = ?,
           cert_issuer = COALESCE(NULLIF(?, ''), cert_issuer),
           cert_number = COALESCE(NULLIF(?, ''), cert_number)
       WHERE id = ?`
    ).run(
      decision,
      notes,
      decision === 'approved' ? 1 : member.is_certified_trainer || 0,
      String(req.body?.cert_issuer || '').trim(),
      String(req.body?.cert_number || '').trim(),
      id
    );

    if (member.email || member.national_id_number) {
      db.prepare(
        `UPDATE membership_applications
         SET trainer_request_status = ?, trainer_review_notes = ?
         WHERE (lower(email) = lower(?) AND email != '')
            OR (national_id_number = ? AND national_id_number != '')`
      ).run(decision, notes, member.email || '', member.national_id_number || '');
    }

    if (member.email) {
      db.prepare(
        `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
         VALUES (?, ?, ?, 'trainer_review', ?)`
      ).run(
        member.email,
        decision === 'approved' ? 'اعتماد شهادة المدرب' : 'تحديث حالة اعتماد المدرب',
        decision === 'approved'
          ? 'تم التحقق من شهادة اعتمادك واعتمادك مدربًا ضمن صفوف مبادرة جيل رقمي آمن ✓'
          : notes || 'تم تحديث حالة مراجعة شهادة التدريب الخاصة بك.',
        member.member_number
      );
    }
  })();

  logAudit(req, 'trainer_review', 'member', id, { decision, member_number: member.member_number });
  broadcastLiveSync('members');
  res.json({ success: true, trainer_request_status: decision });
});

// ==================== FULL MEMBER PROFILE & LOGS ====================
orgRouter.get('/members/:id/full-profile', requirePermission('members'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف العضو غير صالح' });
    return;
  }
  const member = db
    .prepare(
      `SELECT m.*, c.name_ar as committee_name, c.slug as committee_slug
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.id = ?`
    )
    .get(id) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const scopeId = getAdminCommitteeScope(req.user);
  if (scopeId && Number(member.committee_id) !== scopeId) {
    res.status(403).json({ error: 'غير مصرح لك بعرض ملف عضو خارج لجنتك' });
    return;
  }

  const card = db.prepare('SELECT * FROM membership_cards WHERE member_id = ? ORDER BY id ASC LIMIT 1').get(id) as any;
  const assignmentsHistory = db
    .prepare(
      `SELECT h.*, c.name_ar as committee_name
       FROM admin_assignments_history h
       LEFT JOIN committees c ON c.id = h.committee_id
       WHERE h.member_id = ?
       ORDER BY h.id DESC LIMIT 40`
    )
    .all(id);
  const profileLogs = db
    .prepare('SELECT * FROM member_profile_logs WHERE member_id = ? ORDER BY id DESC LIMIT 60')
    .all(id);
  const cardHistory = db
    .prepare('SELECT * FROM card_issuance_history WHERE member_id = ? ORDER BY id DESC LIMIT 40')
    .all(id);

  res.json({ member, card, assignmentsHistory, profileLogs, cardHistory });
});

// ==================== BULK MEMBER ACTIONS ====================
orgRouter.post('/members/bulk-action', requirePermission('members:edit'), (req: AuthedRequest, res: Response) => {
  const action = String(req.body?.action || '').trim();
  const rawIds = Array.isArray(req.body?.member_ids) ? req.body.member_ids : [];
  const memberIds = Array.from(
    new Set(rawIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0))
  ) as number[];
  if (memberIds.length === 0) {
    res.status(400).json({ error: 'يرجى تحديد عضو واحد على الأقل لتنفيذ الإجراء الجماعي' });
    return;
  }

  const scopeId = getAdminCommitteeScope(req.user);
  if (action === 'transfer_committee' && !isUpperInitiativeAdmin(req.user)) {
    res.status(403).json({ error: 'نقل الأعضاء بين اللجان مسموح للإدارة العليا فقط' });
    return;
  }

  const placeholders = memberIds.map(() => '?').join(',');
  const targets = db.prepare(`SELECT * FROM members WHERE id IN (${placeholders})`).all(...memberIds) as any[];
  if (scopeId && targets.some((m) => Number(m.committee_id) !== scopeId)) {
    res.status(403).json({ error: 'لا يمكنك تنفيذ إجراءات على أعضاء خارج لجنتك' });
    return;
  }

  const actor = req.user?.email || 'admin';
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  let affected = 0;

  if (action === 'activate' || action === 'suspend' || action === 'archive') {
    const nextStatus = action === 'activate' ? 'active' : action === 'suspend' ? 'suspended' : 'archived';
    const reason = String(req.body?.reason || '').trim();
    db.transaction(() => {
      for (const m of targets) {
        if (action === 'archive') {
          db.prepare("UPDATE members SET status = 'archived', archived_at = ?, archived_by = ?, archive_reason = ? WHERE id = ?").run(
            nowStr,
            actor,
            reason,
            m.id
          );
          db.prepare("UPDATE membership_cards SET status = 'archived', archived_at = ?, archived_by = ?, archive_reason = ? WHERE member_id = ?").run(
            nowStr,
            actor,
            reason,
            m.id
          );
        } else {
          db.prepare("UPDATE members SET status = ?, archived_at = '', archived_by = '', archive_reason = '' WHERE id = ?").run(
            nextStatus,
            m.id
          );
          db.prepare("UPDATE membership_cards SET status = ? WHERE member_id = ? AND status != 'archived'").run(
            nextStatus === 'active' ? 'active' : 'suspended',
            m.id
          );
        }
        affected++;
      }
    })();
    logAudit(req, `bulk_${action}`, 'member', 'bulk', { affected, memberIds });
    broadcastLiveSync('members');
    res.json({ success: true, affected, message: `تم تنفيذ الإجراء على ${affected} عضو بنجاح ✓` });
    return;
  }

  if (action === 'issue_cards') {
    db.transaction(() => {
      for (const m of targets) {
        const resCard = issueOrUpdateSingleCardForMember({ memberId: m.id, issuedBy: actor, reissue: false });
        if (resCard?.created) affected++;
      }
    })();
    logAudit(req, 'bulk_issue_cards_selected', 'membership_card', 'bulk', { affected, memberIds });
    broadcastLiveSync('members');
    res.json({ success: true, affected, message: `تم إصدار ${affected} كارنيه جديد للأعضاء المحددين` });
    return;
  }

  if (action === 'transfer_committee') {
    const toCommitteeId = Number(req.body?.committee_id);
    const committee = db.prepare('SELECT id, name_ar FROM committees WHERE id = ?').get(toCommitteeId) as
      | { id: number; name_ar: string }
      | undefined;
    if (!committee) {
      res.status(400).json({ error: 'يرجى اختيار اللجنة المستهدفة للنقل' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    db.transaction(() => {
      for (const m of targets) {
        const oldCommitteeId = m.committee_id ? Number(m.committee_id) : null;
        if (oldCommitteeId === committee.id) continue;
        const nextRoleTitle = 'عضو لجنة';
        db.prepare("UPDATE members SET committee_id = ?, committee_role = 'committee_member', position_title = ? WHERE id = ?").run(
          committee.id,
          nextRoleTitle,
          m.id
        );
        syncMemberCommitteeLink(m.id, committee.id, m.full_name, nextRoleTitle, m.avatar_url || '');
        db.prepare('UPDATE admin_assignments_history SET is_current = 0, ended_at = ? WHERE member_id = ? AND is_current = 1').run(today, m.id);
        db.prepare(
          `INSERT INTO admin_assignments_history (member_id, scope_type, committee_id, position_title, role_key, action_type, assigned_by, started_at, is_current, notes)
           VALUES (?, 'committee', ?, ?, 'committee_member', 'transfer', ?, ?, 1, ?)`
        ).run(m.id, committee.id, nextRoleTitle, actor, today, `نقل جماعي إلى ${committee.name_ar}`);
        if (oldCommitteeId) syncCommitteeLeadershipColumns(oldCommitteeId);
        syncCommitteeLeadershipColumns(committee.id);
        affected++;
      }
    })();
    logAudit(req, 'bulk_transfer_committee', 'member', 'bulk', { affected, toCommitteeId: committee.id });
    broadcastLiveSync('members');
    res.json({ success: true, affected, message: `تم نقل ${affected} عضو إلى ${committee.name_ar} بنجاح ✓` });
    return;
  }

  res.status(400).json({ error: 'الإجراء الجماعي المطلوب غير مدعوم' });
});

// ==================== ORGANIZATIONAL HIERARCHY & ASSIGNMENTS ====================
orgRouter.get('/org/overview', requireAnyPermission(['org:manage', 'leadership', 'committees:workspace', 'members']), (req: AuthedRequest, res: Response) => {
  const scopeId = getAdminCommitteeScope(req.user);
  const allMembers = db
    .prepare(
      `SELECT m.id, m.member_number, m.full_name, m.email, m.phone, m.avatar_url, m.committee_id,
              m.position_title, m.committee_role, m.status, m.is_certified_trainer, m.trainer_request_status,
              m.training_specialization, m.joined_at, c.name_ar as committee_name
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.status != 'archived'
       ORDER BY CAST(CASE WHEN m.member_number GLOB '[0-9]*' THEN m.member_number ELSE '9999999' END AS INTEGER) ASC, m.id ASC`
    )
    .all() as any[];

  const initiativeLeadership = {
    president: allMembers.filter(
      (m) => m.committee_role === 'president' || (m.position_title === 'رئيس المبادرة' && !m.position_title.includes('نائب'))
    ),
    vice_presidents: allMembers.filter(
      (m) => m.committee_role === 'vice_president' || m.position_title.includes('نائب رئيس المبادرة')
    ),
    assistants: allMembers.filter(
      (m) => m.committee_role === 'assistant_president' || m.position_title.includes('مساعد رئيس المبادرة')
    )
  };

  let committeesQuery = 'SELECT * FROM committees ORDER BY sort_order ASC, id ASC';
  const committees = (scopeId
    ? db.prepare('SELECT * FROM committees WHERE id = ? ORDER BY sort_order ASC, id ASC').all(scopeId)
    : db.prepare(committeesQuery).all()) as any[];

  const structuredCommittees = committees.map((c) => {
    const cm = allMembers.filter((m) => Number(m.committee_id) === Number(c.id));
    const head =
      cm.find((m) => m.committee_role === 'committee_head') ||
      cm.find((m) => (m.position_title === 'رئيس اللجنة' || m.position_title === 'رئيس لجنة') && !m.position_title.includes('نائب')) ||
      null;
    const vps = cm.filter(
      (m) => m.id !== head?.id && (m.committee_role === 'committee_vp' || String(m.position_title || '').includes('نائب'))
    );
    const assistants = cm.filter(
      (m) =>
        m.id !== head?.id &&
        !vps.some((v) => v.id === m.id) &&
        (m.committee_role === 'committee_assistant' || String(m.position_title || '').includes('مساعد'))
    );
    const regularMembers = cm.filter(
      (m) => m.id !== head?.id && !vps.some((v) => v.id === m.id) && !assistants.some((a) => a.id === m.id)
    );
    return {
      ...c,
      head,
      vps,
      assistants,
      regularMembers,
      totalCount: cm.length,
      trainersCount: cm.filter((m) => m.is_certified_trainer === 1 || m.trainer_request_status === 'approved').length
    };
  });

  const recentHistory = db
    .prepare(
      `SELECT h.*, m.full_name, m.member_number, c.name_ar as committee_name
       FROM admin_assignments_history h
       JOIN members m ON m.id = h.member_id
       LEFT JOIN committees c ON c.id = h.committee_id
       ORDER BY h.id DESC LIMIT 60`
    )
    .all();

  res.json({
    isUpperAdmin: isUpperInitiativeAdmin(req.user),
    scopeCommitteeId: scopeId,
    initiativeLeadership,
    committees: structuredCommittees,
    recentHistory,
    activeMembers: allMembers
  });
});

orgRouter.post('/org/assign-position', requireAnyPermission(['org:manage', 'leadership', 'committees']), (req: AuthedRequest, res: Response) => {
  if (!isUpperInitiativeAdmin(req.user)) {
    res.status(403).json({ error: 'تعيين وتغيير المناصب والقيادات مقتصر على الإدارة العليا للمبادرة فقط' });
    return;
  }
  const memberId = Number(req.body?.member_id);
  const scopeType = req.body?.scope_type === 'initiative' ? 'initiative' : 'committee';
  const roleKey = String(req.body?.role_key || '').trim();
  const committeeId = scopeType === 'committee' ? Number(req.body?.committee_id) : null;
  const replaceExistingHead = Boolean(req.body?.replace_existing_head);
  const customTitle = String(req.body?.custom_position_title || '').trim();
  const notes = String(req.body?.notes || '').trim();

  if (!Number.isInteger(memberId) || memberId <= 0 || !ROLE_TITLES_AR[roleKey]) {
    res.status(400).json({ error: 'يرجى تحديد العضو والدور التنظيمي بشكل صحيح' });
    return;
  }
  if (scopeType === 'committee' && (!committeeId || !db.prepare('SELECT id FROM committees WHERE id = ?').get(committeeId))) {
    res.status(400).json({ error: 'يرجى اختيار اللجنة المطلوبة للتعيين' });
    return;
  }

  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }

  const positionTitle = customTitle || ROLE_TITLES_AR[roleKey];
  const actor = req.user?.email || 'admin';
  const today = new Date().toISOString().slice(0, 10);

  // Enforce strict Single Active Head per committee
  let currentHolder: any = null;
  if (roleKey === 'committee_head' && committeeId) {
    currentHolder = db
      .prepare(
        `SELECT id, member_number, full_name, position_title
         FROM members
         WHERE committee_id = ? AND id != ? AND status = 'active'
           AND (committee_role = 'committee_head' OR ((position_title = 'رئيس اللجنة' OR position_title = 'رئيس لجنة') AND position_title NOT LIKE '%نائب%'))
         LIMIT 1`
      )
      .get(committeeId, memberId);
    if (currentHolder && !replaceExistingHead) {
      res.status(409).json({
        error: `تشغل القيادة الحالية (${currentHolder.full_name} — رقم ${currentHolder.member_number}) منصب رئيس اللجنة بالفعل. يرجى تأكيد الاستبدال لنقل المنصب.`,
        conflictType: 'committee_head',
        currentHolder
      });
      return;
    }
  }

  // Enforce strict Single Active Initiative President
  if (roleKey === 'president') {
    currentHolder = db
      .prepare(
        `SELECT id, member_number, full_name, position_title
         FROM members
         WHERE id != ? AND status = 'active'
           AND (committee_role = 'president' OR (position_title = 'رئيس المبادرة' AND position_title NOT LIKE '%نائب%'))
         LIMIT 1`
      )
      .get(memberId);
    if (currentHolder && !replaceExistingHead) {
      res.status(409).json({
        error: `يشغل (${currentHolder.full_name}) منصب رئيس المبادرة حاليًا. يرجى تأكيد الاستبدال لإتمام النقل.`,
        conflictType: 'president',
        currentHolder
      });
      return;
    }
  }

  const oldCommitteeId = member.committee_id ? Number(member.committee_id) : null;
  const actionType = member.position_title && member.position_title !== 'عضو عامل' ? 'promotion' : 'assign';

  db.transaction(() => {
    if (currentHolder) {
      const demotedTitle = roleKey === 'president' ? 'عضو مجلس الإدارة' : 'عضو لجنة';
      const demotedRoleKey = roleKey === 'president' ? 'vice_president' : 'committee_member';
      db.prepare('UPDATE members SET committee_role = ?, position_title = ? WHERE id = ?').run(
        demotedRoleKey,
        demotedTitle,
        currentHolder.id
      );
      db.prepare('UPDATE admin_assignments_history SET is_current = 0, ended_at = ? WHERE member_id = ? AND is_current = 1').run(
        today,
        currentHolder.id
      );
      db.prepare(
        `INSERT INTO admin_assignments_history (member_id, scope_type, committee_id, position_title, role_key, action_type, assigned_by, started_at, is_current, notes)
         VALUES (?, ?, ?, ?, ?, 'demotion', ?, ?, 1, ?)`
      ).run(
        currentHolder.id,
        scopeType,
        committeeId,
        demotedTitle,
        demotedRoleKey,
        actor,
        today,
        `تم إنهاء التكليف السابق واستبداله بتعيين ${member.full_name}`
      );
      if (committeeId) {
        syncMemberCommitteeLink(currentHolder.id, committeeId, currentHolder.full_name, demotedTitle, '');
      }
    }

    const nextCommitteeId = scopeType === 'initiative' ? null : committeeId;
    db.prepare(
      `UPDATE members
       SET committee_id = ?, committee_role = ?, position_title = ?, approved_admin_role = ?
       WHERE id = ?`
    ).run(nextCommitteeId, roleKey, positionTitle, positionTitle, memberId);

    syncMemberCommitteeLink(memberId, nextCommitteeId, member.full_name, positionTitle, member.avatar_url || '');

    db.prepare('UPDATE admin_assignments_history SET is_current = 0, ended_at = ? WHERE member_id = ? AND is_current = 1').run(
      today,
      memberId
    );
    db.prepare(
      `INSERT INTO admin_assignments_history (member_id, scope_type, committee_id, position_title, role_key, action_type, assigned_by, started_at, is_current, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(memberId, scopeType, nextCommitteeId, positionTitle, roleKey, actionType, actor, today, notes || `تعيين منصب: ${positionTitle}`);

    if (member.user_id) {
      db.prepare(
        `UPDATE admins
         SET title_ar = ?, committee_id = ?, scope_type = ?
         WHERE user_id = ?`
      ).run(
        positionTitle,
        nextCommitteeId,
        scopeType === 'committee' ? 'committee' : 'global',
        member.user_id
      );
    }

    if (oldCommitteeId) syncCommitteeLeadershipColumns(oldCommitteeId);
    if (nextCommitteeId) syncCommitteeLeadershipColumns(nextCommitteeId);

    const card = db.prepare('SELECT id, card_number FROM membership_cards WHERE member_id = ? ORDER BY id ASC LIMIT 1').get(memberId) as
      | { id: number; card_number: string }
      | undefined;
    if (card) {
      recordCardHistory(card.id, memberId, card.card_number, 'position_updated', `تحديث المنصب إلى: ${positionTitle}`, actor);
    }

    if (member.email) {
      db.prepare(
        `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
         VALUES (?, 'تكليف وتحديث المنصب التنظيمي', ?, 'org_assignment', ?)`
      ).run(member.email, `تم اعتماد تكليفك بمنصب (${positionTitle}) وتحديث بياناتك الرسمية على المنصة والكارنيه.`, member.member_number);
    }
  })();

  logAudit(req, 'org_assign_position', 'member', memberId, {
    member_number: member.member_number,
    roleKey,
    positionTitle,
    committeeId
  });
  broadcastLiveSync('members');
  res.json({ success: true, position_title: positionTitle, committee_role: roleKey, message: `تم اعتماد منصب (${positionTitle}) لـ ${member.full_name} بنجاح ✓` });
});

orgRouter.post('/org/transfer-committee', requireAnyPermission(['org:manage', 'committees']), (req: AuthedRequest, res: Response) => {
  if (!isUpperInitiativeAdmin(req.user)) {
    res.status(403).json({ error: 'نقل الأعضاء بين اللجان مسموح للإدارة العليا للمبادرة فقط' });
    return;
  }
  const memberId = Number(req.body?.member_id);
  const toCommitteeId = Number(req.body?.to_committee_id);
  const roleKey = ROLE_TITLES_AR[String(req.body?.new_role_key || '')] ? String(req.body.new_role_key) : 'committee_member';
  const notes = String(req.body?.notes || '').trim();

  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
  const committee = db.prepare('SELECT id, name_ar FROM committees WHERE id = ?').get(toCommitteeId) as
    | { id: number; name_ar: string }
    | undefined;
  if (!member || !committee) {
    res.status(400).json({ error: 'العضو أو اللجنة المستهدفة غير موجودة' });
    return;
  }
  if (roleKey === 'committee_head') {
    const existingHead = db
      .prepare(
        `SELECT id, full_name FROM members
         WHERE committee_id = ? AND id != ? AND status = 'active'
           AND (committee_role = 'committee_head' OR position_title = 'رئيس اللجنة' OR position_title = 'رئيس لجنة')
         LIMIT 1`
      )
      .get(toCommitteeId, memberId) as { id: number; full_name: string } | undefined;
    if (existingHead) {
      res.status(409).json({
        error: `اللجنة المستهدفة (${committee.name_ar}) لديها رئيس لجنة حالي (${existingHead.full_name})؛ استخدم نافذة تعيين القيادات لتبديل رئيس اللجنة أو انقل العضو بصلاحية عضو/نائب/مساعد.`
      });
      return;
    }
  }

  const oldCommitteeId = member.committee_id ? Number(member.committee_id) : null;
  const nextTitle = ROLE_TITLES_AR[roleKey] || 'عضو لجنة';
  const actor = req.user?.email || 'admin';
  const today = new Date().toISOString().slice(0, 10);

  db.transaction(() => {
    db.prepare('UPDATE members SET committee_id = ?, committee_role = ?, position_title = ? WHERE id = ?').run(
      committee.id,
      roleKey,
      nextTitle,
      memberId
    );
    syncMemberCommitteeLink(memberId, committee.id, member.full_name, nextTitle, member.avatar_url || '');
    db.prepare('UPDATE admin_assignments_history SET is_current = 0, ended_at = ? WHERE member_id = ? AND is_current = 1').run(
      today,
      memberId
    );
    db.prepare(
      `INSERT INTO admin_assignments_history (member_id, scope_type, committee_id, position_title, role_key, action_type, assigned_by, started_at, is_current, notes)
       VALUES (?, 'committee', ?, ?, ?, 'transfer', ?, ?, 1, ?)`
    ).run(memberId, committee.id, nextTitle, roleKey, actor, today, notes || `نقل إلى ${committee.name_ar}`);

    if (oldCommitteeId) syncCommitteeLeadershipColumns(oldCommitteeId);
    syncCommitteeLeadershipColumns(committee.id);

    const card = db.prepare('SELECT id, card_number FROM membership_cards WHERE member_id = ? ORDER BY id ASC LIMIT 1').get(memberId) as
      | { id: number; card_number: string }
      | undefined;
    if (card) {
      recordCardHistory(card.id, memberId, card.card_number, 'committee_transferred', `نقل العضو إلى ${committee.name_ar} (${nextTitle})`, actor);
    }
    if (member.email) {
      db.prepare(
        `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
         VALUES (?, 'تحديث اللجنة التنظيمية', ?, 'committee_transfer', ?)`
      ).run(member.email, `تم نقلك إداريًا إلى ${committee.name_ar} بمنصب (${nextTitle}).`, member.member_number);
    }
  })();

  logAudit(req, 'org_transfer_committee', 'member', memberId, { oldCommitteeId, toCommitteeId: committee.id, nextTitle });
  broadcastLiveSync('members');
  res.json({ success: true, message: `تم نقل ${member.full_name} إلى ${committee.name_ar} بنجاح ✓` });
});

// ==================== COMMITTEE WORKSPACE & ANNOUNCEMENTS ====================
orgRouter.get('/committees/:id/workspace', requireAnyPermission(['committees:workspace', 'committees', 'org:manage', 'members']), (req: AuthedRequest, res: Response) => {
  const committeeId = Number(req.params.id);
  const scopeId = getAdminCommitteeScope(req.user);
  if (scopeId && scopeId !== committeeId) {
    res.status(403).json({ error: 'غير مصرح لك بفتح مساحة عمل لجنة أخرى غير لجنتك' });
    return;
  }
  const committee = db.prepare('SELECT * FROM committees WHERE id = ?').get(committeeId) as any;
  if (!committee) {
    res.status(404).json({ error: 'اللجنة غير موجودة' });
    return;
  }

  const members = db
    .prepare(
      `SELECT m.*, mc.card_number, mc.status as card_status, mc.issue_date as card_issue_date
       FROM members m
       LEFT JOIN membership_cards mc ON mc.member_id = m.id
       WHERE m.committee_id = ? AND m.status != 'archived'
       ORDER BY CASE m.committee_role
         WHEN 'committee_head' THEN 0
         WHEN 'committee_vp' THEN 1
         WHEN 'committee_assistant' THEN 2
         ELSE 3 END, m.id ASC`
    )
    .all(committeeId) as any[];

  const head =
    members.find((m) => m.committee_role === 'committee_head') ||
    members.find((m) => (m.position_title === 'رئيس اللجنة' || m.position_title === 'رئيس لجنة') && !m.position_title.includes('نائب')) ||
    null;
  const vps = members.filter((m) => m.id !== head?.id && (m.committee_role === 'committee_vp' || String(m.position_title || '').includes('نائب')));
  const assistants = members.filter(
    (m) =>
      m.id !== head?.id &&
      !vps.some((v) => v.id === m.id) &&
      (m.committee_role === 'committee_assistant' || String(m.position_title || '').includes('مساعد'))
  );
  const regularMembers = members.filter(
    (m) => m.id !== head?.id && !vps.some((v) => v.id === m.id) && !assistants.some((a) => a.id === m.id)
  );
  const trainers = members.filter((m) => m.is_certified_trainer === 1 || m.trainer_request_status === 'approved');

  const recentApplications = db
    .prepare(
      `SELECT id, application_number, full_name, phone, email, governorate, status, is_certified_trainer, cert_issuer, created_at
       FROM membership_applications
       WHERE COALESCE(is_archived, 0) = 0
         AND COALESCE(assigned_committee_id, preferred_committee_id) = ?
       ORDER BY id DESC LIMIT 40`
    )
    .all(committeeId);

  const announcements = db
    .prepare(
      `SELECT * FROM committee_announcements
       WHERE committee_id = ?
       ORDER BY is_pinned DESC, id DESC LIMIT 30`
    )
    .all(committeeId);

  res.json({
    committee,
    isUpperAdmin: isUpperInitiativeAdmin(req.user),
    stats: {
      total: members.length,
      active: members.filter((m) => m.status === 'active').length,
      leaders: (head ? 1 : 0) + vps.length + assistants.length,
      trainers: trainers.length,
      pendingApps: recentApplications.filter((a: any) => ['new', 'pending', 'needs_info'].includes(a.status)).length
    },
    head,
    vps,
    assistants,
    regularMembers,
    trainers,
    recentApplications,
    announcements
  });
});

orgRouter.post('/committees/:id/announcements', requireAnyPermission(['committees:workspace', 'committees', 'org:manage']), (req: AuthedRequest, res: Response) => {
  const committeeId = Number(req.params.id);
  const scopeId = getAdminCommitteeScope(req.user);
  if (scopeId && scopeId !== committeeId) {
    res.status(403).json({ error: 'غير مصرح لك بالنشر في لجنة أخرى غير لجنتك' });
    return;
  }
  const titleAr = String(req.body?.title_ar || '').trim();
  const bodyAr = String(req.body?.body_ar || '').trim();
  const isPinned = req.body?.is_pinned ? 1 : 0;
  if (!titleAr || !bodyAr) {
    res.status(400).json({ error: 'عنوان التوجيه ومحتواه مطلوبان' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO committee_announcements (committee_id, title_ar, body_ar, author_name, author_email, is_pinned)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(committeeId, titleAr, bodyAr, req.user?.name || 'إدارة اللجنة', req.user?.email || '', isPinned);
  logAudit(req, 'create_committee_announcement', 'committee', committeeId, { titleAr });
  res.json(db.prepare('SELECT * FROM committee_announcements WHERE id = ?').get(info.lastInsertRowid));
});

orgRouter.delete('/committees/:id/announcements/:annId', requireAnyPermission(['committees:workspace', 'committees', 'org:manage']), (req: AuthedRequest, res: Response) => {
  const committeeId = Number(req.params.id);
  const annId = Number(req.params.annId);
  const scopeId = getAdminCommitteeScope(req.user);
  if (scopeId && scopeId !== committeeId) {
    res.status(403).json({ error: 'غير مصرح لك بحذف توجيهات لجنة أخرى' });
    return;
  }
  db.prepare('DELETE FROM committee_announcements WHERE id = ? AND committee_id = ?').run(annId, committeeId);
  res.json({ success: true });
});

// ==================== DATABASE PROTECTION & BACKUP CENTER ====================
orgRouter.get('/system/db-integrity', requireAnyPermission(['db:protection', 'settings', 'admins']), (_req: AuthedRequest, res: Response) => {
  const integrityRow = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
  const integrityOk = integrityRow?.integrity_check === 'ok';
  const dbStat = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH) : null;

  const counts = {
    members: (db.prepare('SELECT COUNT(*) as c FROM members').get() as { c: number }).c,
    activeMembers: (db.prepare("SELECT COUNT(*) as c FROM members WHERE status = 'active'").get() as { c: number }).c,
    applications: (db.prepare('SELECT COUNT(*) as c FROM membership_applications').get() as { c: number }).c,
    cards: (db.prepare('SELECT COUNT(*) as c FROM membership_cards').get() as { c: number }).c,
    committees: (db.prepare('SELECT COUNT(*) as c FROM committees').get() as { c: number }).c,
    certificates: (db.prepare('SELECT COUNT(*) as c FROM certificates').get() as { c: number }).c,
    mediaBlobs: (db.prepare('SELECT COUNT(*) as c FROM persistent_media_blobs').get() as { c: number }).c,
    assignmentsHistory: (db.prepare('SELECT COUNT(*) as c FROM admin_assignments_history').get() as { c: number }).c
  };

  const founders = db
    .prepare("SELECT member_number, full_name, position_title, status FROM members WHERE member_number IN ('000001','000002','000003','000004') ORDER BY member_number ASC")
    .all();

  const backups = fs.existsSync(BACKUPS_DIR)
    ? fs
        .readdirSync(BACKUPS_DIR)
        .filter((f) => f.endsWith('.db') || f.endsWith('.tar.gz'))
        .map((f) => {
          const st = fs.statSync(path.join(BACKUPS_DIR, f));
          return {
            filename: f,
            sizeBytes: st.size,
            updatedAt: st.mtime.toISOString()
          };
        })
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
        .slice(0, 20)
    : [];

  res.json({
    integrityOk,
    integrityResult: integrityRow?.integrity_check || 'unknown',
    dbSizeBytes: dbStat?.size || 0,
    uploadsDir: UPLOADS_DIR,
    counts,
    foundersCount: founders.length,
    founders,
    backups,
    checkedAt: new Date().toISOString()
  });
});

orgRouter.post('/system/create-backup', requireAnyPermission(['db:protection', 'settings', 'admins']), (req: AuthedRequest, res: Response) => {
  try {
    const label = String(req.body?.label || 'admin_manual').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'admin_manual';
    const snapshot = createVerifiedBackupSnapshot(label);
    logAudit(req, 'create_verified_backup', 'system', snapshot.filename, {
      sizeBytes: snapshot.sizeBytes,
      integrityOk: snapshot.integrityOk
    });
    res.json({
      success: true,
      snapshot,
      message: `تم إنشاء نسخة احتياطية موثقة وفحص سلامتها (${snapshot.filename}) بنجاح ✓`
    });
  } catch (err: any) {
    res.status(500).json({ error: `تعذر إنشاء النسخة الاحتياطية: ${err?.message || 'خطأ غير متوقع'}` });
  }
});

orgRouter.get('/system/backups/:filename', requireAnyPermission(['db:protection', 'settings', 'admins']), (req: AuthedRequest, res: Response) => {
  const filename = String(req.params.filename || '').trim();
  if (!/^[a-zA-Z0-9._-]+\.(db|tar\.gz)$/.test(filename)) {
    res.status(400).json({ error: 'اسم ملف النسخة الاحتياطية غير صالح' });
    return;
  }
  const baseDir = path.resolve(BACKUPS_DIR);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'ملف النسخة الاحتياطية غير موجود' });
    return;
  }
  logAudit(req, 'download_backup_snapshot', 'system', filename);
  res.download(resolved, filename);
});

export default orgRouter;
