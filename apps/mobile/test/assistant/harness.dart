import 'package:boss_hrms/app.dart';
import 'package:boss_hrms/features/assistant/assistant_controller.dart';
import 'package:boss_hrms/services/voice/voice_io.dart';
import 'package:boss_hrms/services/voice/voice_io_fake.dart';
import 'package:boss_hrms/state/providers.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support.dart';

/// Shared set-up for the assistant's tests: the demo data, a scripted voice
/// and a clock that stands still.

/// A Tuesday mid-morning, so "tomorrow", "Friday" and "next week" have
/// stable meanings in every test.
final assistantTestNow = DateTime(2026, 11, 17, 10, 30);

/// Saved preferences for a phone signed in to the demo, with the assistant
/// switched on (and wake listening, unless told otherwise).
Map<String, Object> assistantPrefs({bool enabled = true, bool wake = true, bool speak = true}) => {
      'boss.session.demo': true,
      'boss.assistant.enabled': enabled,
      'boss.assistant.wakeByVoice': wake,
      'boss.assistant.spokenReplies': speak,
    };

/// What every assistant test overrides: no real microphone, no real clock.
List<Override> assistantOverrides({required VoiceIO voice, DateTime? now, List<Override> more = const []}) => [
      voiceIOProvider.overrideWithValue(voice),
      assistantClockProvider.overrideWithValue(() => now ?? assistantTestNow),
      ...more,
    ];

/// The whole app on demo data with the assistant enabled, ready for
/// `tester.pumpWidget`. [tab] is the tab to open on.
Widget assistantApp({
  required FakeVoiceIO voice,
  bool enabled = true,
  bool wake = true,
  bool speak = true,
  DateTime? now,
  int tab = 0,
  List<Override> more = const [],
}) {
  SharedPreferences.setMockInitialValues(assistantPrefs(enabled: enabled, wake: wake, speak: speak));
  return screenshotBoundary(
    ProviderScope(
      overrides: assistantOverrides(voice: voice, now: now, more: [tabProvider.overrideWith((ref) => tab), ...more]),
      child: const BossApp(),
    ),
  );
}
