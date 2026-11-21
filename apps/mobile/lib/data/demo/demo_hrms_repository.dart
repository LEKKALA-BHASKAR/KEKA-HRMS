import '../../core/format.dart';
import '../hrms_repository.dart';
import '../models.dart';

/// Sample data for exploring the app without a server.
///
/// It behaves like the real thing within one run: clocking in starts the
/// timer, approving a request removes it, applying for leave adds a pending
/// request and lowers nothing until "approved". Nothing is saved, and every
/// date is worked out from today so the data never looks stale.
class DemoHrmsRepository implements HrmsRepository {
  DemoHrmsRepository() {
    final now = DateTime.now();
    final nineTwentyEight = DateTime(now.year, now.month, now.day, 9, 28);
    // During the working day the demo opens already clocked in.
    if (_isWorkday(now) && now.isAfter(nineTwentyEight) && now.hour < 22) {
      _punches.add(Punch(id: 'p1', at: nineTwentyEight, isIn: true, source: 'MOBILE'));
    }
    _approvals.addAll(_seedApprovals(now));
  }

  static const _latency = Duration(milliseconds: 380);

  final List<Punch> _punches = [];
  final List<ApprovalItem> _approvals = [];
  final List<LeaveRequestItem> _myLeave = [];
  final Set<String> _acknowledged = {};
  bool _notificationsRead = false;
  int _seq = 100;

  static const fence = GeoFence(name: 'Bengaluru HQ', lat: 12.9716, lng: 77.5946, radiusM: 250);

  /// The person the demo signs in as.
  static const demoMe = Me(
    userId: 'demo-user',
    email: 'rahul@demo.boss',
    mustChangePassword: false,
    employee: MeEmployee(
      id: 'demo-emp',
      number: 'BOS0042',
      name: 'Rahul Verma',
      firstName: 'Rahul',
      title: 'Lead Product Architect',
      department: 'Product',
      location: 'Bengaluru HQ',
    ),
    tenant: MeTenant(name: 'Demo Company', subdomain: 'demo'),
    roles: ['Reporting Manager'],
    can: MeCan(approveLeave: true, approveAttendance: true),
  );

  static const _balances = [
    LeaveBalance(id: 'b-pl', name: 'Privilege Leave', code: 'PL', available: 12, total: 18, colorHex: '#8B5CF6'),
    LeaveBalance(id: 'b-cl', name: 'Casual Leave', code: 'CL', available: 6.5, total: 10, colorHex: '#22D3EE'),
  ];

  static const _types = [
    LeaveType(id: 't-pl', name: 'Privilege Leave', code: 'PL'),
    LeaveType(id: 't-cl', name: 'Casual Leave', code: 'CL'),
    LeaveType(id: 't-lop', name: 'Unpaid Leave', code: 'LOP', isPaid: false),
  ];

  static const _gross = 250000.0;
  static const _deductions = 31600.0;
  static const _net = _gross - _deductions;

  Future<T> _after<T>(T Function() f) => Future<T>.delayed(_latency, f);

  static bool _isWorkday(DateTime d) => d.weekday != DateTime.saturday && d.weekday != DateTime.sunday;

  static DateTime _day(DateTime d) => DateTime(d.year, d.month, d.day);

  /// The next date on or after [from] that falls on [weekday].
  static DateTime _next(DateTime from, int weekday) {
    var d = _day(from).add(const Duration(days: 1));
    while (d.weekday != weekday) {
      d = d.add(const Duration(days: 1));
    }
    return d;
  }

  /// The most recent date strictly before [from] that falls on [weekday].
  static DateTime _last(DateTime from, int weekday) {
    var d = _day(from).subtract(const Duration(days: 1));
    while (d.weekday != weekday) {
      d = d.subtract(const Duration(days: 1));
    }
    return d;
  }

  static DateTime _nextWorkday(DateTime from) {
    var d = _day(from).add(const Duration(days: 1));
    while (!_isWorkday(d)) {
      d = d.add(const Duration(days: 1));
    }
    return d;
  }

  static List<ApprovalItem> _seedApprovals(DateTime now) {
    final leaveFrom = _nextWorkday(now);
    final leaveTo = _nextWorkday(leaveFrom);
    final monday = _next(now, DateTime.monday);
    final friday = _last(now, DateTime.friday);
    final saturday = _last(now, DateTime.saturday);
    return [
      ApprovalItem(
        id: 'a1',
        entity: 'LeaveRequest',
        category: 'leave',
        categoryLabel: 'Leave',
        employee: const PersonRef(id: 'e1', name: 'Priya Nair', number: 'BOS0117', title: 'Senior UI Designer', department: 'Design'),
        title: 'Medical Leave',
        dates: Fmt.dateRange(leaveFrom, leaveTo),
        details: const [
          LabelValue('Days', '2 days'),
          LabelValue('Balance after', '8 days left'),
          LabelValue('Team overlap', 'None'),
        ],
        note: 'Doctor advised bed rest after a minor outpatient procedure. Handover is with Rohan Mehta.',
        requestedOn: now.subtract(const Duration(hours: 3)),
        urgent: true,
      ),
      ApprovalItem(
        id: 'a2',
        entity: 'AttendanceRequest',
        category: 'wfh-od',
        categoryLabel: 'WFH / On duty',
        employee: const PersonRef(id: 'e2', name: 'Vikram Sen', number: 'BOS0063', title: 'Lead Cloud Architect', department: 'Platform'),
        title: 'Work From Home',
        dates: Fmt.dayShort(monday),
        details: const [LabelValue('Duration', 'Full day'), LabelValue('This month', '3 of 4 used')],
        note: 'Overnight standby for the data-centre fibre migration window.',
        requestedOn: now.subtract(const Duration(hours: 9)),
      ),
      ApprovalItem(
        id: 'a3',
        entity: 'AttendanceRequest',
        category: 'regularization',
        categoryLabel: 'Regularization',
        employee: const PersonRef(id: 'e3', name: 'Devansh Rao', number: 'BOS0151', title: 'DevOps Specialist', department: 'Platform'),
        title: 'Adjust logs',
        dates: Fmt.dayShort(friday),
        details: const [LabelValue('In', '09:40 AM'), LabelValue('Proposed out', '07:15 PM')],
        note: 'Missed the clock-out. I was on the deployment call until 7:15 PM.',
        requestedOn: now.subtract(const Duration(days: 1, hours: 2)),
      ),
      ApprovalItem(
        id: 'a4',
        entity: 'CompOffRequest',
        category: 'compoff',
        categoryLabel: 'Comp off',
        employee: const PersonRef(id: 'e4', name: 'Aisha Patel', number: 'BOS0098', title: 'Staff Mobile Engineer', department: 'Engineering'),
        title: 'Comp Off',
        dates: Fmt.dayShort(saturday),
        details: const [LabelValue('Credit', '1 day')],
        note: 'Release support on Saturday for the 4.2 rollout.',
        requestedOn: now.subtract(const Duration(days: 2)),
      ),
    ];
  }

  AttendanceToday _today() {
    DateTime? openSince;
    var closed = 0;
    for (final p in _punches) {
      if (p.isIn) {
        openSince ??= p.at;
      } else if (openSince != null) {
        closed += p.at.difference(openSince).inMinutes;
        openSince = null;
      }
    }
    final now = DateTime.now();
    return AttendanceToday(
      fetchedAt: now,
      serverNow: now,
      clockedInSince: openSince,
      closedMinutes: closed,
      punches: List.unmodifiable(_punches),
      shift: const ShiftInfo(name: 'General Shift', startMinute: 570, endMinute: 1110, requiredMinutes: 480, graceMinutes: 15),
      policy: const ClockPolicy(requireLocation: true, maxAccuracyM: 100, fences: [fence]),
    );
  }

  static List<Holiday> _holidaysFor(int year) {
    final today = _day(DateTime.now());
    final raw = <(String, int, int, bool)>[
      ("New Year's Day", 1, 1, false),
      ('Republic Day', 1, 26, false),
      ('Labour Day', 5, 1, false),
      ('Independence Day', 8, 15, false),
      ('Gandhi Jayanti', 10, 2, false),
      ('Kannada Rajyotsava', 11, 1, false),
      ('Founders Day', 11, 20, true),
      ('Christmas', 12, 25, false),
    ];
    return [
      for (final (name, m, d, optional) in raw)
        Holiday(
          id: 'h-$year-$m-$d',
          name: name,
          date: DateTime(year, m, d),
          optional: optional,
          inDays: DateTime(year, m, d).difference(today).inDays,
        ),
    ];
  }

  // -------------------------------------------------------------------------

  @override
  bool get isDemo => true;

  @override
  Future<Me> me() => _after(() => demoMe);

  @override
  Future<HomeData> home() => _after(() {
        final now = DateTime.now();
        // Working days so far this month, for a believable punctuality tile.
        var present = 0;
        for (var d = DateTime(now.year, now.month, 1); d.isBefore(_day(now)); d = d.add(const Duration(days: 1))) {
          if (_isWorkday(d)) present++;
        }
        final late = present > 8 ? 1 : 0;
        final upcoming = [..._holidaysFor(now.year), ..._holidaysFor(now.year + 1)]
            .where((h) => (h.inDays ?? 0) >= 0)
            .take(3)
            .toList();
        final friday = _next(now.subtract(const Duration(days: 1)), DateTime.friday);
        return HomeData(
          attendance: _today(),
          location: 'Bengaluru HQ',
          balances: _balances,
          punctuality: Punctuality(
            onTimePct: present == 0 ? null : (present - late) / present * 100,
            present: present,
            late: late,
            avgMinutes: present == 0 ? null : 512,
            monthLabel: Fmt.monthShortYear(now),
          ),
          queue: ActionQueue(
            count: _approvals.length,
            lines: [
              if (_approvals.any((a) => a.isLeave))
                QueueLine(key: 'leave', label: 'Leave requests', count: _approvals.where((a) => a.isLeave).length),
              if (_approvals.any((a) => !a.isLeave))
                QueueLine(key: 'attendance', label: 'Attendance requests', count: _approvals.where((a) => !a.isLeave).length),
            ],
            people: [for (final a in _approvals.take(3)) a.employee],
          ),
          approvals: _approvals.take(2).toList(),
          lastPayout: Payout(
            id: 'ps-0',
            label: Fmt.monthYear(DateTime(now.year, now.month - 1)),
            netPay: _net,
            paidOn: DateTime(now.year, now.month, 0),
          ),
          announcements: [
            Announcement(
              id: 'n1',
              title: 'Quarterly Townhall & Innovation Awards',
              excerpt: 'CEO keynote, product launches and peer recognition across every hub. ${Fmt.dayShort(friday)}, 4:00 PM in the atrium and on the stream.',
              dateLabel: Fmt.dayShort(now.subtract(const Duration(days: 1))),
              pinned: true,
              needsAck: !_acknowledged.contains('n1'),
            ),
            Announcement(
              id: 'n2',
              title: 'Open enrolment for health cover closes soon',
              excerpt: 'Add or change dependants on your group health policy before the end of the month.',
              dateLabel: Fmt.dayShort(now.subtract(const Duration(days: 3))),
            ),
          ],
          holidays: upcoming,
          myRequests: [
            for (final r in _myLeave.where((r) => r.status == 'PENDING'))
              MyRequest(
                key: 'l:${r.id}',
                kind: 'leave',
                kindLabel: 'Leave',
                title: '${r.typeName}, ${Fmt.dateRange(r.from, r.to)}',
                meta: Fmt.dayCount(r.days),
                status: 'Waiting for approval',
              ),
          ],
          unreadNotifications: _notificationsRead ? 0 : 2,
        );
      });

  @override
  Future<AttendanceToday> attendanceToday() => _after(_today);

  @override
  Future<PunchResult> punch(PunchRequest request) => _after(() {
        final now = DateTime.now();
        final clockedIn = _today().isClockedIn;
        if (request.isIn == clockedIn) {
          return PunchResult(
            ok: false,
            message: clockedIn ? 'You are already clocked in.' : 'You are not clocked in.',
          );
        }
        _punches.add(Punch(id: 'p${_seq++}', at: now, isIn: request.isIn, source: 'MOBILE'));
        return PunchResult(
          ok: true,
          message: 'Clocked ${request.isIn ? 'in' : 'out'} at ${Fmt.time(now)}.',
        );
      });

  @override
  Future<int> syncOfflinePunches() async => 0;

  @override
  Future<int> pendingOfflinePunches() async => 0;

  @override
  Future<AttendanceMonth> attendanceMonth(int year, int month) => _after(() {
        final today = _day(DateTime.now());
        final holidays = {for (final h in _holidaysFor(year)) _day(h.date): h.name};
        final missingOut = _last(today, DateTime.friday);
        final wfhDay = _last(today, DateTime.wednesday);
        final leaveDay = _last(today.subtract(const Duration(days: 7)), DateTime.monday);
        final days = <AttendanceDay>[];
        var present = 0, wfh = 0, leave = 0, holidayCount = 0;
        final last = DateTime(year, month + 1, 0).day;
        for (var i = 1; i <= last; i++) {
          final d = DateTime(year, month, i);
          final isToday = d == today;
          final isFuture = d.isAfter(today);
          final holiday = holidays[d];
          if (holiday != null) {
            holidayCount++;
            days.add(AttendanceDay(date: d, kind: DayKind.holiday, holidayName: holiday, chips: const ['hldy'], isFuture: isFuture, isToday: isToday));
          } else if (!_isWorkday(d)) {
            days.add(AttendanceDay(date: d, kind: DayKind.weeklyOff, chips: const ['woff'], isFuture: isFuture, isToday: isToday));
          } else if (isFuture) {
            days.add(AttendanceDay(date: d, kind: DayKind.working, isFuture: true));
          } else if (isToday) {
            final t = _today();
            final first = t.firstIn;
            final out = t.isClockedIn ? null : t.lastOut;
            days.add(AttendanceDay(
              date: d,
              kind: DayKind.working,
              status: first == null ? null : 'PRESENT',
              firstInMinute: first == null ? null : first.hour * 60 + first.minute,
              lastOutMinute: out == null ? null : out.hour * 60 + out.minute,
              effectiveMinutes: t.workedAt(DateTime.now()).inMinutes,
              open: t.isClockedIn,
              isToday: true,
            ));
            if (first != null) present++;
          } else if (d == leaveDay) {
            leave++;
            days.add(AttendanceDay(date: d, kind: DayKind.working, status: 'ON_LEAVE', leaveName: 'Casual Leave', chips: const ['leave']));
          } else if (d == missingOut) {
            present++;
            days.add(AttendanceDay(
              date: d,
              kind: DayKind.working,
              status: 'PRESENT',
              firstInMinute: 9 * 60 + 40,
              warn: true,
              message: 'No clock-out was recorded for this day.',
              messageTone: 'danger',
            ));
          } else {
            // A steady pattern with a little variation by date.
            final inAt = 9 * 60 + 24 + (i * 7) % 9;
            final outAt = 18 * 60 + 28 + (i * 5) % 14;
            final isWfh = d == wfhDay;
            if (isWfh) wfh++;
            present++;
            days.add(AttendanceDay(
              date: d,
              kind: DayKind.working,
              status: 'PRESENT',
              firstInMinute: inAt,
              lastOutMinute: outAt,
              effectiveMinutes: outAt - inAt - 30,
              chips: isWfh ? const ['wfh'] : const [],
            ));
          }
        }
        return AttendanceMonth(
          year: year,
          month: month,
          days: days,
          present: present,
          wfh: wfh,
          leave: leave,
          holidays: holidayCount,
          onTimePct: present == 0 ? null : 96.8,
          avgMinutes: present == 0 ? null : 512,
        );
      });

  @override
  Future<ActionResult> raiseAttendanceRequest(AttendanceRequestDraft draft) => _after(() {
        if (draft.reason.trim().isEmpty) {
          return const ActionResult(ok: false, message: 'Say why you are asking.', errors: {'reason': 'Required'});
        }
        return ActionResult(
          ok: true,
          message: '${draft.type.label} for ${Fmt.dayShort(draft.from)} is with your manager for approval.',
        );
      });

  @override
  Future<LeaveOverview> leave() => _after(() {
        final now = DateTime.now();
        final past = _last(now.subtract(const Duration(days: 7)), DateTime.monday);
        return LeaveOverview(
          balances: _balances,
          types: _types,
          requests: [
            ..._myLeave.reversed,
            LeaveRequestItem(id: 'lr-0', typeName: 'Casual Leave', from: past, to: past, days: 1, status: 'APPROVED', reason: 'Personal errand'),
          ],
        );
      });

  double _countDays(LeaveDraft d) {
    var n = 0.0;
    for (var day = _day(d.from); !day.isAfter(_day(d.to)); day = day.add(const Duration(days: 1))) {
      if (_isWorkday(day)) n += 1;
    }
    if (d.fromPortion != DayPortion.full) n -= 0.5;
    if (d.to != d.from && d.toPortion != DayPortion.full) n -= 0.5;
    return n < 0 ? 0 : n;
  }

  ActionResult _checkLeave(LeaveDraft d, {required bool apply}) {
    if (d.to.isBefore(d.from)) {
      return const ActionResult(ok: false, message: 'The last day cannot be before the first.', errors: {'toDate': 'Before the first day'});
    }
    final type = _types.firstWhere((t) => t.id == d.leaveTypeId, orElse: () => _types.first);
    final days = _countDays(d);
    if (days <= 0) {
      return const ActionResult(ok: false, message: 'Those dates are all weekly offs. Pick a working day.', errors: {'fromDate': 'No working days'});
    }
    final matches = _balances.where((b) => b.code == type.code);
    final balance = matches.isEmpty ? null : matches.first;
    if (balance != null && days > balance.available) {
      return ActionResult(
        ok: false,
        message: '${Fmt.dayCount(days)} asked, but only ${Fmt.days(balance.available)} of ${type.name} available.',
        errors: const {'toDate': 'More than your balance'},
      );
    }
    if (!apply) {
      return ActionResult(
        ok: true,
        message: balance == null
            ? '${Fmt.dayCount(days)}. Unpaid: these days will be loss of pay. Ready to submit.'
            : '${Fmt.dayCount(days)}. Available ${Fmt.days(balance.available)}, leaving ${Fmt.days(balance.available - days)}. Ready to submit.',
      );
    }
    _myLeave.add(LeaveRequestItem(
      id: 'lr-${_seq++}',
      typeName: type.name,
      from: d.from,
      to: d.to,
      days: days,
      status: 'PENDING',
      reason: d.reason,
      canCancel: true,
    ));
    return ActionResult(ok: true, message: 'Submitted ${Fmt.dayCount(days)} of ${type.name}. It is now awaiting approval.');
  }

  @override
  Future<ActionResult> previewLeave(LeaveDraft draft) => _after(() => _checkLeave(draft, apply: false));

  @override
  Future<ActionResult> applyLeave(LeaveDraft draft) => _after(() => _checkLeave(draft, apply: true));

  @override
  Future<ActionResult> cancelLeave(String requestId) => _after(() {
        final i = _myLeave.indexWhere((r) => r.id == requestId);
        if (i < 0) return const ActionResult(ok: false, message: 'Request not found.');
        final r = _myLeave[i];
        _myLeave[i] = LeaveRequestItem(id: r.id, typeName: r.typeName, from: r.from, to: r.to, days: r.days, status: 'WITHDRAWN', reason: r.reason);
        return const ActionResult(ok: true, message: 'Leave request withdrawn.');
      });

  @override
  Future<List<ApprovalItem>> approvals() => _after(() => List.unmodifiable(_approvals));

  @override
  Future<ActionResult> decide(List<ApprovalItem> items, {required bool approve, String? note}) => _after(() {
        if (!approve && (note == null || note.trim().isEmpty)) {
          return const ActionResult(ok: false, message: 'Give a reason when rejecting.', errors: {'note': 'Required'});
        }
        final keys = {for (final i in items) i.key};
        final before = _approvals.length;
        _approvals.removeWhere((a) => keys.contains(a.key));
        final n = before - _approvals.length;
        if (n == 0) return const ActionResult(ok: false, message: 'Those requests were already decided.');
        final verb = approve ? 'approved' : 'rejected';
        return ActionResult(ok: true, message: n == 1 ? '${items.first.employee.name}\'s ${items.first.title.toLowerCase()} is $verb.' : '$n requests are $verb.');
      });

  @override
  Future<AssistantAnswer> ask(String question) => Future.delayed(const Duration(milliseconds: 650), () {
        final q = question.toLowerCase();
        final now = DateTime.now();
        final lastMonth = Fmt.monthYear(DateTime(now.year, now.month - 1));
        bool has(List<String> words) => words.any(q.contains);

        if (has(['salary', 'pay', 'tds', 'tax', 'payslip', 'ctc'])) {
          return AssistantAnswer(
            intent: 'PAY',
            text: 'Your $lastMonth salary was credited. Here is how it breaks down.',
            facts: [
              LabelValue('Net pay', Fmt.inr(_net)),
              LabelValue('Gross', Fmt.inr(_gross)),
              LabelValue('Provident fund', Fmt.inr(18000)),
              LabelValue('Income tax (TDS)', Fmt.inr(13600)),
            ],
            links: const [AssistantLink(label: 'Open payslip', href: '/finances/pay')],
          );
        }
        if (has(['wfh', 'work from home', 'remote', 'hybrid'])) {
          return const AssistantAnswer(
            intent: 'WFH',
            text: 'You can ask for work from home. Your manager approves each request.',
            facts: [
              LabelValue('Used this month', '2 of 4 days'),
              LabelValue('Remaining', '2 days'),
              LabelValue('Approver', 'Anand Krishnan'),
            ],
            links: [AssistantLink(label: 'Request WFH', href: '/me/attendance?request=WORK_FROM_HOME')],
          );
        }
        if (has(['leave', 'balance', 'vacation', 'time off'])) {
          return AssistantAnswer(
            intent: 'LEAVE_BALANCE',
            text: 'Here is what you have left this year:',
            facts: [for (final b in _balances) LabelValue(b.name, '${Fmt.dayCount(b.available)} of ${Fmt.days(b.total)}')],
            links: const [
              AssistantLink(label: 'Apply leave', href: '/me/leave?apply=1'),
              AssistantLink(label: 'Leave history', href: '/me/leave'),
            ],
          );
        }
        if (has(['holiday', 'festival', 'day off'])) {
          final next = [..._holidaysFor(now.year), ..._holidaysFor(now.year + 1)].where((h) => (h.inDays ?? 0) >= 0).take(3);
          return AssistantAnswer(
            intent: 'HOLIDAYS',
            text: 'The next holidays on your calendar:',
            facts: [for (final h in next) LabelValue(h.name, Fmt.dayShort(h.date))],
            links: const [AssistantLink(label: 'Holiday calendar', href: '/wall?holidays=1')],
          );
        }
        if (has(['attendance', 'clock', 'punch', 'shift', 'late', 'hours'])) {
          final t = _today();
          return AssistantAnswer(
            intent: 'ATTENDANCE',
            text: t.isClockedIn
                ? 'You clocked in at ${Fmt.time(t.clockedInSince!)} and are on General Shift today.'
                : 'You are not clocked in right now. Your shift is General Shift.',
            facts: [
              const LabelValue('Shift', '09:30 AM to 06:30 PM'),
              LabelValue('Worked today', Fmt.hoursMinutes(t.workedAt(now).inMinutes)),
              const LabelValue('Grace period', '15 minutes'),
            ],
            links: const [AssistantLink(label: 'My attendance', href: '/me/attendance')],
          );
        }
        if (has(['approv', 'pending', 'inbox', 'waiting'])) {
          return AssistantAnswer(
            intent: 'APPROVALS',
            text: _approvals.isEmpty ? 'Nothing is waiting on you.' : '${_approvals.length} requests are waiting for your decision.',
            facts: [for (final a in _approvals.take(4)) LabelValue(a.employee.name, a.title)],
            links: const [AssistantLink(label: 'Open inbox', href: '/inbox')],
          );
        }
        return const AssistantAnswer(
          intent: 'HELP',
          mode: 'guide',
          text: 'I answer from your own records: leave balances and rules, holidays, pay, attendance, your shift, and what is waiting on you. Try one of the suggestions above.',
        );
      });

  @override
  Future<PayslipList> payslips() => _after(() {
        final now = DateTime.now();
        return PayslipList(items: [
          for (var i = 1; i <= 6; i++)
            () {
              final m = DateTime(now.year, now.month - i);
              return PayslipSummary(
                id: 'ps-${i - 1}',
                year: m.year,
                month: m.month,
                label: Fmt.monthYear(m),
                netPay: _net,
                gross: _gross,
                deductions: _deductions,
                releasedAt: DateTime(m.year, m.month + 1, 0),
              );
            }(),
        ]);
      });

  @override
  Future<PayslipDetail> payslip(String id) async {
    final list = await payslips();
    final s = list.items.firstWhere((p) => p.id == id, orElse: () => list.items.first);
    return PayslipDetail(
      summary: s,
      earnings: const [PayLine('Basic', 150000), PayLine('House Rent Allowance', 60000), PayLine('Special Allowance', 40000)],
      deductions: const [PayLine('Provident Fund', 18000), PayLine('Income Tax (TDS)', 13600)],
      paidDays: DateTime(s.year, s.month + 1, 0).day.toDouble(),
      lopDays: 0,
    );
  }

  @override
  Future<List<Holiday>> holidays(int year) => _after(() => _holidaysFor(year));

  @override
  Future<ActionResult> acknowledgeAnnouncement(String id) => _after(() {
        _acknowledged.add(id);
        return const ActionResult(ok: true, message: 'Acknowledged.');
      });

  @override
  Future<NotificationList> notifications() => _after(() {
        final now = DateTime.now();
        return NotificationList(
          unread: _notificationsRead ? 0 : 2,
          items: [
            NotificationItem(id: 'nt1', kind: 'LEAVE', title: 'Priya Nair asked for Medical Leave', body: 'Waiting for your approval.', at: now.subtract(const Duration(hours: 3)), read: _notificationsRead),
            NotificationItem(id: 'nt2', kind: 'PAYROLL', title: 'Your payslip is ready', body: 'Open Pay to see the breakdown.', at: now.subtract(const Duration(days: 1)), read: _notificationsRead),
            NotificationItem(id: 'nt3', kind: 'ATTENDANCE', title: 'Work from home approved', body: 'Approved by Anand Krishnan.', at: now.subtract(const Duration(days: 4)), read: true),
          ],
        );
      });

  @override
  Future<void> markNotificationsRead() async {
    _notificationsRead = true;
  }

  @override
  Future<void> signOut() async {}
}
