import { logger } from '../../config/logger';
import { AppError } from '../../utils/AppError';
import { sanitize } from '../../utils/sanitize';
import prisma from '../../config/prisma';
import { createNotification } from '../notifications/notifications.service';
import * as communityModel from './community.model';

async function containsBlockedKeyword(text: string): Promise<boolean> {
  try {
    const row = await prisma.platformConfig.findUnique({ where: { key: 'keyword_filter' } });
    const cfg = row?.value as { enabled?: boolean; keywords?: string[] } | undefined;
    if (!cfg || cfg.enabled === false || !Array.isArray(cfg.keywords) || cfg.keywords.length === 0) {
      return false;
    }
    const lower = text.toLowerCase();
    return cfg.keywords.some(
      (kw) => typeof kw === 'string' && kw.trim().length > 0 && lower.includes(kw.trim().toLowerCase())
    );
  } catch {
    return false;
  }
}

/**
 * Community service — business logic for communities, posts, comments, and upvotes.
 */

// ─── Communities ─────────────────────────────────────────────────────────────

/**
 * List all communities.
 */
export async function listCommunities() {
  return communityModel.findAllCommunities();
}

// ─── Posts ───────────────────────────────────────────────────────────────────

export interface PaginatedPosts {
  posts: communityModel.PostRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Get paginated posts for a community.
 * Filters out posts from users blocked by the authenticated user.
 */
export async function getCommunityPosts(
  communityId: number,
  userId: number | null,
  page: number,
  limit: number
): Promise<PaginatedPosts> {
  const exists = await communityModel.communityExists(communityId);
  if (!exists) {
    throw new AppError(404, 'Community not found');
  }

  const offset = (page - 1) * limit;
  const [posts, total] = await Promise.all([
    communityModel.findPostsByCommunity(communityId, userId, limit, offset),
    communityModel.countPostsByCommunity(communityId, userId),
  ]);

  return {
    posts,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Create a new post in a community.
 */
export async function createPost(
  communityId: number,
  authorId: number,
  content: string
) {
  const exists = await communityModel.communityExists(communityId);
  if (!exists) {
    throw new AppError(404, 'Community not found');
  }

  const sanitizedContent = sanitize(content);
  const flagged = await containsBlockedKeyword(sanitizedContent);
  const result = await communityModel.createPost(
    communityId,
    authorId,
    sanitizedContent,
    flagged ? 'flagged' : 'active'
  );

  logger.info('Post created', {
    postId: result.insertId,
    communityId,
    authorId,
    status: result.status,
  });

  return { id: result.insertId, status: result.status };
}

/**
 * Delete a post. Only the author can delete their own post.
 */
export async function deletePost(postId: number, userId: number): Promise<void> {
  const post = await communityModel.findPostById(postId);
  if (!post || post.status === 'removed') {
    throw new AppError(404, 'Post not found');
  }

  if (post.author_id !== userId) {
    throw new AppError(403, 'You can only delete your own posts');
  }

  await communityModel.deletePost(postId);

  logger.info('Post deleted', { postId, userId });
}

// ─── Upvotes ─────────────────────────────────────────────────────────────────

/**
 * Toggle upvote on a post.
 */
export async function upvotePost(postId: number, userId: number): Promise<{ upvoted: boolean; upvotes: number }> {
  const post = await communityModel.findPostById(postId);
  if (!post || post.status === 'removed') {
    throw new AppError(404, 'Post not found');
  }

  const result = await communityModel.togglePostVote(userId, postId);
  logger.info('Post upvote toggled', { postId, userId, upvoted: result.upvoted });
  return result;
}

/**
 * Upvote a comment. Deduplicated via CommentVote table.
 */
export async function upvoteComment(commentId: number, userId: number): Promise<void> {
  const comment = await communityModel.findCommentById(commentId);
  if (!comment || comment.status === 'removed') {
    throw new AppError(404, 'Comment not found');
  }

  const result = await communityModel.insertCommentVote(userId, commentId);
  if (result.affectedRows > 0) {
    await communityModel.incrementCommentUpvotes(commentId);
    logger.info('Comment upvoted', { commentId, userId });
  }
}

// ─── Comments ────────────────────────────────────────────────────────────────

/**
 * Add a comment to a post.
 */
export async function addComment(
  postId: number,
  authorId: number,
  content: string,
  parentId?: number
) {
  const post = await communityModel.findPostById(postId);
  if (!post || post.status === 'removed') {
    throw new AppError(404, 'Post not found');
  }

  // Validate parent comment exists if parentId is provided
  let parentCommentAuthorId: number | null = null;
  if (parentId) {
    const parentComment = await communityModel.findCommentById(parentId);
    if (!parentComment || parentComment.post_id !== postId) {
      throw new AppError(400, 'Invalid parent comment');
    }
    parentCommentAuthorId = parentComment.author_id;
  }

  const sanitizedContent = sanitize(content);
  const result = await communityModel.createComment(
    postId,
    authorId,
    sanitizedContent,
    parentId || null
  );

  logger.info('Comment created', {
    commentId: result.insertId,
    postId,
    authorId,
  });

  // Notify post author and parent comment author (best-effort, excluding self-replies)
  const notifyUserIds = new Set<number>();
  if (post.author_id !== authorId) notifyUserIds.add(post.author_id);
  if (parentCommentAuthorId && parentCommentAuthorId !== authorId) notifyUserIds.add(parentCommentAuthorId);

  for (const targetUserId of notifyUserIds) {
    try {
      await createNotification(targetUserId, 'community_reply', {
        postId,
        commentId: result.insertId,
        message: 'Someone replied to your community post',
      });
    } catch (err) {
      logger.warn('Failed to create community reply notification', {
        targetUserId,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  return { id: result.insertId };
}

/**
 * Get comments for a post, filtering blocked users.
 */
export async function getPostComments(postId: number, userId: number | null) {
  const post = await communityModel.findPostById(postId);
  if (!post || post.status === 'removed') {
    throw new AppError(404, 'Post not found');
  }

  return communityModel.findCommentsByPost(postId, userId);
}

// ─── Trending ────────────────────────────────────────────────────────────────

/**
 * Get top 10 trending posts by upvotes from the last 7 days.
 */
export async function getTrendingPosts(userId: number | null = null) {
  return communityModel.findTrendingPosts(userId);
}
