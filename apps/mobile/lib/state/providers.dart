import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/widgets/chrome.dart' show SyncState;
import '../data/api/api_client.dart';
import '../data/api/api_hrms_repository.dart';
import '../data/demo/demo_hrms_repository.dart';
import '../data/hrms_repository.dart';
import '../data/models.dart';
import '../data/session_store.dart';
import '../services/device_services.dart';

// ---------------------------------------------------------------------------
//  Services
// ---------------------------------------------------------------------------

final sessionStoreProvider = Provider<SessionStore>((ref) => SessionStore());
final authApiProvider = Provider<AuthApi>((ref) => const AuthApi());
final locationServiceProvider = Provider<LocationService>((ref) => const LocationService());
final biometricServiceProvider = Provider<BiometricService>((ref) => BiometricService());
final selfieServiceProvider = Provider<SelfieService>((ref) => SelfieService());

// ---------------------------------------------------------------------------
//  Session
// ---------------------------------------------------------------------------

sealed class SessionState {
  const SessionState();
}

/// Reading what was saved; shown as the splash.
class SessionBooting extends SessionState {
  const SessionBooting();
}

class SignedOut extends SessionState {
  const SignedOut({this.notice});

  /// Why the person is back at sign-in, when it was not their choice.
  final String? notice;
}

class SessionActive extends SessionState {
  const SessionActive({required this.session, required this.me, this.locked = false});

  final Session session;
  final Me me;

  /// The app lock is on and has not been passed since the app came forward.
  final bool locked;

  SessionActive copyWith({Me? me, bool? locked}) =>
      SessionActive(session: session, me: me ?? this.me, locked: locked ?? this.locked);
}

class SessionController extends Notifier<SessionState> {
  SessionStore get _store => ref.read(sessionStoreProvider);

  @override
  SessionState build() {
    _boot();
    return const SessionBooting();
  }

  Future<void> _boot() async {
    final session = await _store.readSession();
    if (session == null) {
      // `--dart-define=BOSS_DEMO=true` opens straight into the sample data,
      // for screenshots and for trying a build without a server.
      if (const bool.fromEnvironment('BOSS_DEMO')) return enterDemo();
      state = const SignedOut();
      return;
    }
    if (session.demo) {
      state = SessionActive(session: session, me: DemoHrmsRepository.demoMe);
      return;
    }
    if (session.expired) {
      await _store.clearSession();
      state = const SignedOut(notice: 'Your session has ended. Sign in again.');
      return;
    }
    final locked = await _store.appLockEnabled();
    final cached = await _store.readMe();
    if (cached != null) {
      // Draw straight away from what was last seen; refresh behind it.
      state = SessionActive(session: session, me: cached, locked: locked);
      _refreshMe();
      return;
    }
    final api = ApiClient(baseUrl: session.baseUrl, token: session.token);
    try {
      final me = Me.fromJson(await api.get('/me'));
      await _store.saveMe(me);
      state = SessionActive(session: session, me: me, locked: locked);
    } on ApiException catch (e) {
      if (e.unauthorized) await _store.clearSession();
      state = SignedOut(notice: e.unauthorized ? 'Your session has ended. Sign in again.' : e.message);
    } finally {
      api.close();
    }
  }

  Future<void> _refreshMe() async {
    try {
      final me = await ref.read(repositoryProvider).me();
      final s = state;
      if (s is SessionActive) state = s.copyWith(me: me);
    } catch (_) {
      // Offline or expired; the first real request reports it.
    }
  }

  /// Finishes a successful sign-in.
  Future<void> activate(SignedIn outcome) async {
    await _store.saveSession(outcome.session, me: outcome.me);
    state = SessionActive(session: outcome.session, me: outcome.me);
  }

  Future<void> enterDemo() async {
    const session = Session.demo();
    await _store.saveSession(session);
    state = const SessionActive(session: session, me: DemoHrmsRepository.demoMe);
  }

  /// Signs out on the server (best effort) and on the phone (always).
  Future<void> signOut({String? notice}) async {
    final s = state;
    if (s is! SessionActive) return;
    if (notice == null) {
      // A deliberate sign-out; an expired session has nothing left to revoke.
      try {
        await ref.read(repositoryProvider).signOut();
      } catch (_) {
        // The phone signs out regardless.
      }
    }
    await _store.clearSession();
    state = SignedOut(notice: notice);
  }

  void lock() {
    final s = state;
    if (s is SessionActive && !s.session.demo && !s.locked) state = s.copyWith(locked: true);
  }

  void unlock() {
    final s = state;
    if (s is SessionActive && s.locked) state = s.copyWith(locked: false);
  }
}

final sessionProvider = NotifierProvider<SessionController, SessionState>(SessionController.new);

/// The session itself, unchanged by locking or a profile refresh, so that
/// the repository (and everything loaded through it) is rebuilt only when
/// the person actually changes.
final _activeSessionProvider = Provider<Session?>((ref) {
  return ref.watch(sessionProvider.select((s) => s is SessionActive ? s.session : null));
});

/// The signed-in person. Only read below the signed-in part of the tree.
final meProvider = Provider<Me>((ref) {
  final s = ref.watch(sessionProvider);
  if (s is SessionActive) return s.me;
  throw StateError('meProvider read while signed out');
});

final apiClientProvider = Provider<ApiClient?>((ref) {
  final session = ref.watch(_activeSessionProvider);
  if (session == null || session.demo) return null;
  final client = ApiClient(
    baseUrl: session.baseUrl,
    token: session.token,
    onUnauthorized: () {
      // Deferred: this fires in the middle of a request another provider is awaiting.
      Future.microtask(
        () => ref.read(sessionProvider.notifier).signOut(notice: 'Your session has ended. Sign in again.'),
      );
    },
  );
  ref.onDispose(client.close);
  return client;
});

final repositoryProvider = Provider<HrmsRepository>((ref) {
  final session = ref.watch(_activeSessionProvider);
  if (session == null) throw StateError('repositoryProvider read while signed out');
  if (session.demo) return DemoHrmsRepository();
  final state = ref.read(sessionProvider);
  return ApiHrmsRepository(
    api: ref.watch(apiClientProvider)!,
    store: ref.watch(sessionStoreProvider),
    userId: state is SessionActive ? state.me.userId : '',
  );
});

// ---------------------------------------------------------------------------
//  Data
// ---------------------------------------------------------------------------

final homeProvider = FutureProvider<HomeData>((ref) => ref.watch(repositoryProvider).home());

final attendanceTodayProvider =
    FutureProvider<AttendanceToday>((ref) => ref.watch(repositoryProvider).attendanceToday());

typedef YearMonth = ({int year, int month});

final attendanceMonthProvider = FutureProvider.family<AttendanceMonth, YearMonth>(
  (ref, ym) => ref.watch(repositoryProvider).attendanceMonth(ym.year, ym.month),
);

final pendingOfflinePunchesProvider =
    FutureProvider<int>((ref) => ref.watch(repositoryProvider).pendingOfflinePunches());

final leaveProvider = FutureProvider<LeaveOverview>((ref) => ref.watch(repositoryProvider).leave());

final approvalsProvider = FutureProvider<List<ApprovalItem>>((ref) => ref.watch(repositoryProvider).approvals());

final payslipsProvider = FutureProvider<PayslipList>((ref) => ref.watch(repositoryProvider).payslips());

final payslipProvider =
    FutureProvider.family<PayslipDetail, String>((ref, id) => ref.watch(repositoryProvider).payslip(id));

final holidaysProvider =
    FutureProvider.family<List<Holiday>, int>((ref, year) => ref.watch(repositoryProvider).holidays(year));

final notificationsProvider =
    FutureProvider<NotificationList>((ref) => ref.watch(repositoryProvider).notifications());

/// The tab the shell is showing: 0 Home, 1 Shift, 2 AI BOSS, 3 Inbox, 4 Portal.
final tabProvider = StateProvider<int>((ref) => const int.fromEnvironment('BOSS_TAB').clamp(0, 4));

/// What the header's status line says.
final syncStateProvider = Provider<SyncState>((ref) {
  if (ref.watch(repositoryProvider).isDemo) return SyncState.demo;
  final home = ref.watch(homeProvider);
  final error = home.error;
  if (error is ApiException && error.network) return SyncState.offline;
  if (home.isLoading) return SyncState.syncing;
  if ((ref.watch(pendingOfflinePunchesProvider).valueOrNull ?? 0) > 0) return SyncState.offline;
  return SyncState.live;
});

/// How many requests are waiting on this person, for the dock badge.
final inboxCountProvider = Provider<int>((ref) {
  final list = ref.watch(approvalsProvider).valueOrNull;
  if (list != null) return list.length;
  return ref.watch(homeProvider).valueOrNull?.queue.count ?? 0;
});

// ---------------------------------------------------------------------------
//  Settings
// ---------------------------------------------------------------------------

class AppSettings {
  const AppSettings({this.appLock = false, this.biometricConfirm = false, this.biometricsAvailable = false, this.biometricLabel = 'Biometrics'});

  /// Ask for Face ID / fingerprint whenever the app comes forward.
  final bool appLock;

  /// Ask for it before a punch or a bulk approval.
  final bool biometricConfirm;
  final bool biometricsAvailable;
  final String biometricLabel;
}

class SettingsController extends AsyncNotifier<AppSettings> {
  @override
  Future<AppSettings> build() async {
    final store = ref.read(sessionStoreProvider);
    final bio = ref.read(biometricServiceProvider);
    final available = await bio.available();
    return AppSettings(
      appLock: available && await store.appLockEnabled(),
      biometricConfirm: available && await store.biometricConfirmEnabled(),
      biometricsAvailable: available,
      biometricLabel: await bio.label(),
    );
  }

  /// Turning either switch on asks for the biometric first, so it cannot be
  /// enabled on a phone where it would then lock the person out.
  Future<bool> setAppLock(bool on) => _set(on, (store) => store.setAppLock(on), 'Confirm to turn on the app lock');

  Future<bool> setBiometricConfirm(bool on) =>
      _set(on, (store) => store.setBiometricConfirm(on), 'Confirm to require this for punches and approvals');

  Future<bool> _set(bool on, Future<void> Function(SessionStore) write, String reason) async {
    if (on && !await ref.read(biometricServiceProvider).confirm(reason)) return false;
    await write(ref.read(sessionStoreProvider));
    ref.invalidateSelf();
    await future;
    return true;
  }
}

final settingsProvider = AsyncNotifierProvider<SettingsController, AppSettings>(SettingsController.new);

/// Reload everything that a punch changes.
void refreshAttendance(WidgetRef ref) {
  ref.invalidate(homeProvider);
  ref.invalidate(attendanceTodayProvider);
  ref.invalidate(attendanceMonthProvider);
  ref.invalidate(pendingOfflinePunchesProvider);
}

/// Reload everything that deciding a request changes.
void refreshApprovals(WidgetRef ref) {
  ref.invalidate(approvalsProvider);
  ref.invalidate(homeProvider);
}

/// Reload everything that applying for or cancelling leave changes.
void refreshLeave(WidgetRef ref) {
  ref.invalidate(leaveProvider);
  ref.invalidate(homeProvider);
}
