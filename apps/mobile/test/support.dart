import 'dart:io';
import 'dart:ui' as ui;

import 'package:boss_hrms/core/theme/boss_theme.dart';
import 'package:boss_hrms/data/demo/demo_hrms_repository.dart';
import 'package:boss_hrms/data/session_store.dart';
import 'package:boss_hrms/state/providers.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

/// Loads the app's real fonts (and Material's icons) into the test engine,
/// so rendered screens look like the app and not like rows of boxes.
Future<void> loadAppFonts() async {
  Future<void> load(String family, String path) async {
    final bytes = File(path).readAsBytesSync();
    final loader = FontLoader(family)..addFont(Future.value(ByteData.view(Uint8List.fromList(bytes).buffer)));
    await loader.load();
  }

  await load('Sora', 'assets/fonts/Sora.ttf');
  await load('HankenGrotesk', 'assets/fonts/HankenGrotesk.ttf');
  await load('JetBrainsMono', 'assets/fonts/JetBrainsMono.ttf');
  await load('NotoSansRupee', 'assets/fonts/NotoSansRupee.ttf');
  final root = Platform.environment['FLUTTER_ROOT'];
  if (root != null) {
    final icons = File('$root/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf');
    if (icons.existsSync()) await load('MaterialIcons', icons.path);
  }
}

final screenshotKey = GlobalKey();

/// Wraps the app so [saveScreenshot] can capture it.
Widget screenshotBoundary(Widget child) => RepaintBoundary(key: screenshotKey, child: child);

/// Writes what is on screen to `build/screenshots/<name>.png`.
Future<void> saveScreenshot(WidgetTester tester, String name) async {
  // The test engine only decodes images when asked, outside fake async.
  await tester.runAsync(() async {
    for (final e in find.byType(Image).evaluate()) {
      await precacheImage((e.widget as Image).image, e);
    }
  });
  await tester.pump();
  final boundary = screenshotKey.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: 2);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    File('build/screenshots/$name.png')
      ..createSync(recursive: true)
      ..writeAsBytesSync(data!.buffer.asUint8List());
  });
}

/// A phone-width surface, as tall as asked: tall enough shows a whole
/// scrolling page in one image.
void usePhoneSurface(WidgetTester tester, {double height = 844}) {
  tester.view.physicalSize = Size(390 * 2, height * 2);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
}

/// Lets the demo's simulated network answer and the entry animations run.
/// (The screens animate forever, so `pumpAndSettle` would never return.)
Future<void> settle(WidgetTester tester, {int frames = 14}) async {
  for (var i = 0; i < frames; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

class _DemoSession extends SessionController {
  @override
  SessionState build() => const SessionActive(session: Session.demo(), me: DemoHrmsRepository.demoMe);
}

/// Hosts one screen on its own, already signed in to the demo data: for
/// testing a pushed screen (leave, payslips...) without going through the tabs.
Widget demoHost(Widget screen) => screenshotBoundary(
      ProviderScope(
        overrides: [sessionProvider.overrideWith(_DemoSession.new)],
        child: MaterialApp(debugShowCheckedModeBanner: false, theme: BossTheme.dark, home: screen),
      ),
    );

/// Fails the test on any error the framework caught, printing the full
/// report (which widget overflowed, and where it was created).
void expectNoException(WidgetTester tester) {
  final e = tester.takeException();
  if (e == null) return;
  if (e is FlutterError) {
    // ignore: avoid_print
    print(e.toStringDeep());
  }
  fail('Exception while rendering: $e');
}
