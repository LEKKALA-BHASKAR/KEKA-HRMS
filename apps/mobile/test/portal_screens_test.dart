import 'package:boss_hrms/features/portal/holidays_screen.dart';
import 'package:boss_hrms/features/portal/notifications_screen.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support.dart';

void main() {
  setUpAll(loadAppFonts);

  for (final (name, screen) in [('holidays', const HolidaysScreen()), ('notifications', const NotificationsScreen())]) {
    testWidgets('$name renders from demo data', (tester) async {
      SharedPreferences.setMockInitialValues({});
      usePhoneSurface(tester, height: 1500);
      debugDisableShadows = false;
      await tester.pumpWidget(demoHost(screen));
      await settle(tester);
      await saveScreenshot(tester, name);
      expectNoException(tester);
      debugDisableShadows = true;
    });
  }
}
