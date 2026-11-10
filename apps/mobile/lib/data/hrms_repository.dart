import 'models.dart';

/// Everything the screens need from BOSS HRMS, and nothing about how it is
/// fetched. Two implementations sit behind it:
///
/// * `ApiHrmsRepository` talks to a real server,
/// * `DemoHrmsRepository` serves sample data so the app can be explored
///   without one.
///
/// Reads throw an [ApiException] when they fail. Writes return an
/// [ActionResult] (or [PunchResult]) whose message comes from the server's
/// own rules and is fit to show as-is; they throw only when the server could
/// not be reached at all.
abstract interface class HrmsRepository {
  /// True for sample data; the UI labels itself accordingly.
  bool get isDemo;

  Future<Me> me();

  Future<HomeData> home();

  // --- Attendance ----------------------------------------------------------
  Future<AttendanceToday> attendanceToday();

  /// Clock in or out. With no signal the punch is kept on the phone and the
  /// result says so ([PunchResult.queuedOffline]).
  Future<PunchResult> punch(PunchRequest request);

  /// Sends punches that were recorded offline. Returns how many went through.
  Future<int> syncOfflinePunches();

  /// How many punches are still waiting on this phone.
  Future<int> pendingOfflinePunches();

  /// [month] is 1..12.
  Future<AttendanceMonth> attendanceMonth(int year, int month);

  Future<ActionResult> raiseAttendanceRequest(AttendanceRequestDraft draft);

  // --- Leave ---------------------------------------------------------------
  Future<LeaveOverview> leave();

  /// Checks a leave request against the rules without submitting it; the
  /// message says how many days it counts and what balance it leaves.
  Future<ActionResult> previewLeave(LeaveDraft draft);

  Future<ActionResult> applyLeave(LeaveDraft draft);

  Future<ActionResult> cancelLeave(String requestId);

  // --- Approvals -----------------------------------------------------------
  Future<List<ApprovalItem>> approvals();

  /// Approve or reject one or more requests. A rejection needs a [note].
  Future<ActionResult> decide(List<ApprovalItem> items, {required bool approve, String? note});

  // --- Ask BOSS ------------------------------------------------------------
  Future<AssistantAnswer> ask(String question);

  // --- Pay -----------------------------------------------------------------
  Future<PayslipList> payslips();

  Future<PayslipDetail> payslip(String id);

  // --- Company -------------------------------------------------------------
  Future<List<Holiday>> holidays(int year);

  /// Records that the person has read an announcement the company asked
  /// everyone to acknowledge.
  Future<ActionResult> acknowledgeAnnouncement(String id);

  Future<NotificationList> notifications();

  Future<void> markNotificationsRead();

  Future<void> signOut();
}

/// A failed call to the server.
class ApiException implements Exception {
  const ApiException(this.message, {this.status, this.network = false});

  /// Safe to show to the person using the app.
  final String message;
  final int? status;

  /// The server could not be reached (no signal, timeout, wrong address).
  final bool network;

  /// The session is missing, expired or was revoked.
  bool get unauthorized => status == 401;

  @override
  String toString() => message;
}
