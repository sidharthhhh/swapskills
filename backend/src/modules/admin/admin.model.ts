import prisma from '../../config/prisma';

// ─── Admin User Queries ───────────────────────────────────────────────────────

export async function findAdminByUsername(username: string) {
  return prisma.adminUser.findUnique({
    where: { username },
    select: { id: true, username: true, email: true, password_hash: true, role: true, created_at: true },
  });
}

export async function findAdminById(id: number) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { id: true, username: true, email: true, role: true, created_at: true },
  });
}

// ─── Dashboard Stats ──────────────────────────────────────────────────────────

export async function getDashboardStats() {
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [
    dau,
    totalUsers,
    newUsersThisWeek,
    activeMatches,
    newMatchesToday,
    completedExchanges,
    totalRequests,
    totalMatches,
    openReports,
    recentUsers,
    allUserTrusts,
  ] = await Promise.all([
    prisma.user.count({
      where: { updated_at: { gte: oneDayAgo }, status: 'active' },
    }),
    prisma.user.count(),
    prisma.user.count({ where: { created_at: { gte: sevenDaysAgo } } }),
    prisma.match.count({ where: { status: 'active' } }),
    prisma.match.count({ where: { created_at: { gte: startOfToday } } }),
    prisma.match.count({ where: { status: 'completed' } }),
    prisma.matchRequest.count(),
    prisma.match.count(),
    prisma.report.count({ where: { status: 'open' } }),
    prisma.user.findMany({
      where: { updated_at: { gte: sevenDaysAgo } },
      select: { updated_at: true },
    }),
    prisma.user.findMany({
      select: { trust_score: true },
    }),
  ]);

  const trustBuckets = [
    { band: '90-100', count: 0 },
    { band: '70-89', count: 0 },
    { band: '50-69', count: 0 },
    { band: '<50', count: 0 },
  ];
  for (const u of allUserTrusts) {
    const score = Number(u.trust_score);
    if (score >= 90) trustBuckets[0].count += 1;
    else if (score >= 70) trustBuckets[1].count += 1;
    else if (score >= 50) trustBuckets[2].count += 1;
    else trustBuckets[3].count += 1;
  }

  // Build 7-day DAU series keyed by YYYY-MM-DD
  const dauByDay = new Map<string, number>();
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    dauByDay.set(day.toISOString().split('T')[0], 0);
  }
  for (const u of recentUsers) {
    const key = new Date(u.updated_at).toISOString().split('T')[0];
    if (dauByDay.has(key)) {
      dauByDay.set(key, (dauByDay.get(key) || 0) + 1);
    }
  }
  const dau_series = Array.from(dauByDay.entries()).map(([date, count]) => ({ date, count }));

  return {
    dau,
    total_users: totalUsers,
    new_users_this_week: newUsersThisWeek,
    active_matches: activeMatches,
    new_matches_today: newMatchesToday,
    completed_exchanges: completedExchanges,
    completed_today: 0,
    open_reports: openReports,
    dau_series,
    trust_distribution: trustBuckets,
    match_funnel: {
      requests: totalRequests,
      accepted: totalMatches,
      completed: completedExchanges,
    },
  };
}

// ─── User Management ──────────────────────────────────────────────────────────

export interface UserListFilters {
  status?: string;
  trust_min?: number;
  trust_max?: number;
  date_from?: string;
  date_to?: string;
  search?: string;
  page: number;
  limit: number;
}

export async function getUsers(filters: UserListFilters) {
  const where: any = {};

  if (filters.status) where.status = filters.status;
  if (filters.trust_min !== undefined || filters.trust_max !== undefined) {
    where.trust_score = {};
    if (filters.trust_min !== undefined) where.trust_score.gte = filters.trust_min;
    if (filters.trust_max !== undefined) where.trust_score.lte = filters.trust_max;
  }
  if (filters.date_from || filters.date_to) {
    where.created_at = {};
    if (filters.date_from) where.created_at.gte = new Date(filters.date_from);
    if (filters.date_to) where.created_at.lte = new Date(filters.date_to);
  }
  if (filters.search) {
    where.OR = [
      { username: { contains: filters.search, mode: 'insensitive' } }
    ];
  }

  const page = Number(filters.page) || 1;
  const limit = Number(filters.limit) || 20;
  const skip = (page - 1) * limit;

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
      select: {
        id: true,
        uid: true,
        username: true,
        status: true,
        trust_score: true,
        created_at: true,
        updated_at: true,
      },
    }),
  ]);

  return {
    users: users.map((user: any) => ({ ...user, trust_score: Number(user.trust_score) })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getUserById(userId: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      uid: true,
      username: true,
      bio: true,
      experience_level: true,
      availability: true,
      trust_score: true,
      status: true,
      cooldown_until: true,
      created_at: true,
      updated_at: true,
      teachSkills: { include: { skill: { select: { id: true, name: true, category: true } } } },
      learnSkills: { include: { skill: { select: { id: true, name: true, category: true } } } },
    },
  });
  if (!user) return null;
  return {
    ...user,
    trust_score: Number(user.trust_score),
    teach_skills: user.teachSkills.map((ts: any) => ts.skill),
    learn_skills: user.learnSkills.map((ls: any) => ls.skill),
  };
}

export async function getUserReputationHistory(userId: number) {
  return prisma.reputationEvent.findMany({
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
    take: 50,
  });
}

export async function updateUserStatus(
  userId: number,
  status: string,
  reason: string,
  durationDays?: number
) {
  const data: any = { status };
  if (status === 'cooldown') {
    const days = durationDays && durationDays > 0 ? durationDays : 7;
    data.cooldown_until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  } else if (status === 'active') {
    data.cooldown_until = null;
  }

  await prisma.user.update({
    where: { id: userId },
    data,
  });

  return { userId, status, reason };
}

// ─── Match Management ─────────────────────────────────────────────────────────

export interface MatchListFilters {
  status?: string;
  page: number;
  limit: number;
}

export async function getMatches(filters: MatchListFilters) {
  const where: any = {};
  if (filters.status) where.status = filters.status;

  const page = Number(filters.page) || 1;
  const limit = Number(filters.limit) || 20;
  const skip = (page - 1) * limit;

  const [total, matches] = await Promise.all([
    prisma.match.count({ where }),
    prisma.match.findMany({
      where,
      include: {
        userA: { select: { username: true } },
        userB: { select: { username: true } },
      },
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  const skillIds = new Set<number>();
  for (const match of matches) {
    skillIds.add(match.skill_a_teaches_b);
    skillIds.add(match.skill_b_teaches_a);
  }

  const skills = await prisma.skill.findMany({
    where: { id: { in: Array.from(skillIds) } },
    select: { id: true, name: true }
  });
  const skillMap = new Map(skills.map((skill: any) => [skill.id, skill.name]));

  const mappedMatches = matches.map((entry: any) => ({
    ...entry,
    user1_username: entry.userA.username,
    user2_username: entry.userB.username,
    skills: [skillMap.get(entry.skill_a_teaches_b) || 'Unknown', skillMap.get(entry.skill_b_teaches_a) || 'Unknown'],
  }));

  return { matches: mappedMatches, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getMatchById(matchId: number) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      userA: { select: { username: true } },
      userB: { select: { username: true } },
      sessions: {
        select: { id: true, scheduled_at: true, status: true },
        orderBy: { scheduled_at: 'desc' },
      },
    },
  });

  if (!match) return null;

  const skills = await prisma.skill.findMany({
    where: { id: { in: [match.skill_a_teaches_b, match.skill_b_teaches_a] } },
    select: { id: true, name: true }
  });
  const skillMap = new Map(skills.map((skill: any) => [skill.id, skill.name]));

  return {
    ...match,
    user1_username: match.userA.username,
    user2_username: match.userB.username,
    skills: [skillMap.get(match.skill_a_teaches_b) || 'Unknown', skillMap.get(match.skill_b_teaches_a) || 'Unknown'],
  };
}

export async function getMatchChatSummary(matchId: number) {
  const room = await prisma.chatRoom.findUnique({
    where: { match_id: matchId },
    include: {
      _count: { select: { messages: true } },
      messages: { orderBy: { created_at: 'desc' }, take: 1, select: { created_at: true } },
    },
  });

  if (!room) return null;

  return {
    room_id: room.id,
    message_count: room._count.messages,
    last_activity: room.messages.length > 0 ? room.messages[0].created_at : null,
  };
}

// ─── Report Management ────────────────────────────────────────────────────────

export interface ReportListFilters {
  status?: string;
  page: number;
  limit: number;
}

export async function getReports(filters: ReportListFilters) {
  const where: any = {};
  if (filters.status) where.status = filters.status;

  const page = Number(filters.page) || 1;
  const limit = Number(filters.limit) || 20;
  const skip = (page - 1) * limit;

  const [total, reports] = await Promise.all([
    prisma.report.count({ where }),
    prisma.report.findMany({
      where,
      include: { reporter: { select: { username: true } } },
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  // Batch resolve reported target usernames / snippets
  const userIds = new Set<number>();
  const postIds = new Set<number>();
  const commentIds = new Set<number>();
  const messageIds = new Set<number>();

  for (const r of reports as any[]) {
    if (r.target_type === 'user') userIds.add(r.target_id);
    else if (r.target_type === 'post') postIds.add(r.target_id);
    else if (r.target_type === 'comment') commentIds.add(r.target_id);
    else if (r.target_type === 'message') messageIds.add(r.target_id);
  }

  const [users, posts, comments, messages] = await Promise.all([
    userIds.size > 0
      ? prisma.user.findMany({ where: { id: { in: Array.from(userIds) } }, select: { id: true, username: true } })
      : Promise.resolve([]),
    postIds.size > 0
      ? prisma.post.findMany({ where: { id: { in: Array.from(postIds) } }, select: { id: true, content: true, author_id: true, author: { select: { username: true } } } })
      : Promise.resolve([]),
    commentIds.size > 0
      ? prisma.comment.findMany({ where: { id: { in: Array.from(commentIds) } }, select: { id: true, content: true, author_id: true, author: { select: { username: true } } } })
      : Promise.resolve([]),
    messageIds.size > 0
      ? prisma.message.findMany({ where: { id: { in: Array.from(messageIds) } }, select: { id: true, content: true, sender_id: true, sender: { select: { username: true } } } })
      : Promise.resolve([]),
  ]);

  const userMap = new Map((users as any[]).map((u) => [u.id, u.username]));
  const postMap = new Map((posts as any[]).map((p) => [p.id, p]));
  const commentMap = new Map((comments as any[]).map((c) => [c.id, c]));
  const messageMap = new Map((messages as any[]).map((m) => [m.id, m]));

  const enriched = (reports as any[]).map((r) => {
    let reported_username = `${r.target_type} #${r.target_id}`;
    let target_preview: string | null = null;
    let target_author_id: number | null = null;

    if (r.target_type === 'user') {
      reported_username = userMap.get(r.target_id) || `User #${r.target_id}`;
      target_author_id = r.target_id;
    } else if (r.target_type === 'post') {
      const p = postMap.get(r.target_id);
      if (p) {
        reported_username = p.author?.username || `User #${p.author_id}`;
        target_preview = p.content;
        target_author_id = p.author_id;
      }
    } else if (r.target_type === 'comment') {
      const c = commentMap.get(r.target_id);
      if (c) {
        reported_username = c.author?.username || `User #${c.author_id}`;
        target_preview = c.content;
        target_author_id = c.author_id;
      }
    } else if (r.target_type === 'message') {
      const m = messageMap.get(r.target_id);
      if (m) {
        reported_username = m.sender?.username || `User #${m.sender_id}`;
        target_preview = m.content;
        target_author_id = m.sender_id;
      }
    }

    return {
      ...r,
      reporter_username: r.reporter?.username ?? 'Unknown',
      reported_username,
      target_preview,
      target_author_id,
    };
  });

  return { reports: enriched, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getReportById(reportId: number) {
  return prisma.report.findUnique({
    where: { id: reportId },
    include: { reporter: { select: { username: true } } },
  });
}

export async function resolveReport(
  reportId: number,
  resolution: string,
  resolvedBy: number,
  notes?: string
) {
  const status = resolution === 'dismiss' ? 'dismissed' : 'resolved';
  await prisma.report.update({
    where: { id: reportId },
    data: { status, resolved_by: resolvedBy, resolution: notes || resolution },
  });
}

// ─── Post Management ──────────────────────────────────────────────────────────

export interface PostListFilters {
  status?: string;
  page: number;
  limit: number;
}

export async function getPosts(filters: PostListFilters) {
  const where: any = {};
  if (filters.status) where.status = filters.status;

  const page = Number(filters.page) || 1;
  const limit = Number(filters.limit) || 20;
  const skip = (page - 1) * limit;

  const [total, posts] = await Promise.all([
    prisma.post.count({ where }),
    prisma.post.findMany({
      where,
      include: {
        author: { select: { username: true } },
        community: { select: { name: true } },
      },
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  const enriched = (posts as any[]).map((p) => ({
    ...p,
    author_username: p.author?.username ?? 'Unknown',
    community_name: p.community?.name ?? 'Community',
  }));

  return { posts: enriched, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function updatePostStatus(postId: number, status: 'active' | 'flagged' | 'removed') {
  return prisma.post.update({
    where: { id: postId },
    data: { status },
  });
}

export async function removePost(postId: number) {
  await prisma.post.update({
    where: { id: postId },
    data: { status: 'removed' },
  });
}

export async function removeComment(commentId: number) {
  await prisma.comment.update({
    where: { id: commentId },
    data: { status: 'removed' },
  });
}

export async function getPostById(postId: number) {
  return prisma.post.findUnique({ where: { id: postId } });
}

export async function getCommentById(commentId: number) {
  return prisma.comment.findUnique({ where: { id: commentId } });
}

// ─── Skills Analytics ─────────────────────────────────────────────────────────

export async function getSkillsAnalytics() {
  const [skills, activeMatches] = await Promise.all([
    prisma.skill.findMany({
      select: {
        id: true,
        name: true,
        category: true,
        _count: { select: { teachSkills: true, learnSkills: true } },
      },
    }),
    prisma.match.findMany({
      where: { status: 'active' },
      select: { skill_a_teaches_b: true, skill_b_teaches_a: true },
    }),
  ]);

  const matchCountMap = new Map<number, number>();
  for (const m of activeMatches as any[]) {
    matchCountMap.set(m.skill_a_teaches_b, (matchCountMap.get(m.skill_a_teaches_b) || 0) + 1);
    if (m.skill_b_teaches_a !== m.skill_a_teaches_b) {
      matchCountMap.set(m.skill_b_teaches_a, (matchCountMap.get(m.skill_b_teaches_a) || 0) + 1);
    }
  }

  return skills.map((skill: any) => ({
    id: skill.id,
    name: skill.name,
    category: skill.category,
    supply: skill._count.teachSkills,
    demand: skill._count.learnSkills,
    active_matches: matchCountMap.get(skill.id) || 0,
  })).sort((first: any, second: any) => second.demand - first.demand);
}

export async function getTrendingSkills() {
  const skills = await getSkillsAnalytics();
  return skills
    .map((skill: any) => ({ ...skill, activity_count: skill.supply + skill.demand }))
    .filter((skill: any) => skill.activity_count > 0)
    .sort((first: any, second: any) => second.activity_count - first.activity_count)
    .slice(0, 20);
}

// ─── Reputation Outliers ──────────────────────────────────────────────────────

export async function getReputationOutliers() {
  const [users, penaltyGroups] = await Promise.all([
    prisma.user.findMany({
      where: {
        OR: [
          { trust_score: { lt: 60 } },
          { status: { in: ['cooldown', 'suspended', 'banned'] } },
        ],
      },
      orderBy: { trust_score: 'asc' },
    }),
    prisma.reputationEvent.groupBy({
      by: ['user_id', 'event_type'],
      where: {
        event_type: { in: ['ghosting_penalty', 'no_show_penalty'] },
      },
      _count: true,
    }),
  ]);

  const ghostMap = new Map<number, number>();
  const noShowMap = new Map<number, number>();
  for (const row of penaltyGroups as any[]) {
    if (row.event_type === 'ghosting_penalty') {
      ghostMap.set(row.user_id, row._count);
    } else if (row.event_type === 'no_show_penalty') {
      noShowMap.set(row.user_id, row._count);
    }
  }

  return users.map((user: any) => ({
    ...user,
    trust_score: Number(user.trust_score),
    ghost_count: ghostMap.get(user.id) || 0,
    no_shows: noShowMap.get(user.id) || 0,
  }));
}

// ─── Audit Log ────────────────────────────────────────────────────────────────

export interface AuditLogFilters {
  admin_id?: number;
  admin?: string;
  action?: string;
  date_from?: string;
  date_to?: string;
  page: number;
  limit: number;
}

export async function getAuditLog(filters: AuditLogFilters) {
  const where: any = {};
  if (filters.admin_id) where.admin_id = filters.admin_id;
  if (filters.admin) {
    where.admin = { username: { contains: filters.admin, mode: 'insensitive' } };
  }
  if (filters.action) where.action = filters.action;
  if (filters.date_from || filters.date_to) {
    where.created_at = {};
    if (filters.date_from) where.created_at.gte = new Date(filters.date_from);
    if (filters.date_to) where.created_at.lte = new Date(filters.date_to);
  }

  const page = Number(filters.page) || 1;
  const limit = Number(filters.limit) || 20;
  const skip = (page - 1) * limit;

  const [total, entries] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: { admin: { select: { username: true } } },
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  return {
    entries: entries.map((entry: any) => ({
      ...entry,
      id: Number(entry.id),
      admin_username: entry.admin?.username ?? 'System',
    })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function recordAuditLog(
  adminId: number,
  action: string,
  targetType: string,
  targetId: number,
  metadata?: any
) {
  await prisma.auditLog.create({
    data: {
      admin_id: adminId,
      action,
      target_type: targetType,
      target_id: targetId,
      metadata: metadata || {},
    },
  });
}

// ─── Admin Accounts & Platform Settings ───────────────────────────────────────

export async function listAdminUsers() {
  return prisma.adminUser.findMany({
    select: { id: true, username: true, email: true, role: true, created_at: true },
    orderBy: { created_at: 'asc' },
  });
}

export async function createAdminUser(
  username: string,
  email: string,
  passwordHash: string,
  role: string
) {
  return prisma.adminUser.create({
    data: { username, email, password_hash: passwordHash, role },
    select: { id: true, username: true, email: true, role: true, created_at: true },
  });
}

async function ensurePlatformConfigTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PlatformConfig" (
      "key" VARCHAR(100) NOT NULL,
      "value" JSONB NOT NULL,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "PlatformConfig_pkey" PRIMARY KEY ("key")
    )
  `);
}

export async function getPlatformSettings() {
  try {
    const rows = await prisma.platformConfig.findMany();
    const result: Record<string, any> = {};
    for (const row of rows) {
      result[row.key] = row.value;
    }
    return result;
  } catch (err: any) {
    if (err?.code === 'P2021') {
      await ensurePlatformConfigTable();
      return {};
    }
    throw err;
  }
}

export async function upsertPlatformSetting(key: string, value: any) {
  try {
    await prisma.platformConfig.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  } catch (err: any) {
    if (err?.code === 'P2021') {
      await ensurePlatformConfigTable();
      await prisma.platformConfig.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      });
      return;
    }
    throw err;
  }
}
