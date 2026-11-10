import 'package:boss_hrms/app.dart';
import 'package:boss_hrms/state/providers.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support.dart';

/// Every tab must build and lay out from the demo data without an error or
/// an overflow, at a normal phone height and stretched to show the whole page.
/// Each run also leaves PNGs in build/screenshots/ to look at.
void main() {
  setUpAll(loadAppFonts);

  const tabs = ['home', 'shift', 'assistant', 'inbox', 'portal'];

  for (var i = 0; i < tabs.length; i++) {
    for (final (suffix, height) in [('', 844.0), ('_full', 2200.0)]) {
      testWidgets('${tabs[i]}$suffix renders from demo data', (tester) async {
        SharedPreferences.setMockInitialValues({'boss.session.demo': true});
        usePhoneSurface(tester, height: height);
        debugDisableShadows = false;

        await tester.pumpWidget(
          screenshotBoundary(
            ProviderScope(
              overrides: [tabProvider.overrideWith((ref) => i)],
              child: const BossApp(),
            ),
          ),
        );
        await settle(tester);

        await saveScreenshot(tester, '${tabs[i]}$suffix');
        expectNoException(tester);
        debugDisableShadows = true;
      });
    }
  }

  testWidgets('sign-in renders when there is no session', (tester) async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    usePhoneSurface(tester);
    debugDisableShadows = false;
    await tester.pumpWidget(screenshotBoundary(const ProviderScope(child: BossApp())));
    await settle(tester, frames: 6);
    await saveScreenshot(tester, 'sign_in');
    expectNoException(tester);
    expect(find.text('Sign in'), findsOneWidget);
    debugDisableShadows = true;
  });
}
