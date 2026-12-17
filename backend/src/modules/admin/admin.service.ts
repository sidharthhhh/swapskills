import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import * as adminModel from './admin.model';
import { getAdminJwtSecret } from '../../middlewares/adminAuth';
import { applyReputationEvent, applyCustomDelta } from '../reputation/reputation.service';
import prisma from '../../config/prisma';
import { AppError } from '../../utils/AppError';
import { logger } from '../../config/logger';

const ADMIN_JWT_EXPIRES_IN = '8h';

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function loginAdmin(username: string, password: string) {
  const admin = await adminModel.findAdminByUsername(username);
  if (!admin) {
    throw new AppError(401, 'Invalid credentials');
  }

  const isValid = await bcrypt.compare(password, admin.password_hash);
  if (!isValid) {
    throw new AppError(401, 'Invalid credentials');
  }

  const token = jwt.sign(
    { sub: admin.id, username: admin.username, role: admin.role },
    getAdminJwtSecret(),
    { algorithm: 'HS256', expiresIn: ADMIN_JWT_EXPIRES_IN }
  );

  logger.info('Admin login successful', { adminId: admin.id, username: admin.username });

  return {
    token,
    admin: {
      id: admin.id,
      username: admin.username,
      email: admin.email,
      role: admin.role,
    },
  };
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

export async function getDashboardStats() {
  return adminModel.getDashboardStats();
}

// ─── User Management ──────────────────────────────────────────────────────────

export async function getUsers(filters: adminModel.UserListFilters) {
  return adminModel.getUsers(filters);
}

export async function getUserDetail(userId: number) {
  const user = await adminModel.getUserById(userId);
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  const reputationHistory = await adminModel.getUserReputationHistory(userId);
  return { ...user, reputation_history: reputationHistory };
}

export async function updateUserStatus(
  userId: number,
  status: string,
  reason: string,
  adminId: number,
  duration?: number
) {
  const user = await adminModel.getUserById(userId);
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  const result = await adminModel.updateUserStatus(userId, status, reason, duration);

  if (status === 'suspended') {
    await applyReputationEvent(userId, 'suspended', reason);
  }

  // Record audit log
  await adminModel.recordAuditLog(adminId, `user_status_${status}`, 'user', userId, {
    previous_status: user.status,
    new_status: status,
    reason,
    ...(duration ? { duration_days: duration } : {}),
  });

  logger.info('Admin updated user status', { adminId, userId, status, reason });

  return result;
}

// ─── Match Management ─────────────────────────────────────────────────────────

export async function getMatches(filters: adminModel.MatchListFilters) {
  return adminModel.getMatches(filters);
}

export async function getMatchDetail(matchId: number) {
  const match = await adminModel.getMatchById(matchId);
  if (!match) {
    throw new AppError(404, 'Match not found');
  }

  const chatSummary = await adminModel.getMatchChatSummary(matchId);
  return { ...match, chat_summary: chatSummary };
}

// ─── Report Management ────────────────────────────────────────────────────────

export async function getReports(filters: adminModel.ReportListFilters) {
  return adminModel.getReports(filters);
}

export async function getReportDetail(reportId: number) {
  const report = await adminModel.getReportById(reportId);
  if (!report) {
    throw new AppError(404, 'Report not found');
  }
  return report;
}

export async function resolveReport(
  reportId: number,
  resolution: string,
  adminId: number,
  notes?: string
) {
  const report = await adminModel.getReportById(reportId);
  if (!report) {
    throw new AppError(404, 'Report not found');
  }

  await adminModel.resolveReport(reportId, resolution, adminId, notes);

  // Determine affected target user for moderation actions
  let affectedUserId: number | null = null;
  if (report.target_type === 'user') {
    affectedUserId = report.target_id;
  } else if (report.target_type === 'post') {
    const post = await adminModel.getPostById(report.target_id);
    if (post) affectedUserId = post.author_id;
    if (resolution === 'remove_content' || resolution === 'suspend_user') {
      await adminModel.removePost(report.target_id);
    }
  } else if (report.target_type === 'comment') {
    const comment = await adminModel.getCommentById(report.target_id);
    if (comment) affectedUserId = comment.author_id;
    if (resolution === 'remove_content' || resolution === 'suspend_user') {
      await adminModel.removeComment(report.target_id);
    }
  }

  if (resolution === 'suspend_user' && affectedUserId) {
    await adminModel.updateUserStatus(affectedUserId, 'suspended', `Suspended via report #${reportId}`);
    await applyReputationEvent(affectedUserId, 'suspended', `Suspended via report #${reportId}`);
  } else if (resolution === 'remove_content' && affectedUserId) {
    await applyReputationEvent(affectedUserId, 'report_resolved', `Content removed via report #${reportId}`);
  }

  // Record audit log
  await adminModel.recordAuditLog(adminId, `report_${resolution}`, 'report', reportId, {
    target_type: report.target_type,
    target_id: report.target_id,
    notes,
  });

  logger.info('Admin resolved report', { adminId, reportId, resolution });
}

// ─── Post Management ──────────────────────────────────────────────────────────

export async function getPosts(filters: adminModel.PostListFilters) {
  return adminModel.getPosts(filters);
}

export async function removePost(postId: number, adminId: number) {
  await adminModel.removePost(postId);

  // Record audit log
  await adminModel.recordAuditLog(adminId, 'post_removed', 'post', postId, {});

  logger.info('Admin removed post', { adminId, postId });
}

export async function updatePostStatus(
  postId: number,
  status: 'active' | 'flagged' | 'removed',
  adminId: number
) {
  try {
    await adminModel.updatePostStatus(postId, status);
  } catch (err: any) {
    if (err.code === 'P2025') {
      throw new AppError(404, 'Post not found');
    }
    throw err;
  }

  const action = status === 'active' ? 'post_approved' : status === 'removed' ? 'post_removed' : 'post_flagged';
  await adminModel.recordAuditLog(adminId, action, 'post', postId, { status });

  logger.info('Admin updated post status', { adminId, postId, status });
  return { id: postId, status };
}

// ─── Skills Analytics ─────────────────────────────────────────────────────────

export async function addSkill(name: string, category: string, adminId: number) {
  // Insert into skills table
  const newSkill = await prisma.skill.create({
    data: { name, category }
  });

  // Also create the corresponding community hub if one doesn't exist
  await prisma.community.create({
    data: {
      skill_id: newSkill.id,
      name: `${newSkill.name} Hub`,
      description: `Discuss, share resources, and ask questions about ${newSkill.name}.`,
    },
  });

  // Record audit log
  await adminModel.recordAuditLog(adminId, 'skill_added', 'skill', newSkill.id, { name, category });

  // Invalidate skills cache in Redis (Redis removed)
  // await redisClient.del('skills:all', 'skills:categories', 'skills:gap');

  logger.info('Admin added skill', { adminId, skillId: newSkill.id, name, category });

  return { id: newSkill.id, name, category };
}

export async function deleteSkill(skillId: number, adminId: number) {
  try {
    // Delete the skill (cascade deletes associations based on prisma schema)
    await prisma.skill.delete({ where: { id: skillId } });
  } catch (err: any) {
    if (err.code === 'P2025') {
      throw new AppError(404, 'Skill not found');
    }
    throw err;
  }

  // Record audit log
  await adminModel.recordAuditLog(adminId, 'skill_deleted', 'skill', skillId, {});

  // Invalidate skills cache in Redis (Redis removed)
  // await redisClient.del('skills:all', 'skills:categories', 'skills:gap');

  logger.info('Admin deleted skill', { adminId, skillId });
}

export async function getSkillsAnalytics() {
  return adminModel.getSkillsAnalytics();
}

export async function getTrendingSkills() {
  return adminModel.getTrendingSkills();
}

// ─── Reputation Outliers ──────────────────────────────────────────────────────

export async function getReputationOutliers() {
  return adminModel.getReputationOutliers();
}

export async function adjustReputation(
  userId: number,
  delta: number,
  reason: string,
  adminId: number
) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  const result = await applyCustomDelta(userId, delta, reason);
  await adminModel.recordAuditLog(adminId, 'reputation_adjusted', 'user', userId, {
    delta,
    newScore: result.newScore,
    reason,
  });

  logger.info('Admin adjusted user reputation', { adminId, userId, delta, newScore: result.newScore });
  return result;
}

// ─── Audit Log ────────────────────────────────────────────────────────────────

export async function getAuditLog(filters: adminModel.AuditLogFilters) {
  return adminModel.getAuditLog(filters);
}

// ─── Admin Accounts & Settings ────────────────────────────────────────────────

export async function listAdmins() {
  return adminModel.listAdminUsers();
}

export async function createAdmin(
  username: string,
  email: string,
  password: string,
  role: string,
  creatorAdminId: number
) {
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const created = await adminModel.createAdminUser(username, email, passwordHash, role);
    await adminModel.recordAuditLog(creatorAdminId, 'admin_created', 'admin_user', created.id, {
      username,
      role,
    });
    return created;
  } catch (err: any) {
    if (err.code === 'P2002') {
      throw new AppError(409, 'Admin username or email already exists');
    }
    throw err;
  }
}

export async function getSettings() {
  return adminModel.getPlatformSettings();
}

export async function updateSettings(
  payload: { config?: Record<string, any>; keywords?: string[]; keywordFilterEnabled?: boolean },
  adminId: number
) {
  if (payload.config !== undefined) {
    await adminModel.upsertPlatformSetting('platform_config', payload.config);
  }
  if (payload.keywords !== undefined || payload.keywordFilterEnabled !== undefined) {
    const existing = await adminModel.getPlatformSettings();
    const currentFilter = existing.keyword_filter || {};
    await adminModel.upsertPlatformSetting('keyword_filter', {
      keywords: payload.keywords ?? currentFilter.keywords ?? [],
      enabled: payload.keywordFilterEnabled ?? currentFilter.enabled ?? true,
    });
  }

  await adminModel.recordAuditLog(adminId, 'settings_updated', 'platform_config', 0, payload);
  return adminModel.getPlatformSettings();
}
