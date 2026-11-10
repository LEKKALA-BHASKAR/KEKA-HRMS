import '../../core/format.dart';
import '../hrms_repository.dart';
import '../models.dart';
import '../session_store.dart';
import 'api_client.dart';

/// The outcome of the first step of signing in.
sealed class SignInOutcome {
  const SignInOutcome();
}

class SignedIn extends SignInOutcome {
  const SignedIn(this.session, this.me);

  final Session session;
  final Me me;
}

/// The password was right; the server now wants a code.
class NeedsSecondFactor extends SignInOutcome {
  const NeedsSecondFactor({
    required this.baseUrl,
    required this.company,
    required this.email,
    required this.pendingToken,
    required this.method,
  });

  final String baseUrl;
  final String company;
  final String email;

  /// Proves the password step was passed; good for ten minutes.
  final String pendingToken;

  /// "totp" (an authenticator app) or "email" (a code that was mailed).
  final String method;
}

/// Signing in, before there is a session to build a repository on.
class AuthApi {
  const AuthApi();

  Future<SignInOutcome> signIn({
    required String baseUrl,
    required String company,
    required String email,
    required String password,
  }) async {
    final api = ApiClient(baseUrl: baseUrl);
    try {
      final j = await api.post('/auth/sign-in', body: {
        'company': company.trim().toLowerCase(),
        'email': email.trim().toLowerCase(),
        'password': password,
      });
      return _outcome(j, api.baseUri.toString(), company.trim().toLowerCase(), email.trim().toLowerCase());
    } finally {
      api.close();
    }
  }

  Future<SignInOutcome> verify({required NeedsSecondFactor pending, required String code}) async {
    final api = ApiClient(baseUrl: pending.baseUrl);
    try {
      final j = await api.post(
        '/auth/verify',
        body: {'code': code.trim()},
        extraCookies: {ApiClient.pendingCookie: pending.pendingToken},
      );
      return _outcome(j, pending.baseUrl, pending.company, pending.email);
    } finally {
      api.close();
    }
  }

  SignInOutcome _outcome(Json j, String baseUrl, String company, String email) {
    if (j['status'] == 'second_factor') {
      return NeedsSecondFactor(
        baseUrl: baseUrl,
        company: company,
        email: email,
        pendingToken: '${j['pendingToken']}',
        method: '${j['method'] ?? 'email'}',
      );
    }
    final token = j['token'];
    if (j['status'] != 'ok' || token is! String || token.isEmpty) {
      throw ApiException('${j['error'] ?? 'Sign-in did not complete. Try again.'}');
    }
    final expires = j['expiresAt'];
    return SignedIn(
      Session(
        baseUrl: baseUrl,
        company: company,
        email: email,
        token: token,
        expiresAt: expires is String ? DateTime.tryParse(expires)?.toLocal() : null,
      ),
      Me.fromJson((j['me'] as Map? ?? const {}).cast<String, dynamic>()),
    );
  }
}

/// [HrmsRepository] over the mobile API of a BOSS HRMS server.
class ApiHrmsRepository implements HrmsRepository {
  ApiHrmsRepository({required this.api, required this.store, required this.userId});

  final ApiClient api;
  final SessionStore store;

  /// Whose punches this repository may send from the offline queue.
  final String userId;

  @override
  bool get isDemo => false;

  @override
  Future<Me> me() async {
    final me = Me.fromJson(await api.get('/me'));
    await store.saveMe(me);
    return me;
  }

  @override
  Future<HomeData> home() async => HomeData.fromJson(await api.get('/home'));

  // --- Attendance ----------------------------------------------------------

  @override
  Future<AttendanceToday> attendanceToday() async =>
      AttendanceToday.fromJson(await api.get('/attendance/today'));

  @override
  Future<PunchResult> punch(PunchRequest r) async {
    final fields = <String, String>{
      'direction': r.isIn ? 'in' : 'out',
      if (r.latitude != null) 'latitude': '${r.latitude}',
      if (r.longitude != null) 'longitude': '${r.longitude}',
      if (r.accuracyM != null) 'accuracy': '${r.accuracyM}',
      if (r.mocked) 'mocked': '1',
      if (r.exception) 'exception': '1',
      if (r.comment != null && r.comment!.isNotEmpty) (r.exception ? 'exceptionReason' : 'comment'): r.comment!,
    };
    try {
      final j = await api.postForm(
        '/attendance/punch',
        fields: fields,
        fileField: r.selfiePath == null ? null : 'selfie',
        filePath: r.selfiePath,
      );
      return PunchResult.fromJson(j);
    } on ApiException catch (e) {
      // No signal: keep it on the phone. A punch that needs a selfie or is an
      // exception request cannot be deferred, so those surface the error.
      if (!e.network || r.selfiePath != null || r.exception) rethrow;
      final queue = await store.readPunchQueue();
      queue.add({...r.toQueueJson(), 'userId': userId});
      await store.writePunchQueue(queue);
      return PunchResult(
        ok: true,
        queuedOffline: true,
        message: 'No signal. Your clock-${r.isIn ? 'in' : 'out'} at ${Fmt.time(DateTime.now())} is saved on this phone and will be sent when you are back online.',
      );
    }
  }

  @override
  Future<int> pendingOfflinePunches() async =>
      (await store.readPunchQueue()).where((q) => q['userId'] == userId).length;

  @override
  Future<int> syncOfflinePunches() async {
    final queue = await store.readPunchQueue();
    if (queue.isEmpty) return 0;
    final keep = <Json>[];
    var sent = 0;
    for (var i = 0; i < queue.length; i++) {
      final q = queue[i];
      // Someone else's punch stays on the phone for them.
      if (q['userId'] != userId) {
        keep.add(q);
        continue;
      }
      try {
        final j = await api.post('/attendance/offline-punch', body: q);
        // `synced` means the server has dealt with it, accepted or not; either
        // way it must not be sent again.
        if (j['synced'] == true) {
          if (j['ok'] == true) sent++;
        } else {
          keep.add(q);
        }
      } on ApiException catch (e) {
        keep.add(q);
        if (e.network) {
          // Still offline: leave the rest queued in their order.
          keep.addAll(queue.skip(i + 1));
          break;
        }
      }
    }
    await store.writePunchQueue(keep);
    return sent;
  }

  @override
  Future<AttendanceMonth> attendanceMonth(int year, int month) async => AttendanceMonth.fromJson(
        await api.get('/attendance/month', query: {'year': '$year', 'month': '$month'}),
      );

  @override
  Future<ActionResult> raiseAttendanceRequest(AttendanceRequestDraft d) async => ActionResult.fromJson(
        await api.post('/attendance/requests', body: {
          'type': d.type.wire,
          'fromDate': Fmt.isoDate(d.from),
          'toDate': Fmt.isoDate(d.to ?? d.from),
          if (d.inTime != null) 'inTime': d.inTime,
          if (d.outTime != null) 'outTime': d.outTime,
          'reason': d.reason,
        }),
      );

  // --- Leave ---------------------------------------------------------------

  @override
  Future<LeaveOverview> leave() async => LeaveOverview.fromJson(await api.get('/leave'));

  Json _leaveBody(LeaveDraft d, String intent) => {
        'leaveTypeId': d.leaveTypeId,
        'fromDate': Fmt.isoDate(d.from),
        'toDate': Fmt.isoDate(d.to),
        'fromPortion': d.fromPortion.wire,
        'toPortion': d.toPortion.wire,
        if (d.reason != null && d.reason!.isNotEmpty) 'reason': d.reason,
        'intent': intent,
      };

  @override
  Future<ActionResult> previewLeave(LeaveDraft d) async =>
      ActionResult.fromJson(await api.post('/leave/requests', body: _leaveBody(d, 'preview')));

  @override
  Future<ActionResult> applyLeave(LeaveDraft d) async =>
      ActionResult.fromJson(await api.post('/leave/requests', body: _leaveBody(d, 'apply')));

  @override
  Future<ActionResult> cancelLeave(String requestId) async =>
      ActionResult.fromJson(await api.post('/leave/requests/$requestId/cancel'));

  // --- Approvals -----------------------------------------------------------

  @override
  Future<List<ApprovalItem>> approvals() async {
    final j = await api.get('/inbox');
    final items = j['items'];
    return items is List
        ? [for (final e in items) if (e is Map) ApprovalItem.fromJson(e.cast<String, dynamic>())]
        : const [];
  }

  @override
  Future<ActionResult> decide(List<ApprovalItem> items, {required bool approve, String? note}) async =>
      ActionResult.fromJson(await api.post('/inbox/decide', body: {
        'items': [for (final i in items) {'entity': i.entity, 'id': i.id}],
        'decision': approve ? 'APPROVE' : 'REJECT',
        if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
      }));

  // --- Ask BOSS ------------------------------------------------------------

  @override
  Future<AssistantAnswer> ask(String question) async {
    final j = await api.post('/assistant/ask', body: {'question': question});
    final error = j['error'];
    if (error is String && error.isNotEmpty) throw ApiException(error);
    return AssistantAnswer.fromJson(j);
  }

  // --- Pay -----------------------------------------------------------------

  @override
  Future<PayslipList> payslips() async => PayslipList.fromJson(await api.get('/pay/payslips'));

  @override
  Future<PayslipDetail> payslip(String id) async => PayslipDetail.fromJson(await api.get('/pay/payslips/$id'));

  // --- Company -------------------------------------------------------------

  @override
  Future<List<Holiday>> holidays(int year) async {
    final j = await api.get('/holidays', query: {'year': '$year'});
    final items = j['items'];
    return items is List
        ? [for (final e in items) if (e is Map) Holiday.fromJson(e.cast<String, dynamic>())]
        : const [];
  }

  @override
  Future<ActionResult> acknowledgeAnnouncement(String id) async =>
      ActionResult.fromJson(await api.post('/announcements/$id/acknowledge'));

  @override
  Future<NotificationList> notifications() async => NotificationList.fromJson(await api.get('/notifications'));

  @override
  Future<void> markNotificationsRead() async {
    await api.post('/notifications/read', body: {'all': true});
  }

  @override
  Future<void> signOut() async {
    try {
      await api.post('/auth/sign-out');
    } on ApiException {
      // Signing out must always work on the phone, online or not.
    }
  }
}
