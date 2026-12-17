import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_card_swiper/flutter_card_swiper.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../services/api_service.dart';
import '../providers/matching_provider.dart';

/// Main matches screen with swipeable card-stack interface.
/// Shows anonymous user suggestions for skill exchange matching.
class MatchesScreen extends ConsumerStatefulWidget {
  /// When true, renders a compact sub-header instead of a full AppBar
  /// (used inside [HomeScreen] which already renders the top greeting bar).
  final bool embedded;

  const MatchesScreen({super.key, this.embedded = false});

  @override
  ConsumerState<MatchesScreen> createState() => _MatchesScreenState();
}

class _MatchesScreenState extends ConsumerState<MatchesScreen> {
  final CardSwiperController _swiperController = CardSwiperController();

  @override
  void dispose() {
    _swiperController.dispose();
    super.dispose();
  }

  Future<void> _sendMatchRequest(MatchSuggestion suggestion) async {
    final api = ref.read(apiServiceProvider);
    try {
      // suggestion.learnSkillId = what partner wants to learn (so sender teaches it)
      // suggestion.teachSkillId = what partner can teach (so sender learns it)
      final response = await api.dio.post(
        '/api/v1/matches/request',
        data: {
          'receiverId': int.tryParse(suggestion.userId) ?? suggestion.userId,
          'teachSkillId':
              int.tryParse(suggestion.learnSkillId) ?? suggestion.learnSkillId,
          'learnSkillId':
              int.tryParse(suggestion.teachSkillId) ?? suggestion.teachSkillId,
        },
      );
      if (mounted &&
          (response.statusCode == 200 || response.statusCode == 201)) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            content: Text('Match request sent to ${suggestion.username}!'),
            backgroundColor: Colors.green.shade700,
          ),
        );
      }
    } on DioException catch (e) {
      if (!mounted) return;
      final statusCode = e.response?.statusCode;
      final data = e.response?.data;
      String message = 'Failed to send request. Try again.';
      if (data is Map) {
        if (data['error'] is Map && data['error']['message'] is String) {
          message = data['error']['message'] as String;
        } else if (data['message'] is String) {
          message = data['message'] as String;
        }
      }
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text(message),
          backgroundColor:
              statusCode == 409 ? Colors.orange.shade800 : Colors.red.shade700,
        ),
      );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            content: const Text('Failed to send request. Try again.'),
            backgroundColor: Colors.red.shade700,
          ),
        );
      }
    }
  }

  bool _onSwipe(
    int previousIndex,
    int? currentIndex,
    CardSwiperDirection direction,
    List<MatchSuggestion> suggestions,
  ) {
    if (direction == CardSwiperDirection.right) {
      _sendMatchRequest(suggestions[previousIndex]);
    }
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final suggestionsAsync = ref.watch(suggestionsProvider);
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    final body = Column(
      children: [
        if (widget.embedded) _buildEmbeddedToolbar(context, suggestionsAsync),
        Expanded(
          child: suggestionsAsync.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (error, _) => Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.cloud_off_rounded,
                        size: 52, color: colorScheme.error),
                    const SizedBox(height: 12),
                    Text(
                      'Failed to load match suggestions',
                      style: theme.textTheme.titleMedium
                          ?.copyWith(fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      onPressed: () =>
                          ref.read(suggestionsProvider.notifier).refresh(),
                      icon: const Icon(Icons.refresh_rounded),
                      label: const Text('Retry'),
                    ),
                  ],
                ),
              ),
            ),
            data: (suggestions) {
              if (suggestions.isEmpty) {
                return Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 360),
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            padding: const EdgeInsets.all(20),
                            decoration: BoxDecoration(
                              color:
                                  colorScheme.primaryContainer.withOpacity(0.4),
                              shape: BoxShape.circle,
                            ),
                            child: Icon(
                              Icons.explore_off_rounded,
                              size: 48,
                              color: colorScheme.primary,
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'No new matches right now',
                            style: theme.textTheme.titleLarge
                                ?.copyWith(fontWeight: FontWeight.w700),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Add more skills you can teach and want to learn to unlock complementary partners.',
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: colorScheme.onSurfaceVariant,
                            ),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 20),
                          Wrap(
                            spacing: 12,
                            runSpacing: 8,
                            alignment: WrapAlignment.center,
                            children: [
                              OutlinedButton.icon(
                                onPressed: () => context.push('/profile'),
                                icon: const Icon(Icons.tune_rounded),
                                label: const Text('Edit Skills'),
                              ),
                              FilledButton.icon(
                                onPressed: () => ref
                                    .read(suggestionsProvider.notifier)
                                    .refresh(),
                                icon: const Icon(Icons.refresh_rounded),
                                label: const Text('Refresh'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              }

              return Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: Column(
                    children: [
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                          child: CardSwiper(
                            controller: _swiperController,
                            cardsCount: suggestions.length,
                            numberOfCardsDisplayed: suggestions.length < 3
                                ? suggestions.length
                                : 3,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 4, vertical: 6),
                            onSwipe: (prev, curr, dir) =>
                                _onSwipe(prev, curr, dir, suggestions),
                            onEnd: () {
                              ref.read(suggestionsProvider.notifier).refresh();
                            },
                            cardBuilder: (context, index, percentThresholdX,
                                percentThresholdY) {
                              return _SuggestionCard(
                                  suggestion: suggestions[index]);
                            },
                          ),
                        ),
                      ),
                      // Tactile action controls
                      Padding(
                        padding: const EdgeInsets.fromLTRB(24, 8, 24, 16),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            _ActionCircleButton(
                              icon: Icons.close_rounded,
                              label: 'Skip',
                              color: Colors.red.shade600,
                              backgroundColor: Colors.red.withOpacity(0.1),
                              onTap: () => _swiperController
                                  .swipe(CardSwiperDirection.left),
                            ),
                            const SizedBox(width: 20),
                            _ActionCircleButton(
                              icon: Icons.refresh_rounded,
                              label: 'Reload',
                              size: 46,
                              iconSize: 22,
                              color: colorScheme.onSurfaceVariant,
                              backgroundColor: colorScheme
                                  .surfaceContainerHighest
                                  .withOpacity(0.7),
                              onTap: () => ref
                                  .read(suggestionsProvider.notifier)
                                  .refresh(),
                            ),
                            const SizedBox(width: 20),
                            _ActionCircleButton(
                              icon: Icons.handshake_rounded,
                              label: 'Connect',
                              color: Colors.white,
                              backgroundColor: Colors.green.shade600,
                              onTap: () => _swiperController
                                  .swipe(CardSwiperDirection.right),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );

    if (widget.embedded) {
      return Scaffold(body: body);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Find Matches'),
        actions: [
          IconButton(
            icon: const Icon(Icons.people_outline_rounded),
            tooltip: 'Active Matches',
            onPressed: () => context.push('/matches/active'),
          ),
          IconButton(
            icon: const Icon(Icons.inbox_outlined),
            tooltip: 'Pending Requests',
            onPressed: () => context.push('/matches/pending'),
          ),
        ],
      ),
      body: body,
    );
  }

  Widget _buildEmbeddedToolbar(
    BuildContext context,
    AsyncValue<List<MatchSuggestion>> suggestionsAsync,
  ) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final count = suggestionsAsync.valueOrNull?.length;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Row(
        children: [
          Expanded(
            child: Row(
              children: [
                Text(
                  'Discover',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.2,
                  ),
                ),
                if (count != null && count > 0) ...[
                  const SizedBox(width: 8),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: colorScheme.primaryContainer,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(
                      '$count',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: colorScheme.onPrimaryContainer,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          _ToolbarChip(
            icon: Icons.people_outline_rounded,
            label: 'Active',
            onTap: () => context.push('/matches/active'),
          ),
          const SizedBox(width: 8),
          _ToolbarChip(
            icon: Icons.inbox_outlined,
            label: 'Requests',
            onTap: () => context.push('/matches/pending'),
          ),
        ],
      ),
    );
  }
}

class _ToolbarChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _ToolbarChip({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Material(
      color: colorScheme.surfaceContainerHighest.withOpacity(0.55),
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 16, color: colorScheme.primary),
              const SizedBox(width: 6),
              Text(
                label,
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: colorScheme.onSurface,
                    ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ActionCircleButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final Color backgroundColor;
  final VoidCallback onTap;
  final double size;
  final double iconSize;

  const _ActionCircleButton({
    required this.icon,
    required this.label,
    required this.color,
    required this.backgroundColor,
    required this.onTap,
    this.size = 60,
    this.iconSize = 28,
  });

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: label,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Material(
            color: backgroundColor,
            shape: const CircleBorder(),
            elevation: 3,
            shadowColor: Colors.black26,
            child: InkWell(
              onTap: onTap,
              customBorder: const CircleBorder(),
              child: SizedBox(
                width: size,
                height: size,
                child: Icon(icon, color: color, size: iconSize),
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                  fontWeight: FontWeight.w600,
                ),
          ),
        ],
      ),
    );
  }
}

/// Overflow-safe, responsive card widget displaying an anonymous user suggestion.
class _SuggestionCard extends StatelessWidget {
  final MatchSuggestion suggestion;

  const _SuggestionCard({required this.suggestion});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return GestureDetector(
      onTap: () => context.push('/user/${suggestion.uid}'),
      child: Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(24),
          color: colorScheme.surface,
          border: Border.all(
            color: colorScheme.outlineVariant.withOpacity(0.45),
          ),
          boxShadow: [
            BoxShadow(
              color: colorScheme.shadow.withOpacity(isDark ? 0.35 : 0.10),
              blurRadius: 24,
              offset: const Offset(0, 10),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(24),
          child: LayoutBuilder(
            builder: (context, constraints) {
              final compact = constraints.maxHeight < 390;

              return SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: constraints.maxHeight),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Hero header banner
                      Container(
                        padding: EdgeInsets.fromLTRB(
                          18,
                          compact ? 14 : 20,
                          18,
                          compact ? 14 : 18,
                        ),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                            colors: [
                              colorScheme.primaryContainer,
                              colorScheme.secondaryContainer,
                            ],
                          ),
                        ),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(3),
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: colorScheme.surface,
                                boxShadow: [
                                  BoxShadow(
                                    color: Colors.black.withOpacity(0.08),
                                    blurRadius: 10,
                                    offset: const Offset(0, 4),
                                  ),
                                ],
                              ),
                              child: CircleAvatar(
                                radius: compact ? 26 : 32,
                                backgroundColor: colorScheme.primary,
                                child: Text(
                                  suggestion.username.isNotEmpty
                                      ? suggestion.username[0].toUpperCase()
                                      : '?',
                                  style: theme.textTheme.headlineSmall?.copyWith(
                                    color: colorScheme.onPrimary,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    suggestion.username,
                                    style: theme.textTheme.titleLarge?.copyWith(
                                      fontWeight: FontWeight.w800,
                                      color: colorScheme.onPrimaryContainer,
                                      letterSpacing: -0.3,
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  const SizedBox(height: 6),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: colorScheme.surface
                                          .withOpacity(0.88),
                                      borderRadius: BorderRadius.circular(20),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.verified_rounded,
                                            size: 15,
                                            color: Colors.amber.shade700),
                                        const SizedBox(width: 5),
                                        Text(
                                          'Trust ${suggestion.trustScore.toStringAsFixed(0)}',
                                          style: theme.textTheme.labelMedium
                                              ?.copyWith(
                                            fontWeight: FontWeight.w700,
                                            color: colorScheme.onSurface,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),

                      // Skill Exchange Section
                      Padding(
                        padding: EdgeInsets.fromLTRB(
                          16,
                          compact ? 12 : 18,
                          16,
                          compact ? 8 : 12,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            _buildSkillTile(
                              context,
                              icon: Icons.school_rounded,
                              badge: 'CAN TEACH YOU',
                              skill: suggestion.teachSkillName,
                              accentColor: Colors.teal.shade600,
                              compact: compact,
                            ),
                            Padding(
                              padding: EdgeInsets.symmetric(
                                  vertical: compact ? 6 : 10),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Divider(
                                      color: colorScheme.outlineVariant
                                          .withOpacity(0.4),
                                    ),
                                  ),
                                  Container(
                                    margin: const EdgeInsets.symmetric(
                                        horizontal: 10),
                                    padding: const EdgeInsets.all(6),
                                    decoration: BoxDecoration(
                                      color: colorScheme.primaryContainer
                                          .withOpacity(0.6),
                                      shape: BoxShape.circle,
                                    ),
                                    child: Icon(
                                      Icons.swap_vert_rounded,
                                      size: 16,
                                      color: colorScheme.primary,
                                    ),
                                  ),
                                  Expanded(
                                    child: Divider(
                                      color: colorScheme.outlineVariant
                                          .withOpacity(0.4),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            _buildSkillTile(
                              context,
                              icon: Icons.lightbulb_rounded,
                              badge: 'WANTS TO LEARN',
                              skill: suggestion.learnSkillName,
                              accentColor: colorScheme.primary,
                              compact: compact,
                            ),
                          ],
                        ),
                      ),

                      // Footer hint
                      Padding(
                        padding: EdgeInsets.fromLTRB(
                          16,
                          4,
                          16,
                          compact ? 12 : 16,
                        ),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 8),
                          decoration: BoxDecoration(
                            color: colorScheme.surfaceContainerHighest
                                .withOpacity(0.45),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(
                                Icons.touch_app_rounded,
                                size: 15,
                                color: colorScheme.onSurfaceVariant,
                              ),
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  'Tap card for profile • Swipe right to connect',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: theme.textTheme.labelSmall?.copyWith(
                                    color: colorScheme.onSurfaceVariant,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _buildSkillTile(
    BuildContext context, {
    required IconData icon,
    required String badge,
    required String skill,
    required Color accentColor,
    required bool compact,
  }) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: 14,
        vertical: compact ? 10 : 14,
      ),
      decoration: BoxDecoration(
        color: accentColor.withOpacity(0.08),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: accentColor.withOpacity(0.22)),
      ),
      child: Row(
        children: [
          Container(
            padding: EdgeInsets.all(compact ? 9 : 11),
            decoration: BoxDecoration(
              color: accentColor.withOpacity(0.15),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, size: compact ? 20 : 22, color: accentColor),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  badge,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: accentColor,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.6,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  skill,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: colorScheme.onSurface,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
