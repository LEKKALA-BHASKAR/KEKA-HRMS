import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/models.dart';
import '../../state/providers.dart';
import '../leave/apply_leave_sheet.dart';
import '../leave/leave_screen.dart';
import '../pay/payslips_screen.dart';
import '../portal/holidays_screen.dart';
import '../portal/notifications_screen.dart';
import '../shift/attendance_request_sheet.dart';

/// The places in the app something can send you to.
enum AppDestination {
  home,
  shift,
  assistant,
  inbox,
  portal,
  leave,
  applyLeave,
  payslips,
  holidays,
  notifications,
  requestWfh,
  regularize,
}

/// One way to move around the app, used by quick actions, cards and the
/// links that Ask BOSS attaches to its answers.
abstract final class AppLinks {
  /// Ask BOSS answers with paths from the web app ("/me/leave?apply=1").
  /// This maps the ones the phone has a screen for; null means it does not,
  /// and the link should not be offered.
  static AppDestination? fromWebPath(String href) {
    final uri = Uri.tryParse(href);
    if (uri == null) return null;
    final path = uri.path;
    final q = uri.queryParameters;
    if (path == '/me/leave') return q.containsKey('apply') ? AppDestination.applyLeave : AppDestination.leave;
    if (path == '/me/attendance' || path == '/me/clock' || path == '/me/shifts') {
      if (q['request'] == 'WORK_FROM_HOME') return AppDestination.requestWfh;
      return AppDestination.shift;
    }
    if (path == '/finances/pay' || path == '/me/pay') return AppDestination.payslips;
    if (path == '/inbox') return AppDestination.inbox;
    if (path == '/wall' && q.containsKey('holidays')) return AppDestination.holidays;
    if (path == '/notifications' || path == '/inbox/notifications') return AppDestination.notifications;
    if (path == '/' || path == '/home') return AppDestination.home;
    return null;
  }

  static Future<void> open(BuildContext context, WidgetRef ref, AppDestination destination) async {
    void tab(int i) {
      // Leave any pushed screen first, so the tab is actually visible.
      Navigator.of(context).popUntil((route) => route.isFirst);
      ref.read(tabProvider.notifier).state = i;
    }

    Future<void> push(Widget screen) =>
        Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

    switch (destination) {
      case AppDestination.home:
        tab(0);
      case AppDestination.shift:
        tab(1);
      case AppDestination.assistant:
        tab(2);
      case AppDestination.inbox:
        tab(3);
      case AppDestination.portal:
        tab(4);
      case AppDestination.leave:
        await push(const LeaveScreen());
      case AppDestination.applyLeave:
        await showApplyLeaveSheet(context);
      case AppDestination.payslips:
        await push(const PayslipsScreen());
      case AppDestination.holidays:
        await push(const HolidaysScreen());
      case AppDestination.notifications:
        await push(const NotificationsScreen());
      case AppDestination.requestWfh:
        await showAttendanceRequestSheet(context, type: AttendanceRequestType.workFromHome);
      case AppDestination.regularize:
        await showAttendanceRequestSheet(context);
    }
  }
}
