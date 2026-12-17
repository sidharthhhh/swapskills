import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../services/api_service.dart';
import '../providers/profile_provider.dart';

/// Provider to fetch a public user profile by UID.
final userPreviewProvider =
    FutureProvider.family<UserProfile?, String>((ref, uid) async {
  try {
    final api = ref.read(apiServiceProvider);
    final response = await api.dio.get('/api/v1/users/$uid');

    if (response.statusCode == 200 && response.data['success'] == true) {
      return UserProfile.fromJson(response.data['data'] as Map<String, dynamic>);
    }
  } on DioException catch (_) {
    // Failed to fetch user profile.
  }
  return null;
});

/// Screen showing a detailed preview of another user's profile.
class UserPreviewScreen extends ConsumerWidget {
  final String uid;

  const UserPreviewScreen({super.key, required this.uid});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profileAsync = ref.watch(userPreviewProvider(uid));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Profile'),
        actions: [
          if (profileAsync.valueOrNull != null)
            PopupMenuButton<String>(
              onSelected: (value) {
                final profile = profileAsync.valueOrNull!;
                if (value == 'report') {
                  _showReportUserDialog(context, ref, profile);
                } else if (value == 'block') {
                  _confirmBlockUser(context, ref, profile);
                }
              },
              itemBuilder: (context) => const [
                PopupMenuItem(
                  value: 'report',
                  child: Row(
                    children: [
                      Icon(Icons.flag_outlined, size: 18, color: Colors.orange),
                      SizedBox(width: 8),
                      Text('Report User'),
                    ],
                  ),
                ),
                PopupMenuItem(
                  value: 'block',
                  child: Row(
                    children: [
                      Icon(Icons.block, size: 18, color: Colors.red),
                      SizedBox(width: 8),
                      Text('Block User'),
                    ],
                  ),
                ),
              ],
            ),
        ],
      ),
      body: profileAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, __) => const Center(child: Text('Failed to load profile')),
        data: (profile) {
          if (profile == null) {
            return const Center(child: Text('User not found'));
          }
          return _buildContent(context, ref, profile);
        },
      ),
    );
  }

  Widget _buildContent(BuildContext context, WidgetRef ref, UserProfile profile) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return Column(
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Header with avatar, name, trust score
                Center(
                  child: Column(
                    children: [
                      _TrustScoreRing(score: profile.trustScore),
                      const SizedBox(height: 16),
                      Text(
                        profile.username,
                        style: theme.textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      _ExperienceLevelBadge(level: profile.experienceLevel),
                    ],
                  ),
                ),
                const SizedBox(height: 24),

                // Bio
                if (profile.bio != null && profile.bio!.isNotEmpty) ...[
                  Text('About', style: theme.textTheme.titleMedium),
                  const SizedBox(height: 8),
                  Text(
                    profile.bio!,
                    style: theme.textTheme.bodyLarge,
                  ),
                  const SizedBox(height: 24),
                ],

                // Teach skills
                Text('Can Teach', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (profile.teachSkills.isEmpty)
                  Text(
                    'No teach skills listed',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: colorScheme.onSurfaceVariant,
                      fontStyle: FontStyle.italic,
                    ),
                  )
                else
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: profile.teachSkills.map((skill) {
                      return Chip(
                        avatar: Icon(Icons.school, size: 16, color: Colors.green.shade700),
                        label: Text(skill.name),
                        backgroundColor: colorScheme.primaryContainer.withOpacity(0.5),
                      );
                    }).toList(),
                  ),
                const SizedBox(height: 24),

                // Learn skills
                Text('Wants to Learn', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (profile.learnSkills.isEmpty)
                  Text(
                    'No learn skills listed',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: colorScheme.onSurfaceVariant,
                      fontStyle: FontStyle.italic,
                    ),
                  )
                else
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: profile.learnSkills.map((skill) {
                      return Chip(
                        avatar: Icon(Icons.lightbulb, size: 16, color: Colors.blue.shade700),
                        label: Text(skill.name),
                        backgroundColor: colorScheme.secondaryContainer.withOpacity(0.5),
                      );
                    }).toList(),
                  ),
              ],
            ),
          ),
        ),
        // Send Request button
        Container(
          padding: EdgeInsets.only(
            left: 16,
            right: 16,
            bottom: MediaQuery.of(context).padding.bottom + 16,
            top: 12,
          ),
          decoration: BoxDecoration(
            color: colorScheme.surface,
            border: Border(
              top: BorderSide(
                color: colorScheme.outlineVariant.withOpacity(0.3),
              ),
            ),
          ),
          child: SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: () => _sendRequest(context, ref, profile),
              icon: const Icon(Icons.handshake),
              label: const Text('Send Request'),
            ),
          ),
        ),
      ],
    );
  }

  Future<void> _sendRequest(BuildContext context, WidgetRef ref, UserProfile profile) async {
    if (profile.teachSkills.isEmpty || profile.learnSkills.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This user has no skills configured for matching')),
      );
      return;
    }

    final receiverId = int.tryParse(profile.id ?? '');
    if (receiverId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Unable to identify target user ID')),
      );
      return;
    }

    final myProfile = ref.read(profileProvider).valueOrNull;
    // Sender teaches something the receiver wants to learn; sender learns something the receiver teaches.
    final myTeachIds = myProfile?.teachSkills.map((s) => s.id).toSet() ?? <String>{};
    final myLearnIds = myProfile?.learnSkills.map((s) => s.id).toSet() ?? <String>{};

    final teachSkill = profile.learnSkills.firstWhere(
      (s) => myTeachIds.contains(s.id),
      orElse: () => profile.learnSkills.first,
    );
    final learnSkill = profile.teachSkills.firstWhere(
      (s) => myLearnIds.contains(s.id),
      orElse: () => profile.teachSkills.first,
    );

    try {
      final api = ref.read(apiServiceProvider);
      final response = await api.dio.post(
        '/api/v1/matches/request',
        data: {
          'receiverId': receiverId,
          'teachSkillId': int.tryParse(teachSkill.id) ?? teachSkill.id,
          'learnSkillId': int.tryParse(learnSkill.id) ?? learnSkill.id,
        },
      );

      if (context.mounted) {
        if (response.statusCode == 200 || response.statusCode == 201) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Match request sent!'),
              backgroundColor: Colors.green,
            ),
          );
        }
      }
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Failed to send request. Try again.'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  Future<void> _showReportUserDialog(
    BuildContext context,
    WidgetRef ref,
    UserProfile profile,
  ) async {
    final targetId = int.tryParse(profile.id ?? '');
    if (targetId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Unable to identify user for report')),
      );
      return;
    }

    String selectedReason = 'spam';
    final detailController = TextEditingController();

    final submitted = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: Text('Report ${profile.username}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              DropdownButtonFormField<String>(
                initialValue: selectedReason,
                decoration: const InputDecoration(
                  labelText: 'Reason',
                  border: OutlineInputBorder(),
                ),
                items: const [
                  DropdownMenuItem(value: 'spam', child: Text('Spam')),
                  DropdownMenuItem(value: 'harassment', child: Text('Harassment')),
                  DropdownMenuItem(value: 'ghosting', child: Text('Ghosting / No-show')),
                  DropdownMenuItem(value: 'inappropriate', child: Text('Inappropriate content')),
                  DropdownMenuItem(value: 'other', child: Text('Other')),
                ],
                onChanged: (val) {
                  if (val != null) setState(() => selectedReason = val);
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: detailController,
                decoration: const InputDecoration(
                  labelText: 'Details (optional)',
                  border: OutlineInputBorder(),
                ),
                maxLines: 3,
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Submit Report'),
            ),
          ],
        ),
      ),
    );

    final detail = detailController.text.trim();
    detailController.dispose();

    if (submitted != true || !context.mounted) return;

    try {
      final api = ref.read(apiServiceProvider);
      await api.dio.post(
        '/api/v1/users/me/report',
        data: {
          'targetType': 'user',
          'targetId': targetId,
          'reason': selectedReason,
          if (detail.isNotEmpty) 'detail': detail,
        },
      );
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Report submitted. Thank you for helping keep SwapSkills safe.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Failed to submit report. Please try again.'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  Future<void> _confirmBlockUser(
    BuildContext context,
    WidgetRef ref,
    UserProfile profile,
  ) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Block ${profile.username}?'),
        content: const Text(
          'You will no longer match with or receive messages from this user.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Block'),
          ),
        ],
      ),
    );

    if (confirm != true || !context.mounted) return;

    try {
      final api = ref.read(apiServiceProvider);
      await api.dio.post('/api/v1/users/me/block/$uid');
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('${profile.username} has been blocked.')),
        );
        Navigator.of(context).pop();
      }
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Failed to block user. Please try again.'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }
}

/// Circular trust score ring widget.
class _TrustScoreRing extends StatelessWidget {
  final double score;

  const _TrustScoreRing({required this.score});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final normalizedScore = (score / 100).clamp(0.0, 1.0);

    Color scoreColor;
    if (score >= 75) {
      scoreColor = Colors.green;
    } else if (score >= 50) {
      scoreColor = Colors.orange;
    } else {
      scoreColor = Colors.red;
    }

    return SizedBox(
      width: 96,
      height: 96,
      child: CustomPaint(
        painter: _RingPainter(
          progress: normalizedScore,
          color: scoreColor,
          backgroundColor: theme.colorScheme.surfaceContainerHighest,
        ),
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                score.toInt().toString(),
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                  color: scoreColor,
                ),
              ),
              Text(
                'Trust',
                style: theme.textTheme.labelSmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  final double progress;
  final Color color;
  final Color backgroundColor;

  _RingPainter({
    required this.progress,
    required this.color,
    required this.backgroundColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.width - 10) / 2;
    const strokeWidth = 8.0;

    final bgPaint = Paint()
      ..color = backgroundColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;

    canvas.drawCircle(center, radius, bgPaint);

    final progressPaint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;

    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      2 * math.pi * progress,
      false,
      progressPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _RingPainter oldDelegate) {
    return oldDelegate.progress != progress || oldDelegate.color != color;
  }
}

/// Experience level badge.
class _ExperienceLevelBadge extends StatelessWidget {
  final String level;

  const _ExperienceLevelBadge({required this.level});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    Color badgeColor;
    IconData badgeIcon;
    switch (level) {
      case 'expert':
        badgeColor = Colors.purple;
        badgeIcon = Icons.star;
        break;
      case 'advanced':
        badgeColor = Colors.blue;
        badgeIcon = Icons.trending_up;
        break;
      case 'intermediate':
        badgeColor = Colors.orange;
        badgeIcon = Icons.school;
        break;
      default:
        badgeColor = Colors.green;
        badgeIcon = Icons.eco;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: badgeColor.withOpacity(0.1),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: badgeColor.withOpacity(0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(badgeIcon, size: 16, color: badgeColor),
          const SizedBox(width: 6),
          Text(
            _capitalize(level),
            style: theme.textTheme.labelMedium?.copyWith(
              color: badgeColor,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  String _capitalize(String s) {
    if (s.isEmpty) return s;
    return s[0].toUpperCase() + s.substring(1);
  }
}
