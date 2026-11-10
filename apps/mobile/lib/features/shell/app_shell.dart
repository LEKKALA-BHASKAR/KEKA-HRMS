import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/api/api_client.dart';
import '../../state/providers.dart';
import '../assistant/assistant_screen.dart';
import '../home/home_screen.dart';
import '../inbox/inbox_screen.dart';
import '../portal/notifications_screen.dart';
import '../portal/portal_screen.dart';
import '../shift/shift_screen.dart';

/// The signed-in app: five tabs under a fixed header, with the floating dock.
class AppShell extends ConsumerStatefulWidget {
  const AppShell({super.key});

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  /// Tabs are built on first visit and then kept, so opening the app loads
  /// Home only, and switching back to a tab finds it as it was left.
  final _visited = <int>{0};

  ApiClient? _api;

  @override
  void initState() {
    super.initState();
    _api = ref.read(apiClientProvider);
    WidgetsBinding.instance.addPostFrameCallback((_) => _syncOffline());
  }

  /// Send anything that was recorded without signal last time.
  Future<void> _syncOffline() async {
    try {
      final sent = await ref.read(repositoryProvider).syncOfflinePunches();
      if (!mounted || sent == 0) return;
      refreshAttendance(ref);
      showBossToast(context, sent == 1 ? 'A punch saved offline has been sent.' : '$sent punches saved offline have been sent.', tone: ToastTone.success);
    } catch (_) {
      // Still offline; they stay queued.
    }
  }

  /// Employee photos sit behind the session, so they load with its cookie.
  ImageProvider? _resolvePhoto(String url) {
    final api = _api;
    if (api == null) return null;
    return NetworkImage(api.resolve(url).toString(), headers: api.authHeaders());
  }

  @override
  Widget build(BuildContext context) {
    final tab = ref.watch(tabProvider);
    _visited.add(tab);
    final me = ref.watch(meProvider);
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    final unread = (ref.watch(homeProvider).valueOrNull?.unreadNotifications ?? 0) > 0;

    const screens = <Widget>[HomeScreen(), ShiftScreen(), AssistantScreen(), InboxScreen(), PortalScreen()];

    return BossImageScope(
      resolve: _resolvePhoto,
      child: Scaffold(
        // The AI tab moves its own composer above the keyboard.
        resizeToAvoidBottomInset: false,
        body: AuroraBackground(
          child: Stack(
            children: [
              Positioned.fill(
                child: IndexedStack(
                  index: tab,
                  children: [
                    for (var i = 0; i < screens.length; i++)
                      _visited.contains(i) ? screens[i] : const SizedBox.shrink(),
                  ],
                ),
              ),
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: BossHeader(
                  userName: me.displayName,
                  photoUrl: me.employee?.photoUrl,
                  sync: ref.watch(syncStateProvider),
                  version: ApiClient.appVersion.substring(0, 3),
                  unread: unread,
                  onNotifications: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(builder: (_) => const NotificationsScreen()),
                  ),
                  onProfile: () => ref.read(tabProvider.notifier).state = 4,
                ),
              ),
              if (!keyboardOpen)
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: Center(
                    child: BossNavDock(
                      index: tab,
                      inboxCount: ref.watch(inboxCountProvider),
                      onSelect: (i) => ref.read(tabProvider.notifier).state = i,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
