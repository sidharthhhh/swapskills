# SwapSkills Flutter App — Architecture & Client Design

Cross-platform Flutter client targeting Android, iOS, and Web using **Riverpod**, **GoRouter**, **Dio**, and **Socket.IO**.

---

## 1. Architecture Overview

The client uses a **feature-first modular structure** (`flutter-app/lib/`):

```text
lib/
├── main.dart                  # Dotenv loading & ProviderScope bootstrap
├── core/
│   ├── constants.dart         # Base API URL (local / Render toggle), Socket.IO namespace, timeouts
│   ├── router.dart            # GoRouter routes + AuthState redirect guard
│   └── theme.dart             # Light/dark Material 3 theme
├── services/
│   ├── api_service.dart       # Dio HTTP client + JWT injection + queued 401 refresh interceptor
│   ├── secure_storage_service.dart
│   ├── storage_stub.dart      # Native encrypted FlutterSecureStorage implementation
│   ├── storage_web.dart       # Web localStorage implementation
│   └── socket_service.dart    # Socket.IO /chat client with pending room queue & auto-reconnect
└── features/
    ├── auth/                  # Login, Register, Recovery, Onboarding
    ├── home/                  # Adaptive shell (Bottom NavigationBar / wide-screen NavigationRail)
    ├── matching/              # Suggestions swipe cards, active matches, pending requests
    ├── chat/                  # Room list + real-time/REST hybrid ChatScreen (code, files, replies, reactions)
    ├── sessions/              # Session scheduling & history
    ├── community/             # Topic hubs, posts, nested comments & voting
    ├── notifications/         # In-app notification center & unread badge
    ├── profile/               # Self profile, skill editing, public user preview & match request
    └── search/                # Username / skill search
```

---

## 2. Design & Production Edge Cases Handled

### A. Concurrent Token Refresh Queue (`services/api_service.dart`)
- Multiple screens/providers (e.g. `HomeScreen` loading notifications, profile, and matches) often fire parallel API calls when an access token expires.
- `_onError` coalesces concurrent `401` responses behind a single in-flight `_refreshFuture` so only **one** `POST /api/auth/refresh` call executes (preventing refresh-token reuse invalidation!), then retries every waiting request with a `_retried` loop guard.
- `401` errors on `/api/auth/*` (such as wrong login credentials) bypass token refresh and surface the server error message immediately.

### B. Hybrid REST + Socket.IO Chat Reliability (`services/socket_service.dart`, `features/chat/`)
- **Pending Room Auto-Join**: Opening a chat deep-link triggers `joinRoom(roomId)` before the Socket.IO handshake completes. `SocketService` records `_pendingRoomId` and emits `join_room` automatically inside `onConnect` and reconnects.
- **Per-Room Listener Lifecycle**: `chatMessagesProvider` uses `StateNotifierProvider.autoDispose.family`, preventing stale socket callbacks from leaking when navigating between multiple chat rooms.
- **Web & Mobile Compatibility**: Outgoing messages go over REST (`POST /api/v1/chat/rooms/:roomId/messages`), append immediately into local state (deduplicated by message `id` against Socket.IO `new_message` broadcasts), and fall back to Socket.IO if needed.
- **Self-Unread Suppression & Alignment**: `updateRoomLastMessage` avoids incrementing `unreadCount` for messages sent by the current user or arriving in the active room, while `_isCurrentUser` checks both numeric `senderId` and `senderUsername` (even after silent token refresh).
- **Logout Socket Teardown**: `AuthNotifier.logout()` explicitly calls `socketService.disconnect()` so another account signing in on the same device never reuses an old authenticated socket.

### C. Responsive Layout & Overflow Prevention (`features/home/`, `features/matching/`)
- `HomeScreen` adapts between a mobile bottom `NavigationBar` and desktop/web `NavigationRail` (`width >= 840`).
- `MatchesScreen` suggestion cards use flexible bounded sizing and `SingleChildScrollView` inside tight vertical viewports to prevent bottom pixel overflow on web and small screens.

### D. Account Recovery Contract (`features/auth/screens/recovery_screen.dart`)
- Sends both `username` and 32-character hex `recoveryKey` (`xxxx-...` groups), extracts `{ error: { message } }` cleanly, and displays a copyable modal for the rotated `recoveryKey` before updating `authProvider` to navigate to `/home`.

---

## 3. Configuration & Running

1. Edit [constants.dart](file:///C:/Users/Sidharth/Desktop/swapskills/flutter-app/lib/core/constants.dart) (`apiBaseUrl`) or configure `.env` if loaded for your environment (`http://localhost:3000` for local dev).
2. Run:
   ```bash
   cd flutter-app
   flutter pub get
   flutter run -d chrome    # or flutter run for Android/iOS
   ```
