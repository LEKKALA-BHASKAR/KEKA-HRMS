/// The app's data model, and with it the wire contract of the mobile API
/// (`/api/mobile/v1` on the BOSS HRMS server). Each `fromJson` reads exactly
/// what the matching route sends.
///
/// Conventions on the wire: instants are ISO-8601 in UTC, calendar days are
/// `yyyy-MM-dd`, times of day are minutes after midnight in the employee's
/// own time zone, money is a plain number in the company's currency.
library;

import 'package:flutter/foundation.dart';

typedef Json = Map<String, dynamic>;

// --- Lenient readers: a missing or oddly typed field never crashes a screen.

String _str(Object? v, [String fallback = '']) => v == null ? fallback : v.toString();
String? _strOrNull(Object? v) => v == null || v.toString().isEmpty ? null : v.toString();
double _num(Object? v, [double fallback = 0]) =>
    v is num ? v.toDouble() : (v is String ? double.tryParse(v) ?? fallback : fallback);
double? _numOrNull(Object? v) => v is num ? v.toDouble() : (v is String ? double.tryParse(v) : null);
int _int(Object? v, [int fallback = 0]) =>
    v is num ? v.round() : (v is String ? int.tryParse(v) ?? fallback : fallback);
int? _intOrNull(Object? v) => v is num ? v.round() : (v is String ? int.tryParse(v) : null);
bool _bool(Object? v, [bool fallback = false]) => v is bool ? v : fallback;
DateTime? _instant(Object? v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;
Json _map(Object? v) => v is Map ? v.cast<String, dynamic>() : const {};
List<T> _list<T>(Object? v, T Function(Json) parse) =>
    v is List ? [for (final e in v) if (e is Map) parse(e.cast<String, dynamic>())] : const [];
List<String> _strings(Object? v) => v is List ? [for (final e in v) e.toString()] : const [];

/// A calendar day with no time zone attached ("2026-10-24").
DateTime? _day(Object? v) {
  if (v is! String || v.length < 10) return null;
  final y = int.tryParse(v.substring(0, 4));
  final m = int.tryParse(v.substring(5, 7));
  final d = int.tryParse(v.substring(8, 10));
  return (y == null || m == null || d == null) ? null : DateTime(y, m, d);
}

// ---------------------------------------------------------------------------
//  Who is signed in
// ---------------------------------------------------------------------------

@immutable
class Me {
  const Me({
    required this.userId,
    required this.email,
    required this.mustChangePassword,
    required this.employee,
    required this.tenant,
    required this.roles,
    required this.can,
  });

  final String userId;
  final String email;
  final bool mustChangePassword;

  /// Null for a login with no employee record (a pure administrator).
  final MeEmployee? employee;
  final MeTenant tenant;
  final List<String> roles;
  final MeCan can;

  String get displayName => employee?.name ?? email;
  String get firstName => employee?.firstName ?? email.split('@').first;

  factory Me.fromJson(Json j) {
    final user = _map(j['user']);
    return Me(
      userId: _str(user['id']),
      email: _str(user['email']),
      mustChangePassword: _bool(user['mustChangePassword']),
      employee: j['employee'] is Map ? MeEmployee.fromJson(_map(j['employee'])) : null,
      tenant: MeTenant.fromJson(_map(j['tenant'])),
      roles: _strings(j['roles']),
      can: MeCan.fromJson(_map(j['can'])),
    );
  }

  Json toJson() => {
        'user': {'id': userId, 'email': email, 'mustChangePassword': mustChangePassword},
        'employee': employee?.toJson(),
        'tenant': tenant.toJson(),
        'roles': roles,
        'can': can.toJson(),
      };
}

@immutable
class MeEmployee {
  const MeEmployee({
    required this.id,
    required this.number,
    required this.name,
    required this.firstName,
    this.title,
    this.department,
    this.location,
    this.photoUrl,
  });

  final String id;
  final String number;
  final String name;
  final String firstName;
  final String? title;
  final String? department;
  final String? location;
  final String? photoUrl;

  factory MeEmployee.fromJson(Json j) => MeEmployee(
        id: _str(j['id']),
        number: _str(j['number']),
        name: _str(j['name']),
        firstName: _str(j['firstName']),
        title: _strOrNull(j['title']),
        department: _strOrNull(j['department']),
        location: _strOrNull(j['location']),
        photoUrl: _strOrNull(j['photoUrl']),
      );

  Json toJson() => {
        'id': id,
        'number': number,
        'name': name,
        'firstName': firstName,
        'title': title,
        'department': department,
        'location': location,
        'photoUrl': photoUrl,
      };
}

@immutable
class MeTenant {
  const MeTenant({required this.name, required this.subdomain, this.currency = 'INR'});

  final String name;
  final String subdomain;
  final String currency;

  factory MeTenant.fromJson(Json j) => MeTenant(
        name: _str(j['name']),
        subdomain: _str(j['subdomain']),
        currency: _str(j['currency'], 'INR'),
      );

  Json toJson() => {'name': name, 'subdomain': subdomain, 'currency': currency};
}

/// What this person may do, decided by the server from their roles. The app
/// only uses it to choose what to show; the server checks every action again.
@immutable
class MeCan {
  const MeCan({this.approveLeave = false, this.approveAttendance = false, this.viewPay = true});

  final bool approveLeave;
  final bool approveAttendance;
  final bool viewPay;

  bool get approvesAnything => approveLeave || approveAttendance;

  factory MeCan.fromJson(Json j) => MeCan(
        approveLeave: _bool(j['approveLeave']),
        approveAttendance: _bool(j['approveAttendance']),
        viewPay: _bool(j['viewPay'], true),
      );

  Json toJson() =>
      {'approveLeave': approveLeave, 'approveAttendance': approveAttendance, 'viewPay': viewPay};
}

/// A small reference to a colleague, as shown on cards and in lists.
@immutable
class PersonRef {
  const PersonRef({
    required this.id,
    required this.name,
    this.number,
    this.title,
    this.department,
    this.photoUrl,
  });

  final String id;
  final String name;
  final String? number;
  final String? title;
  final String? department;
  final String? photoUrl;

  /// "Senior UI Designer · Design", whichever parts are known.
  String get subtitle => [title, department].whereType<String>().join(' · ');

  factory PersonRef.fromJson(Json j) => PersonRef(
        id: _str(j['id']),
        name: _str(j['name']),
        number: _strOrNull(j['number']),
        title: _strOrNull(j['title']),
        department: _strOrNull(j['department']),
        photoUrl: _strOrNull(j['photoUrl']),
      );
}

// ---------------------------------------------------------------------------
//  Attendance
// ---------------------------------------------------------------------------

@immutable
class Punch {
  const Punch({required this.id, required this.at, required this.isIn, this.source = 'MOBILE', this.pending = false});

  final String id;
  final DateTime at;
  final bool isIn;

  /// WEB, MOBILE, REMOTE, BIOMETRIC...
  final String source;

  /// Recorded, but waiting for a manager (outside the fence, sent late).
  final bool pending;

  factory Punch.fromJson(Json j) => Punch(
        id: _str(j['id']),
        at: _instant(j['at']) ?? DateTime.now(),
        isIn: _str(j['direction']).toUpperCase() != 'OUT',
        source: _str(j['source'], 'MOBILE'),
        pending: _bool(j['pending']),
      );
}

@immutable
class ShiftInfo {
  const ShiftInfo({
    required this.name,
    required this.startMinute,
    required this.endMinute,
    required this.requiredMinutes,
    this.graceMinutes = 0,
  });

  final String name;

  /// Minutes after midnight.
  final int startMinute;
  final int endMinute;

  /// Working time the shift expects, net of breaks.
  final int requiredMinutes;
  final int graceMinutes;

  factory ShiftInfo.fromJson(Json j) => ShiftInfo(
        name: _str(j['name'], 'Shift'),
        startMinute: _int(j['startMinute'], 570),
        endMinute: _int(j['endMinute'], 1110),
        requiredMinutes: _int(j['requiredMinutes'], 480),
        graceMinutes: _int(j['graceMinutes']),
      );
}

@immutable
class GeoFence {
  const GeoFence({required this.name, required this.lat, required this.lng, required this.radiusM});

  final String name;
  final double lat;
  final double lng;
  final double radiusM;

  factory GeoFence.fromJson(Json j) => GeoFence(
        name: _str(j['name'], 'Workplace'),
        lat: _num(j['lat']),
        lng: _num(j['lng']),
        radiusM: _num(j['radiusM'], 100),
      );
}

/// What the attendance policy asks of a punch from this phone. The fences
/// only drive the on-screen hint; the server judges every punch itself.
@immutable
class ClockPolicy {
  const ClockPolicy({
    this.allowed = true,
    this.requireComment = false,
    this.requireLocation = false,
    this.requireSelfie = false,
    this.maxAccuracyM = 100,
    this.fences,
  });

  /// False when the policy does not permit clocking in from a phone at all.
  final bool allowed;
  final bool requireComment;
  final bool requireLocation;
  final bool requireSelfie;
  final double maxAccuracyM;

  /// Null when the policy does not check location.
  final List<GeoFence>? fences;

  factory ClockPolicy.fromJson(Json j) => ClockPolicy(
        allowed: _bool(j['allowed'], true),
        requireComment: _bool(j['requireComment']),
        requireLocation: _bool(j['requireLocation']),
        requireSelfie: _bool(j['requireSelfie']),
        maxAccuracyM: _num(j['maxAccuracyM'], 100),
        fences: j['fences'] is List ? _list(j['fences'], GeoFence.fromJson) : null,
      );
}

/// Today's attendance for the signed-in employee.
@immutable
class AttendanceToday {
  const AttendanceToday({
    required this.fetchedAt,
    required this.serverNow,
    required this.clockedInSince,
    required this.closedMinutes,
    required this.punches,
    required this.shift,
    required this.policy,
  });

  /// When this phone received the data, to keep the live clock running.
  final DateTime fetchedAt;
  final DateTime serverNow;

  /// Start of the open session; null when clocked out.
  final DateTime? clockedInSince;

  /// Minutes already worked in sessions that have closed today.
  final int closedMinutes;
  final List<Punch> punches;
  final ShiftInfo? shift;
  final ClockPolicy policy;

  bool get isClockedIn => clockedInSince != null;
  bool get hasPunchedToday => punches.isNotEmpty;

  DateTime? get firstIn {
    for (final p in punches) {
      if (p.isIn) return p.at;
    }
    return null;
  }

  DateTime? get lastOut {
    for (final p in punches.reversed) {
      if (!p.isIn) return p.at;
    }
    return null;
  }

  /// Time worked so far today, as of [now] on this phone. Uses the server's
  /// clock plus the time elapsed here, so a wrong phone clock does not skew it.
  Duration workedAt(DateTime now) {
    var total = Duration(minutes: closedMinutes);
    final since = clockedInSince;
    if (since != null) {
      final serverNowNow = serverNow.add(now.difference(fetchedAt));
      final open = serverNowNow.difference(since);
      if (!open.isNegative) total += open;
    }
    return total;
  }

  int get requiredMinutes => shift?.requiredMinutes ?? 480;

  /// 0..1 of the shift's required time worked.
  double progressAt(DateTime now) =>
      requiredMinutes <= 0 ? 0 : (workedAt(now).inSeconds / (requiredMinutes * 60)).clamp(0.0, 1.0);

  factory AttendanceToday.fromJson(Json j) => AttendanceToday(
        fetchedAt: DateTime.now(),
        serverNow: _instant(j['now']) ?? DateTime.now(),
        clockedInSince: _instant(j['clockedInSince']),
        closedMinutes: _int(j['closedMinutes']),
        punches: _list(j['punches'], Punch.fromJson),
        shift: j['shift'] is Map ? ShiftInfo.fromJson(_map(j['shift'])) : null,
        policy: ClockPolicy.fromJson(_map(j['policy'])),
      );
}

/// A punch about to be sent.
@immutable
class PunchRequest {
  const PunchRequest({
    required this.isIn,
    this.latitude,
    this.longitude,
    this.accuracyM,
    this.mocked = false,
    this.comment,
    this.exception = false,
    this.selfiePath,
    this.capturedAt,
  });

  final bool isIn;
  final double? latitude;
  final double? longitude;
  final double? accuracyM;

  /// The phone reported a simulated location.
  final bool mocked;
  final String? comment;

  /// Sent again after the geo-fence refused it, asking for approval; the
  /// [comment] then carries the reason.
  final bool exception;

  /// Local file path of the selfie, when the policy requires one.
  final String? selfiePath;

  /// Set for a punch recorded offline and sent later.
  final DateTime? capturedAt;

  PunchRequest asException(String reason) => PunchRequest(
        isIn: isIn,
        latitude: latitude,
        longitude: longitude,
        accuracyM: accuracyM,
        mocked: mocked,
        comment: reason,
        exception: true,
        selfiePath: selfiePath,
      );

  Json toQueueJson() => {
        'direction': isIn ? 'in' : 'out',
        'capturedAt': (capturedAt ?? DateTime.now()).millisecondsSinceEpoch,
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracyM,
        'comment': comment,
      };

  factory PunchRequest.fromQueueJson(Json j) => PunchRequest(
        isIn: _str(j['direction']) != 'out',
        latitude: _numOrNull(j['latitude']),
        longitude: _numOrNull(j['longitude']),
        accuracyM: _numOrNull(j['accuracy']),
        comment: _strOrNull(j['comment']),
        capturedAt: DateTime.fromMillisecondsSinceEpoch(_int(j['capturedAt'])),
      );
}

@immutable
class PunchResult {
  const PunchResult({
    required this.ok,
    required this.message,
    this.geoOutcome,
    this.exceptionAllowed = false,
    this.queuedOffline = false,
  });

  final bool ok;
  final String message;

  /// Which location check refused the punch (OUTSIDE, LOW_ACCURACY, ...).
  final String? geoOutcome;

  /// The refusal can be sent for approval with a reason.
  final bool exceptionAllowed;

  /// No signal: kept on the phone and sent when it is back.
  final bool queuedOffline;

  factory PunchResult.fromJson(Json j) {
    final data = _map(j['data']);
    return PunchResult(
      ok: _bool(j['ok']),
      message: _str(j['message'], _bool(j['ok']) ? 'Recorded.' : 'Could not record the punch.'),
      geoOutcome: _strOrNull(data['geoOutcome']),
      exceptionAllowed: _bool(data['exceptionAllowed']),
    );
  }
}

enum DayKind { working, weeklyOff, halfWeeklyOff, holiday }

/// One day in the attendance calendar.
@immutable
class AttendanceDay {
  const AttendanceDay({
    required this.date,
    required this.kind,
    this.status,
    this.holidayName,
    this.leaveName,
    this.firstInMinute,
    this.lastOutMinute,
    this.effectiveMinutes = 0,
    this.open = false,
    this.chips = const [],
    this.warn = false,
    this.message,
    this.messageTone,
    this.pending = const [],
    this.isToday = false,
    this.isFuture = false,
  });

  final DateTime date;
  final DayKind kind;

  /// PRESENT, ABSENT, HALF_DAY, ON_LEAVE, NO_ATTENDANCE... as processed.
  final String? status;
  final String? holidayName;
  final String? leaveName;
  final int? firstInMinute;
  final int? lastOutMinute;
  final int effectiveMinutes;

  /// Clocked in with no clock-out.
  final bool open;

  /// woff, hldy, leave, wfh, od.
  final List<String> chips;

  /// Something on this day needs a look (a missing punch, a short day).
  final bool warn;
  final String? message;

  /// normal, muted, danger, pending.
  final String? messageTone;

  /// Request types still waiting on this day.
  final List<String> pending;
  final bool isToday;
  final bool isFuture;

  bool get isWfh => chips.contains('wfh');
  bool get isLeave => chips.contains('leave');
  bool get isOff => kind == DayKind.weeklyOff || kind == DayKind.holiday;
  bool get worked => effectiveMinutes > 0 || firstInMinute != null;

  /// A finished day with an in-punch and no out-punch.
  bool get missingOut => !isToday && !isFuture && firstInMinute != null && lastOutMinute == null;

  factory AttendanceDay.fromJson(Json j) => AttendanceDay(
        date: _day(j['date']) ?? DateTime.now(),
        kind: switch (_str(j['kind'])) {
          'WEEKLY_OFF' => DayKind.weeklyOff,
          'HALF_WEEKLY_OFF' => DayKind.halfWeeklyOff,
          'HOLIDAY' => DayKind.holiday,
          _ => DayKind.working,
        },
        status: _strOrNull(j['status']),
        holidayName: _strOrNull(j['holidayName']),
        leaveName: _strOrNull(j['leaveName']),
        firstInMinute: _intOrNull(j['firstIn']),
        lastOutMinute: _intOrNull(j['lastOut']),
        effectiveMinutes: _int(j['effectiveMinutes']),
        open: _bool(j['open']),
        chips: _strings(j['chips']),
        warn: _str(j['flag']) == 'warn',
        message: _strOrNull(j['message']),
        messageTone: _strOrNull(j['messageTone']),
        pending: _strings(j['pending']),
        isToday: _bool(j['isToday']),
        isFuture: _bool(j['isFuture']),
      );
}

@immutable
class AttendanceMonth {
  const AttendanceMonth({
    required this.year,
    required this.month,
    required this.days,
    this.present = 0,
    this.wfh = 0,
    this.leave = 0,
    this.holidays = 0,
    this.onTimePct,
    this.avgMinutes,
  });

  final int year;

  /// 1..12
  final int month;
  final List<AttendanceDay> days;
  final int present;
  final int wfh;
  final int leave;
  final int holidays;
  final double? onTimePct;
  final int? avgMinutes;

  factory AttendanceMonth.fromJson(Json j) {
    final s = _map(j['summary']);
    final f = _map(j['figures']);
    return AttendanceMonth(
      year: _int(j['year']),
      month: _int(j['month']),
      days: _list(j['days'], AttendanceDay.fromJson),
      present: _int(s['present']),
      wfh: _int(s['wfh']),
      leave: _int(s['leave']),
      holidays: _int(s['holidays']),
      onTimePct: _numOrNull(f['onTimePct']),
      avgMinutes: _intOrNull(f['avgMinutes']),
    );
  }
}

/// A request to correct or explain attendance.
enum AttendanceRequestType {
  /// Fix the punches on a day (a missing clock-out).
  adjustment('ADJUSTMENT', 'Fix punches'),

  /// Ask for a late mark or short day to be excused.
  regularisation('REGULARISATION', 'Regularise'),
  workFromHome('WORK_FROM_HOME', 'Work from home'),
  onDuty('ON_DUTY', 'On duty');

  const AttendanceRequestType(this.wire, this.label);
  final String wire;
  final String label;
}

@immutable
class AttendanceRequestDraft {
  const AttendanceRequestDraft({
    required this.type,
    required this.from,
    this.to,
    this.inTime,
    this.outTime,
    required this.reason,
  });

  final AttendanceRequestType type;
  final DateTime from;
  final DateTime? to;

  /// "HH:mm", for an adjustment.
  final String? inTime;
  final String? outTime;
  final String reason;
}

// ---------------------------------------------------------------------------
//  Leave
// ---------------------------------------------------------------------------

@immutable
class LeaveBalance {
  const LeaveBalance({
    required this.id,
    required this.name,
    required this.code,
    required this.available,
    required this.total,
    this.colorHex,
  });

  final String id;
  final String name;
  final String code;
  final double available;
  final double total;

  /// The colour HR gave this leave type, as "#RRGGBB".
  final String? colorHex;

  double get fraction => total <= 0 ? 0 : (available / total).clamp(0.0, 1.0);

  factory LeaveBalance.fromJson(Json j) => LeaveBalance(
        id: _str(j['id']),
        name: _str(j['name']),
        code: _str(j['code']),
        available: _num(j['available']),
        total: _num(j['total']),
        colorHex: _strOrNull(j['colour']),
      );
}

@immutable
class LeaveType {
  const LeaveType({
    required this.id,
    required this.name,
    required this.code,
    this.hourly = false,
    this.allowHalfDay = true,
    this.isPaid = true,
  });

  final String id;
  final String name;
  final String code;
  final bool hourly;
  final bool allowHalfDay;
  final bool isPaid;

  factory LeaveType.fromJson(Json j) => LeaveType(
        id: _str(j['id']),
        name: _str(j['name']),
        code: _str(j['code']),
        hourly: _str(j['unit']) == 'HOURS',
        allowHalfDay: _bool(j['allowHalfDay'], true),
        isPaid: _bool(j['isPaid'], true),
      );
}

@immutable
class LeaveRequestItem {
  const LeaveRequestItem({
    required this.id,
    required this.typeName,
    required this.from,
    required this.to,
    required this.days,
    required this.status,
    this.reason,
    this.canCancel = false,
  });

  final String id;
  final String typeName;
  final DateTime from;
  final DateTime to;
  final double days;

  /// PENDING, APPROVED, REJECTED, CANCELLED, WITHDRAWN.
  final String status;
  final String? reason;
  final bool canCancel;

  factory LeaveRequestItem.fromJson(Json j) => LeaveRequestItem(
        id: _str(j['id']),
        typeName: _str(j['type']),
        from: _day(j['from']) ?? DateTime.now(),
        to: _day(j['to']) ?? DateTime.now(),
        days: _num(j['days']),
        status: _str(j['status'], 'PENDING'),
        reason: _strOrNull(j['reason']),
        canCancel: _bool(j['canCancel']),
      );
}

@immutable
class LeaveOverview {
  const LeaveOverview({required this.balances, required this.types, required this.requests});

  final List<LeaveBalance> balances;
  final List<LeaveType> types;
  final List<LeaveRequestItem> requests;

  double get totalAvailable => balances.fold(0, (sum, b) => sum + b.available);

  factory LeaveOverview.fromJson(Json j) => LeaveOverview(
        balances: _list(j['balances'], LeaveBalance.fromJson),
        types: _list(j['types'], LeaveType.fromJson),
        requests: _list(j['requests'], LeaveRequestItem.fromJson),
      );
}

enum DayPortion {
  full('FULL_DAY', 'Full day'),
  firstHalf('FIRST_HALF', 'First half'),
  secondHalf('SECOND_HALF', 'Second half');

  const DayPortion(this.wire, this.label);
  final String wire;
  final String label;
}

@immutable
class LeaveDraft {
  const LeaveDraft({
    required this.leaveTypeId,
    required this.from,
    required this.to,
    this.fromPortion = DayPortion.full,
    this.toPortion = DayPortion.full,
    this.reason,
  });

  final String leaveTypeId;
  final DateTime from;
  final DateTime to;
  final DayPortion fromPortion;
  final DayPortion toPortion;
  final String? reason;
}

/// The outcome of anything the app asks the server to do. The message is
/// written by the server and is always fit to show as-is.
@immutable
class ActionResult {
  const ActionResult({required this.ok, required this.message, this.errors = const {}});

  final bool ok;
  final String message;

  /// Problems with individual fields, keyed by field name.
  final Map<String, String> errors;

  factory ActionResult.fromJson(Json j) => ActionResult(
        ok: _bool(j['ok']),
        message: _str(j['message'] ?? j['error'], _bool(j['ok']) ? 'Done.' : 'That did not work. Try again.'),
        errors: _map(j['errors']).map((k, v) => MapEntry(k, v.toString())),
      );
}

// ---------------------------------------------------------------------------
//  Approvals
// ---------------------------------------------------------------------------

@immutable
class LabelValue {
  const LabelValue(this.label, this.value);

  final String label;
  final String value;

  factory LabelValue.fromJson(Json j) => LabelValue(_str(j['label']), _str(j['value']));
}

/// Something waiting for this person's decision.
@immutable
class ApprovalItem {
  const ApprovalItem({
    required this.id,
    required this.entity,
    required this.category,
    required this.categoryLabel,
    required this.employee,
    required this.title,
    this.dates,
    this.details = const [],
    this.note,
    this.requestedOn,
    this.canDecide = true,
    this.urgent = false,
  });

  final String id;

  /// The record kind the decide call takes: LeaveRequest, AttendanceRequest...
  final String entity;

  /// leave, compoff, encashment, wfh-od, regularization, remote, overtime, shift.
  final String category;
  final String categoryLabel;
  final PersonRef employee;

  /// "Medical Leave", "Work From Home", "Adjust logs".
  final String title;

  /// "25 – 26 Oct 2026"
  final String? dates;
  final List<LabelValue> details;

  /// What the employee wrote.
  final String? note;
  final DateTime? requestedOn;
  final bool canDecide;

  /// Starts very soon or has waited long.
  final bool urgent;

  String get key => '$entity:$id';
  bool get isLeave => category == 'leave' || category == 'compoff' || category == 'encashment';

  factory ApprovalItem.fromJson(Json j) => ApprovalItem(
        id: _str(j['id']),
        entity: _str(j['entity']),
        category: _str(j['category']),
        categoryLabel: _str(j['categoryLabel']),
        employee: PersonRef.fromJson(_map(j['employee'])),
        title: _str(j['title']),
        dates: _strOrNull(j['dates']),
        details: _list(j['details'], LabelValue.fromJson),
        note: _strOrNull(j['note']),
        requestedOn: _instant(j['requestedOn']),
        canDecide: _bool(j['canDecide'], true),
        urgent: _bool(j['urgent']),
      );
}

// ---------------------------------------------------------------------------
//  Home
// ---------------------------------------------------------------------------

@immutable
class Punctuality {
  const Punctuality({this.onTimePct, this.present = 0, this.late = 0, this.avgMinutes, this.monthLabel = ''});

  /// Share of arrivals not flagged late; null before any arrival this month.
  final double? onTimePct;
  final int present;
  final int late;
  final int? avgMinutes;
  final String monthLabel;

  factory Punctuality.fromJson(Json j) => Punctuality(
        onTimePct: _numOrNull(j['onTimePct']),
        present: _int(j['present']),
        late: _int(j['late']),
        avgMinutes: _intOrNull(j['avgMinutes']),
        monthLabel: _str(j['monthLabel']),
      );
}

/// What is waiting on this person, in total and by kind.
@immutable
class ActionQueue {
  const ActionQueue({this.count = 0, this.lines = const [], this.people = const []});

  final int count;
  final List<QueueLine> lines;

  /// The first few people whose requests are waiting.
  final List<PersonRef> people;

  factory ActionQueue.fromJson(Json j) => ActionQueue(
        count: _int(j['count']),
        lines: _list(j['lines'], QueueLine.fromJson),
        people: _list(j['people'], PersonRef.fromJson),
      );
}

@immutable
class QueueLine {
  const QueueLine({required this.key, required this.label, required this.count});

  final String key;
  final String label;
  final int count;

  factory QueueLine.fromJson(Json j) =>
      QueueLine(key: _str(j['key']), label: _str(j['label']), count: _int(j['count']));
}

@immutable
class Payout {
  const Payout({required this.id, required this.label, required this.netPay, this.paidOn});

  final String id;

  /// "October 2026"
  final String label;
  final double netPay;
  final DateTime? paidOn;

  factory Payout.fromJson(Json j) => Payout(
        id: _str(j['id']),
        label: _str(j['label']),
        netPay: _num(j['netPay']),
        paidOn: _instant(j['paidOn']),
      );
}

@immutable
class Announcement {
  const Announcement({
    required this.id,
    required this.title,
    required this.excerpt,
    required this.dateLabel,
    this.pinned = false,
    this.needsAck = false,
  });

  final String id;
  final String title;
  final String excerpt;
  final String dateLabel;
  final bool pinned;

  /// The company asked everyone to acknowledge this one.
  final bool needsAck;

  factory Announcement.fromJson(Json j) => Announcement(
        id: _str(j['id']),
        title: _str(j['title']),
        excerpt: _str(j['excerpt']),
        dateLabel: _str(j['date']),
        pinned: _bool(j['pinned']),
        needsAck: _bool(j['needsAck']),
      );
}

@immutable
class Holiday {
  const Holiday({required this.id, required this.name, required this.date, this.optional = false, this.inDays});

  final String id;
  final String name;
  final DateTime date;
  final bool optional;

  /// Days from today; null in a full-year list.
  final int? inDays;

  bool get isPast => inDays != null ? inDays! < 0 : date.isBefore(DateTime.now().subtract(const Duration(days: 1)));

  factory Holiday.fromJson(Json j) => Holiday(
        id: _str(j['id']),
        name: _str(j['name']),
        date: _day(j['date']) ?? DateTime.now(),
        optional: _bool(j['optional']),
        inDays: _intOrNull(j['inDays']),
      );
}

/// One of the person's own requests that is still open.
@immutable
class MyRequest {
  const MyRequest({required this.key, required this.kind, required this.kindLabel, required this.title, required this.meta, required this.status});

  final String key;

  /// leave, attendance, expense, ticket.
  final String kind;
  final String kindLabel;
  final String title;
  final String meta;
  final String status;

  factory MyRequest.fromJson(Json j) => MyRequest(
        key: _str(j['key']),
        kind: _str(j['kind']),
        kindLabel: _str(j['kindLabel']),
        title: _str(j['title']),
        meta: _str(j['meta']),
        status: _str(j['status']),
      );
}

/// Everything the Home tab shows, fetched in one call.
@immutable
class HomeData {
  const HomeData({
    required this.attendance,
    this.location,
    this.balances = const [],
    this.punctuality = const Punctuality(),
    this.queue = const ActionQueue(),
    this.approvals = const [],
    this.lastPayout,
    this.payHidden = false,
    this.announcements = const [],
    this.holidays = const [],
    this.myRequests = const [],
    this.unreadNotifications = 0,
  });

  final AttendanceToday attendance;

  /// The employee's work location ("Bengaluru HQ").
  final String? location;
  final List<LeaveBalance> balances;
  final Punctuality punctuality;
  final ActionQueue queue;

  /// The first few requests this person can decide right now.
  final List<ApprovalItem> approvals;
  final Payout? lastPayout;

  /// The company has switched off pay details in self-service.
  final bool payHidden;
  final List<Announcement> announcements;
  final List<Holiday> holidays;
  final List<MyRequest> myRequests;
  final int unreadNotifications;

  double get totalLeave => balances.fold(0, (sum, b) => sum + b.available);

  factory HomeData.fromJson(Json j) => HomeData(
        attendance: AttendanceToday.fromJson(_map(j['attendance'])),
        location: _strOrNull(j['location']),
        balances: _list(j['balances'], LeaveBalance.fromJson),
        punctuality: Punctuality.fromJson(_map(j['punctuality'])),
        queue: ActionQueue.fromJson(_map(j['queue'])),
        approvals: _list(j['approvals'], ApprovalItem.fromJson),
        lastPayout: j['lastPayout'] is Map ? Payout.fromJson(_map(j['lastPayout'])) : null,
        payHidden: _bool(j['payHidden']),
        announcements: _list(j['announcements'], Announcement.fromJson),
        holidays: _list(j['holidays'], Holiday.fromJson),
        myRequests: _list(j['myRequests'], MyRequest.fromJson),
        unreadNotifications: _int(j['unreadNotifications']),
      );
}

// ---------------------------------------------------------------------------
//  Ask BOSS
// ---------------------------------------------------------------------------

@immutable
class AssistantLink {
  const AssistantLink({required this.label, required this.href});

  final String label;

  /// A path in the web app ("/me/leave?apply=1"); the app maps the ones it
  /// has a screen for.
  final String href;

  factory AssistantLink.fromJson(Json j) => AssistantLink(label: _str(j['label']), href: _str(j['href']));
}

@immutable
class AssistantAnswer {
  const AssistantAnswer({
    required this.text,
    this.facts = const [],
    this.links = const [],
    this.mode = 'data',
    this.intent = '',
  });

  final String text;
  final List<LabelValue> facts;
  final List<AssistantLink> links;

  /// "data": read from the asker's records. "guide": where to go.
  /// "ai": the same facts, phrased by a language model the company enabled.
  final String mode;
  final String intent;

  factory AssistantAnswer.fromJson(Json j) => AssistantAnswer(
        text: _str(j['text']),
        facts: _list(j['facts'], LabelValue.fromJson),
        links: _list(j['links'], AssistantLink.fromJson),
        mode: _str(j['mode'], 'data'),
        intent: _str(j['intent']),
      );
}

// ---------------------------------------------------------------------------
//  Pay
// ---------------------------------------------------------------------------

@immutable
class PayslipSummary {
  const PayslipSummary({
    required this.id,
    required this.year,
    required this.month,
    required this.label,
    required this.netPay,
    this.gross,
    this.deductions,
    this.releasedAt,
  });

  final String id;
  final int year;

  /// 1..12
  final int month;
  final String label;
  final double netPay;
  final double? gross;
  final double? deductions;
  final DateTime? releasedAt;

  factory PayslipSummary.fromJson(Json j) => PayslipSummary(
        id: _str(j['id']),
        year: _int(j['year']),
        month: _int(j['month']),
        label: _str(j['label']),
        netPay: _num(j['netPay']),
        gross: _numOrNull(j['gross']),
        deductions: _numOrNull(j['deductions']),
        releasedAt: _instant(j['releasedAt']),
      );
}

@immutable
class PayLine {
  const PayLine(this.name, this.amount);

  final String name;
  final double amount;

  factory PayLine.fromJson(Json j) => PayLine(_str(j['name']), _num(j['amount']));
}

@immutable
class PayslipDetail {
  const PayslipDetail({
    required this.summary,
    this.earnings = const [],
    this.deductions = const [],
    this.paidDays,
    this.lopDays,
  });

  final PayslipSummary summary;
  final List<PayLine> earnings;
  final List<PayLine> deductions;
  final double? paidDays;
  final double? lopDays;

  factory PayslipDetail.fromJson(Json j) => PayslipDetail(
        summary: PayslipSummary.fromJson(j),
        earnings: _list(j['earnings'], PayLine.fromJson),
        deductions: _list(j['deductionLines'], PayLine.fromJson),
        paidDays: _numOrNull(j['paidDays']),
        lopDays: _numOrNull(j['lopDays']),
      );
}

@immutable
class PayslipList {
  const PayslipList({required this.items, this.hidden = false});

  final List<PayslipSummary> items;

  /// The company has switched off pay details in self-service.
  final bool hidden;

  factory PayslipList.fromJson(Json j) =>
      PayslipList(items: _list(j['items'], PayslipSummary.fromJson), hidden: _bool(j['hidden']));
}

// ---------------------------------------------------------------------------
//  Notifications
// ---------------------------------------------------------------------------

@immutable
class NotificationItem {
  const NotificationItem({
    required this.id,
    required this.title,
    this.body,
    required this.kind,
    required this.at,
    this.read = false,
  });

  final String id;
  final String title;
  final String? body;

  /// LEAVE, ATTENDANCE, PAYROLL, HELPDESK, JOURNEY...
  final String kind;
  final DateTime at;
  final bool read;

  factory NotificationItem.fromJson(Json j) => NotificationItem(
        id: _str(j['id']),
        title: _str(j['title']),
        body: _strOrNull(j['body']),
        kind: _str(j['kind']),
        at: _instant(j['at']) ?? DateTime.now(),
        read: _bool(j['read']),
      );
}

@immutable
class NotificationList {
  const NotificationList({required this.items, this.unread = 0});

  final List<NotificationItem> items;
  final int unread;

  factory NotificationList.fromJson(Json j) =>
      NotificationList(items: _list(j['items'], NotificationItem.fromJson), unread: _int(j['unread']));
}
