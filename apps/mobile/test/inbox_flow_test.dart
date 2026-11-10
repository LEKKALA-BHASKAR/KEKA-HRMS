import 'package:boss_hrms/app.dart';
import 'package:boss_hrms/state/providers.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support.dart';

/// Deciding requests from the Inbox against the demo data.
void main() {
  setUpAll(loadAppFonts);

  Future<void> open(WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({'boss.session.demo': true});
    usePhoneSurface(tester, height: 2400);
    debugDisableShadows = false;
    await tester.pumpWidget(
      screenshotBoundary(ProviderScope(overrides: [tabProvider.overrideWith((ref) => 3)], child: const BossApp())),
    );
    await settle(tester);
  }

  Finder approveButtons() => find.text('Approve');
  Finder rejectButtons() => find.text('Reject');

  testWidgets('approve one, reject one with a reason', (tester) async {
    await open(tester);
    expect(find.text('Priya Nair'), findsWidgets);
    expect(rejectButtons(), findsNWidgets(4));

    // The first 'Approve' is the bulk button in the summary.
    await tester.tap(approveButtons().at(1));
    await settle(tester, frames: 6);
    expect(rejectButtons(), findsNWidgets(3));

    // A rejection needs a reason.
    await tester.tap(rejectButtons().first);
    await settle(tester, frames: 4);
    expect(find.text('Reject request'), findsOneWidget);
    await tester.tap(rejectButtons().last);
    await settle(tester, frames: 2);
    expect(find.text('Give a reason when rejecting'), findsOneWidget);

    await tester.enterText(find.byType(TextField).last, 'Please pick another week; the release is that Monday.');
    await tester.tap(rejectButtons().last);
    await settle(tester, frames: 8);
    expect(rejectButtons(), findsNWidgets(2));
    expectNoException(tester);
    debugDisableShadows = true;
  });

  testWidgets('select and approve all', (tester) async {
    await open(tester);
    await tester.tap(find.bySemanticsLabel('Select Vikram Sen'));
    await tester.tap(find.bySemanticsLabel('Select Devansh Rao'));
    await settle(tester, frames: 2);
    await saveScreenshot(tester, 'inbox_selected');

    await tester.tap(find.bySemanticsLabel('Select all'));
    await settle(tester, frames: 2);
    await tester.tap(find.text('Approve (4)'));
    await settle(tester, frames: 4);
    await tester.tap(find.text('Approve all'));
    await settle(tester, frames: 8);

    expect(find.text("You're all caught up"), findsOneWidget);
    await saveScreenshot(tester, 'inbox_empty');
    expectNoException(tester);
    debugDisableShadows = true;
  });
}
