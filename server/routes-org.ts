import { Router, type Response } from 'express';
import { db } from './db.ts';
import {
  type AuthedRequest,
  ROLE_PERMISSIONS,
  getAdminCommitteeScope,
  isUpperInitiativeAdmin,
  logAudit,
  requireAnyPermission,
  requireAuth
} from './auth.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { syncPublicSeoFiles } from './seo.ts';

const orgRouter = Router();

const ROLE_DEFAULT_TITLES: Record<string, string> = {
  president: 'رئيس المبادرة',
  vice_president: 'نائب رئيس المبادرة',
  assistant_president: 'مساعد رئيس المبادرة',
  committee_head: 'رئيس اللجنة',
  committee_vp: 'نائب رئيس اللجنة',
  committee_assistant: 'مساعد رئيس اللجنة',
  committee_member: 'عضو لجنة'
};

function resolveCommitteeScope(req: AuthedRequest): { scoped: boolean; committeeId: number | null } {
  const committeeId = getAdminCommitteeScope(req.user);
  return { scoped: committeeId !== null, committeeId };
}

function syncCommitteeLeadershipNames(committeeId: number) {
  const activeMembers = db
    .prepare(
      `SELECT id, full_name, committee_role, position_title
       FROM members
       WHERE committee_id = ? AND status = 'active'
       ORDER BY id ASC`
    )
    .all(committeeId) as any[];

  const head = activeMembers.find((m) => m.committee_role === 'committee_head' || m.position_title === 'رئيس اللجنة');
  const vps = activeMembers.filter(
    (m) => m.id !== head?.id && (m.committee_role === 'committee_vp' || String(m.position_title || '').includes('نائب'))
  );
  const assistants = activeMembers.filter(
    (m) =>
      m.id !== head?.id &&
      !vps.some((v) => v.id === m.id) &&
      (m.committee_role === 'committee_assistant' || String(m.position_title || '').includes('مساعد'))
  );

  db.prepare(
    `UPDATE committees
     SET head_name = CASE WHEN ? != '' THEN ? ELSE head_name END,
         deputy_head_name = ?,
         coordinator_name = ?
     WHERE id = ?`
  ).run(
    head?.full_name || '',
    head?.full_name || '',
    vps.map((v) => v.full_name).join(' ، '),
    assistants.map((a) => a.full_name).join(' ، '),
    committeeId
  );
}

// ==================== ORGANIZATIONAL HIERARCHY OVERVIEW ====================
orgRouter.get(
  '/org/hierarchy',
  requireAnyPermission(['leadership', 'committees', 'members', 'admins']),
  (_req: AuthedRequest, res: Response) => {
    const activeMembers = db
      .prepare(
        `SELECT m.id, m.member_number, m.full_name, m.full_name_en, m.avatar_url, m.email, m.phone,
                m.governorate, m.committee_id, m.committee_role, m.position_title, m.approved_admin_role,
                m.is_certified_trainer, m.joined_at, c.name_ar as committee_name
         FROM members m
         LEFT JOIN committees c ON c.id = m.committee_id
         WHERE m.status = 'active'
         ORDER BY m.id ASC`
      )
      .all() as any[];

    const initiativeLeadership = {
      president: activeMembers.filter(
        (m) => m.committee_role === 'president' || (m.position_title === 'رئيس المبادرة' && !String(m.position_title).includes('نائب'))
      ),
      vice_presidents: activeMembers.filter(
        (m) => m.committee_role === 'vice_president' || String(m.position_title || '').includes('نائب رئيس المبادرة')
      ),
      assistants: activeMembers.filter(
        (m) => m.committee_role === 'assistant_president' || String(m.position_title || '').includes('مساعد رئيس المبادرة')
      ),
      leadershipTable: db
        .prepare(
          `SELECT l.*, c.name_ar as committee_name
           FROM leadership l LEFT JOIN committees c ON c.id = l.committee_id
           ORDER BY l.sort_order ASC, l.id ASC`
        )
        .all()
    };

    const committees = db
      .prepare('SELECT * FROM committees ORDER BY sort_order ASC, id ASC')
      .all() as any[];

    const structuredCommittees = committees.map((c) => {
      const cm = activeMembers.filter((m) => Number(m.committee_id) === Number(c.id));
      const head = cm.find((m) => m.committee_role === 'committee_head' || m.position_title === 'رئيس اللجنة') || null;
      const vps = cm.filter(
        (m) => m.id !== head?.id && (m.committee_role === 'committee_vp' || String(m.position_title || '').includes('نائب'))
      );
      const assistants = cm.filter(
        (m) =>
          m.id !== head?.id &&
          !vps.some((v) => v.id === m.id) &&
          (m.committee_role === 'committee_assistant' || String(m.position_title || '').includes('مساعد'))
      );
      return {
        ...c,
        head,
        vps,
        assistants,
        members: cm,
        membersCount: cm.length
      };
    });

    const executiveIds = new Set(
      [...initiativeLeadership.president, ...initiativeLeadership.vice_presidents, ...initiativeLeadership.assistants].map(
        (x) => x.id
      )
    );
    const unassignedMembers = activeMembers.filter((m) => !m.committee_id && !executiveIds.has(m.id));

    const history = db
      .prepare(
        `SELECT h.*, m.full_name as member_name, m.member_number, c.name_ar as committee_name
         FROM admin_assignments_history h
         JOIN members m ON m.id = h.member_id
         LEFT JOIN committees c ON c.id = h.committee_id
         ORDER BY h.id DESC
         LIMIT 100`
      )
      .all();

    res.json({
      initiativeLeadership,
      committees: structuredCommittees,
      activeMembers,
      unassignedMembers,
      history,
      totalActiveMembers: activeMembers.length
    });
  }
);

// ==================== ASSIGN / PROMOTE / TRANSFER ORG ROLE ====================
orgRouter.post(
  '/org/assign',
  requireAnyPermission(['leadership', 'committees', 'members', 'admins']),
  (req: AuthedRequest, res: Response) => {
    const b = req.body || {};
    const memberId = Number(b.member_id || 0);
    const roleKey = String(b.role_key || 'committee_member').trim();
    const scopeType = roleKey === 'president' || roleKey === 'vice_president' || roleKey === 'assistant_president' ? 'initiative' : 'committee';
    const committeeId = scopeType === 'committee' && b.committee_id ? Number(b.committee_id) : b.committee_id ? Number(b.committee_id) : null;
    const positionTitle = String(b.position_title || ROLE_DEFAULT_TITLES[roleKey] || 'عضو لجنة').trim();
    const notes = String(b.notes || '').trim();
    const actionType = String(b.action_type || 'assign').trim();
    const grantAdminRole = String(b.grant_admin_role || '').trim();

    if (!memberId) {
      res.status(400).json({ error: 'يرجى اختيار العضو أولاً' });
      return;
    }

    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
    if (!member) {
      res.status(404).json({ error: 'العضو غير موجود' });
      return;
    }

    if (scopeType === 'initiative' && !isUpperInitiativeAdmin(req.user) && !req.user?.permissions.includes('leadership')) {
      res.status(403).json({ error: 'تعيين المناصب القيادية العليا للمبادرة يتطلب صلاحية القيادة العليا' });
      return;
    }

    if (scopeType === 'committee' && !committeeId) {
      res.status(400).json({ error: 'يرجى تحديد اللجنة لهذا التعيين' });
      return;
    }

    const oldCommitteeId = member.committee_id ? Number(member.committee_id) : null;

    const tx = db.transaction(() => {
      db.prepare("UPDATE admin_assignments_history SET is_current = 0, ended_at = date('now') WHERE member_id = ? AND is_current = 1").run(
        memberId
      );

      db.prepare(
        `INSERT INTO admin_assignments_history (member_id, scope_type, committee_id, position_title, role_key, action_type, assigned_by, is_current, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(memberId, scopeType, committeeId, positionTitle, roleKey, actionType, req.user?.email || 'admin', notes);

      db.prepare(
        `UPDATE members
         SET committee_id = ?, committee_role = ?, position_title = ?,
             approved_admin_role = CASE WHEN ? != '' THEN ? ELSE approved_admin_role END
         WHERE id = ?`
      ).run(committeeId, roleKey, positionTitle, grantAdminRole, grantAdminRole, memberId);

      // Sync committee_members entry for committee-scoped roles
      if (committeeId) {
        const existingCm = db
          .prepare('SELECT id FROM committee_members WHERE member_id = ? AND committee_id = ? LIMIT 1')
          .get(memberId, committeeId) as { id: number } | undefined;
        const isHead = roleKey === 'committee_head' ? 1 : 0;
        if (existingCm) {
          db.prepare('UPDATE committee_members SET person_name = ?, role_title = ?, is_head = ? WHERE id = ?').run(
            member.full_name,
            positionTitle,
            isHead,
            existingCm.id
          );
        } else {
          db.prepare(
            'INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url, bio, is_head) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(committeeId, memberId, member.full_name, positionTitle, member.avatar_url || '', '', isHead);
        }
        syncCommitteeLeadershipNames(committeeId);
      }

      if (oldCommitteeId && oldCommitteeId !== committeeId) {
        syncCommitteeLeadershipNames(oldCommitteeId);
      }

      // Sync executive tiers in leadership table if matching name exists
      if (scopeType === 'initiative') {
        const existingLead = db
          .prepare('SELECT id FROM leadership WHERE lower(trim(name_ar)) = lower(trim(?)) LIMIT 1')
          .get(member.full_name) as { id: number } | undefined;
        const tierMap: Record<string, string> = {
          president: 'president',
          vice_president: 'vice_president',
          assistant_president: 'assistant'
        };
        const tier = tierMap[roleKey] || 'board';
        if (existingLead) {
          db.prepare('UPDATE leadership SET role_ar = ?, tier = ?, is_active = 1 WHERE id = ?').run(
            positionTitle,
            tier,
            existingLead.id
          );
        } else {
          db.prepare(
            `INSERT INTO leadership (name_ar, name_en, role_ar, role_en, tier, committee_id, governorate, avatar_url, bio_ar, sort_order, is_active)
             VALUES (?, ?, ?, '', ?, NULL, ?, ?, '', 5, 1)`
          ).run(member.full_name, member.full_name_en || '', positionTitle, tier, member.governorate || '', member.avatar_url || '');
        }
      }

      // Optional RBAC promotion when Super Admin grants an admin role & member already has user_id
      if (grantAdminRole && ROLE_PERMISSIONS[grantAdminRole] && req.user?.adminRole === 'super_admin' && member.user_id) {
        const existingAdm = db.prepare('SELECT id FROM admins WHERE user_id = ?').get(member.user_id) as { id: number } | undefined;
        const scope = scopeType === 'committee' ? 'committee' : 'global';
        if (existingAdm) {
          db.prepare('UPDATE admins SET role = ?, permissions_json = ?, title_ar = ?, committee_id = ?, scope_type = ? WHERE user_id = ?').run(
            grantAdminRole,
            JSON.stringify(ROLE_PERMISSIONS[grantAdminRole]),
            positionTitle,
            committeeId,
            scope,
            member.user_id
          );
        } else {
          db.prepare('INSERT INTO admins (user_id, role, permissions_json, title_ar, committee_id, scope_type) VALUES (?, ?, ?, ?, ?, ?)').run(
            member.user_id,
            grantAdminRole,
            JSON.stringify(ROLE_PERMISSIONS[grantAdminRole]),
            positionTitle,
            committeeId,
            scope
          );
        }
        db.prepare('UPDATE users SET role = ? WHERE id = ?').run(grantAdminRole, member.user_id);
      }
    });

    tx();
    logAudit(req, 'org_assign', 'member', memberId, { roleKey, committeeId, positionTitle });
    syncPublicSeoFiles();
    broadcastLiveSync('org');
    broadcastLiveSync('committees');

    res.json({ success: true, message: 'تم تحديث الموقع التنظيمي للعضو وتوثيق السجل بنجاح ✓' });
  }
);

// ==================== COMMITTEE WORKSPACE (SCOPED BY COMMITTEE FOR HEADS/VPS) ====================
orgRouter.get(
  '/committee-workspace',
  requireAnyPermission(['committees:workspace', 'committees']),
  (req: AuthedRequest, res: Response) => {
    const scope = resolveCommitteeScope(req);
    const allCommittees = db.prepare('SELECT * FROM committees WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all() as any[];

    let selectedCommitteeId: number | null = scope.scoped ? scope.committeeId : null;
    if (!scope.scoped) {
      const requested = Number(req.query.committee_id || 0);
      selectedCommitteeId = requested || (allCommittees[0]?.id ?? null);
    }

    const committee = selectedCommitteeId
      ? (db.prepare('SELECT * FROM committees WHERE id = ?').get(selectedCommitteeId) as any)
      : null;

    if (!committee) {
      res.json({
        committee: null,
        committeesList: scope.scoped ? [] : allCommittees,
        members: [],
        applications: [],
        announcements: [],
        events: [],
        stats: { membersCount: 0, pendingAppsCount: 0, eventsCount: 0, announcementsCount: 0 }
      });
      return;
    }

    const members = db
      .prepare(
        `SELECT id, member_number, full_name, email, phone, governorate, position_title, committee_role,
                avatar_url, status, is_certified_trainer, joined_at
         FROM members
         WHERE committee_id = ? AND status != 'archived'
         ORDER BY CASE committee_role
           WHEN 'committee_head' THEN 0
           WHEN 'committee_vp' THEN 1
           WHEN 'committee_assistant' THEN 2
           ELSE 3 END, id ASC`
      )
      .all(committee.id) as any[];

    const applications = db
      .prepare(
        `SELECT id, application_number, full_name, phone, email, governorate, status, skills, weekly_hours, created_at
         FROM membership_applications
         WHERE COALESCE(assigned_committee_id, preferred_committee_id) = ?
         ORDER BY created_at DESC LIMIT 50`
      )
      .all(committee.id) as any[];

    const announcements = db
      .prepare('SELECT * FROM committee_announcements WHERE committee_id = ? ORDER BY is_pinned DESC, id DESC LIMIT 40')
      .all(committee.id) as any[];

    const events = db
      .prepare('SELECT * FROM events WHERE committee_id = ? ORDER BY event_date DESC LIMIT 20')
      .all(committee.id) as any[];

    res.json({
      committee,
      committeesList: scope.scoped ? [committee] : allCommittees,
      isScoped: scope.scoped,
      members,
      applications,
      announcements,
      events,
      stats: {
        membersCount: members.filter((m) => m.status === 'active').length,
        pendingAppsCount: applications.filter((a) => ['new', 'under_review', 'needs_info'].includes(a.status)).length,
        eventsCount: events.length,
        announcementsCount: announcements.length
      }
    });
  }
);

orgRouter.post(
  '/committee-workspace/announcements',
  requireAnyPermission(['committees:workspace', 'committees']),
  (req: AuthedRequest, res: Response) => {
    const scope = resolveCommitteeScope(req);
    const committeeId = scope.scoped ? scope.committeeId : Number(req.body?.committee_id || 0);
    if (!committeeId) {
      res.status(400).json({ error: 'يرجى تحديد اللجنة أولاً' });
      return;
    }
    const title_ar = String(req.body?.title_ar || '').trim();
    const body_ar = String(req.body?.body_ar || '').trim();
    const is_pinned = req.body?.is_pinned ? 1 : 0;
    if (!title_ar || !body_ar) {
      res.status(400).json({ error: 'عنوان الإعلان ومحتواه مطلوبان' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO committee_announcements (committee_id, title_ar, body_ar, author_name, author_email, is_pinned)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(committeeId, title_ar, body_ar, req.user?.name || 'إدارة اللجنة', req.user?.email || '', is_pinned);

    logAudit(req, 'create', 'committee_announcement', info.lastInsertRowid, { committeeId, title_ar });
    broadcastLiveSync('committees');
    res.json(db.prepare('SELECT * FROM committee_announcements WHERE id = ?').get(info.lastInsertRowid));
  }
);

orgRouter.delete(
  '/committee-workspace/announcements/:id',
  requireAnyPermission(['committees:workspace', 'committees']),
  (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const scope = resolveCommitteeScope(req);
    const existing = db.prepare('SELECT * FROM committee_announcements WHERE id = ?').get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'الإعلان غير موجود' });
      return;
    }
    if (scope.scoped && Number(existing.committee_id) !== Number(scope.committeeId)) {
      res.status(403).json({ error: 'لا يمكنك حذف إعلان لجنة أخرى' });
      return;
    }
    db.prepare('DELETE FROM committee_announcements WHERE id = ?').run(id);
    logAudit(req, 'delete', 'committee_announcement', id);
    res.json({ success: true });
  }
);

orgRouter.patch(
  '/committee-workspace/members/:memberId/role',
  requireAnyPermission(['committees:workspace', 'committees']),
  (req: AuthedRequest, res: Response) => {
    const memberId = Number(req.params.memberId);
    const scope = resolveCommitteeScope(req);
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
    if (!member) {
      res.status(404).json({ error: 'العضو غير موجود' });
      return;
    }
    if (scope.scoped && Number(member.committee_id) !== Number(scope.committeeId)) {
      res.status(403).json({ error: 'هذا العضو لا يتبع لجنتك' });
      return;
    }
    const roleKey = String(req.body?.committee_role || member.committee_role || 'committee_member');
    const allowedCommitteeRoles = new Set(['committee_head', 'committee_vp', 'committee_assistant', 'committee_member']);
    if (!allowedCommitteeRoles.has(roleKey)) {
      res.status(400).json({ error: 'الدور التنظيمي غير صالح لنطاق اللجنة' });
      return;
    }
    const positionTitle = String(req.body?.position_title || ROLE_DEFAULT_TITLES[roleKey] || 'عضو لجنة').trim();
    db.prepare('UPDATE members SET committee_role = ?, position_title = ? WHERE id = ?').run(roleKey, positionTitle, memberId);
    if (member.committee_id) {
      syncCommitteeLeadershipNames(Number(member.committee_id));
    }
    logAudit(req, 'update_committee_role', 'member', memberId, { roleKey, positionTitle });
    broadcastLiveSync('committees');
    res.json({ success: true });
  }
);

// Compatibility alias for /api/auth/session or auth checks
orgRouter.get('/org/me-scope', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json(resolveCommitteeScope(req));
});

export default orgRouter;
