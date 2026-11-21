import 'package:boss_hrms/app.dart';
import 'package:boss_hrms/state/providers.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support.dart';

void main() {
  setUpAll(loadAppFonts);

  testWidgets('Ask BOSS answers suggestions from the demo records', (tester) async {
    SharedPreferences.setMockInitialValues({'boss.session.demo': true});
    usePhoneSurface(tester, height: 1500);
    debugDisableShadows = false;
    await tester.pumpWidget(
      screenshotBoundary(ProviderScope(overrides: [tabProvider.overrideWith((ref) => 2)], child: const BossApp())),
    );
    await settle(tester);

    await tester.tap(find.text('Break down my last salary'));
    await settle(tester, frames: 8);
    expect(find.textContaining('salary was credited'), findsOneWidget);

    await tester.tap(find.text('Leave'));
    await settle(tester, frames: 2);
    await tester.tap(find.text('What is my leave balance?'));
    await settle(tester, frames: 8);
    expect(find.text('Here is what you have left this year:'), findsOneWidget);

    await saveScreenshot(tester, 'assistant_chat');
    expectNoException(tester);
    debugDisableShadows = true;
  });
}
