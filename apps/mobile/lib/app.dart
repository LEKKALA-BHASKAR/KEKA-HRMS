import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/widgets/widgets.dart';
import 'features/auth/lock_screen.dart';
import 'features/auth/sign_in_screen.dart';
import 'features/shell/app_shell.dart';
import 'state/providers.dart';

class BossApp extends StatelessWidget {
  const BossApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'BOSS HRMS',
      debugShowCheckedModeBanner: false,
      theme: BossTheme.dark,
      themeMode: ThemeMode.dark,
      builder: (context, child) {
        // Honour the system text size, within the range the dense telemetry
        // layouts can hold without clipping.
        final media = MediaQuery.of(context);
        return MediaQuery(
          data: media.copyWith(textScaler: media.textScaler.clamp(minScaleFactor: 0.9, maxScaleFactor: 1.2)),
          child: child!,
        );
      },
      home: const _Gate(),
    );
  }
}

/// Chooses between the splash, sign-in, the lock and the app itself.
class _Gate extends ConsumerStatefulWidget {
  const _Gate();

  @override
  ConsumerState<_Gate> createState() => _GateState();
}

class _GateState extends ConsumerState<_Gate> with WidgetsBindingObserver {
  DateTime? _backgroundedAt;

  /// Away for longer than this and the app lock asks again.
  static const _lockAfter = Duration(seconds: 60);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _backgroundedAt = DateTime.now();
    } else if (state == AppLifecycleState.resumed) {
      _onResume();
    }
  }

  Future<void> _onResume() async {
    final away = _backgroundedAt == null ? Duration.zero : DateTime.now().difference(_backgroundedAt!);
    _backgroundedAt = null;
    final session = ref.read(sessionProvider);
    if (session is! SessionActive) return;

    if (away >= _lockAfter && await ref.read(sessionStoreProvider).appLockEnabled()) {
      ref.read(sessionProvider.notifier).lock();
    }
    if (!mounted) return;
    // Back in the app: send anything recorded offline and bring the day up to date.
    final repo = ref.read(repositoryProvider);
    try {
      await repo.syncOfflinePunches();
    } catch (_) {
      // Still offline; it stays queued.
    }
    if (!mounted) return;
    ref.invalidate(pendingOfflinePunchesProvider);
    if (away > const Duration(seconds: 20)) {
      ref.invalidate(homeProvider);
      ref.invalidate(attendanceTodayProvider);
      ref.invalidate(approvalsProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final Widget child = switch (session) {
      SessionBooting() => const _Splash(key: ValueKey('splash')),
      SignedOut(:final notice) => SignInScreen(key: const ValueKey('signin'), notice: notice),
      SessionActive(:final locked) when locked => const LockScreen(key: ValueKey('lock')),
      SessionActive(:final session) => AppShell(key: ValueKey('shell-${session.demo}-${session.email}')),
    };
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 320),
      switchInCurve: Curves.easeOut,
      child: child,
    );
  }
}

class _Splash extends StatelessWidget {
  const _Splash({super.key});

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: AuroraBackground(
        child: Center(child: BrandMark(size: 112, live: false)),
      ),
    );
  }
}
