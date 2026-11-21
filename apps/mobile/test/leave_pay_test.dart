import 'package:boss_hrms/features/leave/leave_screen.dart';
import 'package:boss_hrms/features/pay/payslips_screen.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support.dart';

void main() {
  setUpAll(loadAppFonts);

  testWidgets('apply for leave from the leave screen', (tester) async {
    SharedPreferences.setMockInitialValues({});
    usePhoneSurface(tester, height: 1500);
    debugDisableShadows = false;
    await tester.pumpWidget(demoHost(const LeaveScreen()));
    await settle(tester);
    await saveScreenshot(tester, 'leave');
    expectNoException(tester);

    await tester.tap(find.text('Apply for leave').last);
    await settle(tester, frames: 4);
    await tester.tap(find.text('Casual Leave').last);
    // Past the debounce and the demo's latency.
    await settle(tester, frames: 8);
    expect(find.textContaining('Ready to submit'), findsOneWidget);
    await saveScreenshot(tester, 'leave_apply');

    await tester.tap(find.text('Submit request'));
    await settle(tester, frames: 8);
    expect(find.text('PENDING'), findsOneWidget);
    expectNoException(tester);
    debugDisableShadows = true;
  });

  testWidgets('payslips and a breakdown', (tester) async {
    SharedPreferences.setMockInitialValues({});
    usePhoneSurface(tester, height: 1500);
    debugDisableShadows = false;
    await tester.pumpWidget(demoHost(const PayslipsScreen()));
    await settle(tester);
    await saveScreenshot(tester, 'payslips');

    await tester.tap(find.text('View breakdown'));
    await settle(tester, frames: 8);
    expect(find.text('Earnings'), findsOneWidget);
    await saveScreenshot(tester, 'payslip_detail');
    expectNoException(tester);
    debugDisableShadows = true;
  });
}
