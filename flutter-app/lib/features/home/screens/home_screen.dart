import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme.dart';
import '../../../services/socket_service.dart';
import '../../auth/providers/auth_provider.dart';
import '../../matching/screens/matches_screen.dart';
import '../../chat/providers/chat_provider.dart';
import '../../chat/screens/chat_list_screen.dart';
import '../../community/screens/community_screen.dart';
import '../../profile/providers/profile_provider.dart';
import '../../profile/screens/profile_screen.dart';
import '../../notifications/providers/notifications_provider.dart';

/// Main home screen with bottom navigation bar (or side rail on wide screens)
/// and a compact greeting header.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  int _currentIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(socketServiceProvider).connect();
    });
  }

  final List<Widget> _screens = const [
    MatchesScreen(embedded: true),
    ChatListScreen(),
    CommunityScreen(),
    ProfileScreen(),
  ];

  void _onSelectTab(int index) {
    setState(() => _currentIndex = index);
    if (index == 1) {
      ref.read(chatRoomsProvider.notifier).fetchRooms();
    }
  }

  String _getGreeting() {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  Widget _buildChatIcon(bool selected, int unreadChatCount) {
    final icon = Icon(selected ? Icons.chat_bubble : Icons.chat_bubble_outline);
    if (unreadChatCount <= 0) return icon;
    return Badge(
      label: Text(
        unreadChatCount > 99 ? '99+' : unreadChatCount.toString(),
        style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600),
      ),
      child: icon,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final authState = ref.watch(authProvider).valueOrNull;
    final profile = ref.watch(profileProvider).valueOrNull;
    final authUsername = authState is AuthAuthenticated ? authState.username : '';
    final username = authUsername.isNotEmpty ? authUsername : (profile?.username ?? '');

    // Trigger initial notifications & rooms state so badges stay up to date.
    ref.watch(notificationsProvider);
    final unreadCount = ref.watch(unreadNotificationCountProvider);
    final roomsState = ref.watch(chatRoomsProvider);
    final unreadChatCount = roomsState.rooms.fold<int>(
      0,
      (sum, room) => sum + room.unreadCount,
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        final isWide = constraints.maxWidth >= 840;

        return Scaffold(
          body: Row(
            children: [
              if (isWide)
                NavigationRail(
                  selectedIndex: _currentIndex,
                  onDestinationSelected: _onSelectTab,
                  labelType: NavigationRailLabelType.all,
                  leading: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: [colorScheme.primary, colorScheme.tertiary],
                        ),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Icon(
                        Icons.swap_horiz_rounded,
                        color: colorScheme.onPrimary,
                      ),
                    ),
                  ),
                  destinations: [
                    const NavigationRailDestination(
                      icon: Icon(Icons.handshake_outlined),
                      selectedIcon: Icon(Icons.handshake),
                      label: Text('Matches'),
                    ),
                    NavigationRailDestination(
                      icon: _buildChatIcon(false, unreadChatCount),
                      selectedIcon: _buildChatIcon(true, unreadChatCount),
                      label: const Text('Chat'),
                    ),
                    const NavigationRailDestination(
                      icon: Icon(Icons.forum_outlined),
                      selectedIcon: Icon(Icons.forum),
                      label: Text('Community'),
                    ),
                    const NavigationRailDestination(
                      icon: Icon(Icons.person_outline),
                      selectedIcon: Icon(Icons.person),
                      label: Text('Profile'),
                    ),
                  ],
                ),
              if (isWide)
                VerticalDivider(
                  width: 1,
                  thickness: 1,
                  color: colorScheme.outlineVariant.withOpacity(0.25),
                ),
              Expanded(
                child: Column(
                  children: [
                    _buildGreetingHeader(context, colorScheme, username, unreadCount),
                    Expanded(
                      child: IndexedStack(
                        index: _currentIndex,
                        children: _screens,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          bottomNavigationBar: isWide
              ? null
              : Container(
                  decoration: BoxDecoration(
                    border: Border(
                      top: BorderSide(
                        color: colorScheme.outlineVariant.withOpacity(0.3),
                        width: 0.5,
                      ),
                    ),
                  ),
                  child: NavigationBar(
                    height: 68,
                    selectedIndex: _currentIndex,
                    onDestinationSelected: _onSelectTab,
                    animationDuration: const Duration(milliseconds: 280),
                    destinations: [
                      const NavigationDestination(
                        icon: Icon(Icons.handshake_outlined),
                        selectedIcon: Icon(Icons.handshake),
                        label: 'Matches',
                      ),
                      NavigationDestination(
                        icon: _buildChatIcon(false, unreadChatCount),
                        selectedIcon: _buildChatIcon(true, unreadChatCount),
                        label: 'Chat',
                      ),
                      const NavigationDestination(
                        icon: Icon(Icons.forum_outlined),
                        selectedIcon: Icon(Icons.forum),
                        label: 'Community',
                      ),
                      const NavigationDestination(
                        icon: Icon(Icons.person_outline),
                        selectedIcon: Icon(Icons.person),
                        label: 'Profile',
                      ),
                    ],
                  ),
                ),
        );
      },
    );
  }

  Widget _buildGreetingHeader(
    BuildContext context,
    ColorScheme colorScheme,
    String username,
    int unreadCount,
  ) {
    final initial = username.isNotEmpty ? username[0].toUpperCase() : 'S';

    return Container(
      padding: EdgeInsets.only(
        top: MediaQuery.of(context).padding.top + 10,
        left: 16,
        right: 16,
        bottom: 10,
      ),
      decoration: BoxDecoration(
        color: colorScheme.surface,
        border: Border(
          bottom: BorderSide(
            color: colorScheme.outlineVariant.withOpacity(0.22),
            width: 0.8,
          ),
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [colorScheme.primary, colorScheme.tertiary],
              ),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Center(
              child: Text(
                initial,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      color: colorScheme.onPrimary,
                      fontWeight: FontWeight.w800,
                    ),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _getGreeting(),
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                        color: colorScheme.onSurfaceVariant,
                      ),
                ),
                Text(
                  username.isNotEmpty ? username : 'Welcome back',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: colorScheme.onSurface,
                        letterSpacing: -0.2,
                      ),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: () {
              final isDark = Theme.of(context).brightness == Brightness.dark;
              ref.read(themeModeProvider.notifier).state =
                  isDark ? ThemeMode.light : ThemeMode.dark;
            },
            tooltip: Theme.of(context).brightness == Brightness.dark
                ? 'Switch to light theme'
                : 'Switch to dark theme',
            style: IconButton.styleFrom(
              backgroundColor: colorScheme.surfaceContainerHighest.withOpacity(0.55),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            icon: Icon(
              Theme.of(context).brightness == Brightness.dark
                  ? Icons.light_mode_outlined
                  : Icons.dark_mode_outlined,
              color: colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: 6),
          IconButton(
            onPressed: () => context.push('/search'),
            tooltip: 'Search users',
            style: IconButton.styleFrom(
              backgroundColor: colorScheme.surfaceContainerHighest.withOpacity(0.55),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            icon: Icon(
              Icons.search_rounded,
              color: colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: 6),
          _buildNotificationBell(context, colorScheme, unreadCount),
        ],
      ),
    );
  }

  Widget _buildNotificationBell(
    BuildContext context,
    ColorScheme colorScheme,
    int unreadCount,
  ) {
    return IconButton(
      onPressed: () => context.push('/notifications'),
      tooltip: 'Notifications',
      style: IconButton.styleFrom(
        backgroundColor: colorScheme.surfaceContainerHighest.withOpacity(0.55),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
      ),
      icon: Badge(
        isLabelVisible: unreadCount > 0,
        label: Text(
          unreadCount > 99 ? '99+' : unreadCount.toString(),
          style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600),
        ),
        child: Icon(
          unreadCount > 0
              ? Icons.notifications_active_rounded
              : Icons.notifications_outlined,
          color: unreadCount > 0
              ? colorScheme.primary
              : colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}
