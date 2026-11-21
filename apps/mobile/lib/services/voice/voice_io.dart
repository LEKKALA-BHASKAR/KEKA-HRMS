import 'dart:async';

import 'package:flutter/foundation.dart';

/// Everything the assistant needs from the phone's microphone and speaker,
/// and nothing about how it is done.
///
/// Three things use audio, and only one of them may hold the microphone or
/// the speaker at a time:
///
/// 1. **Wake listening**: on-device spotting of the wake and rest phrases
///    while the app is open. The audio never leaves the phone.
/// 2. **Dictation**: the phone's own speech recogniser turning one spoken
///    request into text, only after the person woke the assistant or tapped
///    the microphone.
/// 3. **Speech**: the assistant's replies, read aloud.
///
/// An implementation owns that choreography: [listen] and [speak] pause wake
/// listening for as long as they run and bring it back afterwards, so the
/// assistant never hears itself and callers never juggle the microphone.
///
/// `PlatformVoiceIO` is the real one, `SilentVoiceIO` does nothing (text only),
/// and `FakeVoiceIO` is scripted by tests.
abstract interface class VoiceIO {
  /// 0..1, already smoothed for drawing: the microphone while listening, the
  /// voice while speaking, 0 otherwise.
  ValueListenable<double> get level;

  /// Whether wake listening is running right now.
  ValueListenable<bool> get wakeActive;

  /// The wake and rest phrases heard while wake listening is on.
  Stream<WakeEvent> get wakeEvents;

  /// Starts wake listening. Asks for the microphone the first time. Calling
  /// it while it is already running is harmless.
  Future<VoiceAvailability> startWake();

  Future<void> stopWake();

  /// Whether dictation can be used. With [request] it asks for the
  /// permissions it needs; without, it only reports.
  Future<VoiceAvailability> prepareDictation({bool request = true});

  /// Listens for one spoken request. [SpeechPartial]s arrive as the words are
  /// recognised, then exactly one of [SpeechFinal], [SpeechSilence] or
  /// [SpeechFailure], and the stream closes. A stream that closes without one
  /// of those was cancelled.
  ///
  /// [initialSilence] is how long to wait for the first word before giving up.
  Stream<SpeechEvent> listen({Duration initialSilence = const Duration(seconds: 7)});

  /// Ends dictation now, delivering what was heard so far.
  Future<void> stopListening();

  /// Ends dictation and throws away what was heard.
  Future<void> cancelListening();

  /// Reads [text] aloud. Completes when it has finished or was stopped, and
  /// never throws: a phone that cannot speak simply completes.
  Future<void> speak(String text);

  Future<void> stopSpeaking();

  /// The app left the foreground: release the microphone and the speaker.
  Future<void> suspend();

  /// The app is back: resume wake listening if it was on.
  Future<void> resume();

  /// Opens the system settings page where microphone access is granted.
  Future<void> openSettings();

  Future<void> dispose();
}

/// Whether a voice feature can be used on this phone right now.
enum VoiceAvailability {
  ready,

  /// The person said no when asked; they can be asked again.
  denied,

  /// Access is switched off for the app; only system settings can change it.
  blocked,

  /// This phone has no speech recogniser, or the wake-phrase engine cannot
  /// run on it.
  unsupported,
}

/// The phrases that bring the assistant up.
enum WakePhrase {
  areYouThere('Hey BOSS, are you there?'),
  wakeUp('BOSS, wake up'),
  letsConnect("BOSS, let's connect"),
  letsStartWork("BOSS, let's start work");

  const WakePhrase(this.display);

  /// As shown to people in settings and hints.
  final String display;
}

/// The phrases that send it away.
enum RestPhrase {
  goTakeRest('Hey BOSS, go take rest'),
  takeRest('BOSS, take rest'),
  goSleep('BOSS, go sleep');

  const RestPhrase(this.display);
  final String display;
}

sealed class WakeEvent {
  const WakeEvent();
}

class WokeUp extends WakeEvent {
  const WokeUp(this.phrase);
  final WakePhrase phrase;
}

class ToldToRest extends WakeEvent {
  const ToldToRest(this.phrase);
  final RestPhrase phrase;
}

sealed class SpeechEvent {
  const SpeechEvent();
}

/// What has been recognised so far; replaces the previous partial.
class SpeechPartial extends SpeechEvent {
  const SpeechPartial(this.text);
  final String text;
}

/// The finished request. Never empty.
class SpeechFinal extends SpeechEvent {
  const SpeechFinal(this.text);
  final String text;
}

/// Nobody spoke.
class SpeechSilence extends SpeechEvent {
  const SpeechSilence();
}

class SpeechFailure extends SpeechEvent {
  const SpeechFailure(this.message, {this.availability});

  /// Fit to show as-is.
  final String message;

  /// Set when the failure is about access rather than a passing error.
  final VoiceAvailability? availability;
}

/// Voice that does nothing: the assistant still works by typing. Used where
/// there is no microphone to speak of (widget tests by default, desktop).
class SilentVoiceIO implements VoiceIO {
  final _level = ValueNotifier<double>(0);
  final _wake = ValueNotifier<bool>(false);
  final _events = StreamController<WakeEvent>.broadcast();

  @override
  ValueListenable<double> get level => _level;

  @override
  ValueListenable<bool> get wakeActive => _wake;

  @override
  Stream<WakeEvent> get wakeEvents => _events.stream;

  @override
  Future<VoiceAvailability> startWake() async => VoiceAvailability.unsupported;

  @override
  Future<void> stopWake() async {}

  @override
  Future<VoiceAvailability> prepareDictation({bool request = true}) async => VoiceAvailability.unsupported;

  @override
  Stream<SpeechEvent> listen({Duration initialSilence = const Duration(seconds: 7)}) =>
      Stream.value(const SpeechFailure('Voice is not available on this device.', availability: VoiceAvailability.unsupported));

  @override
  Future<void> stopListening() async {}

  @override
  Future<void> cancelListening() async {}

  @override
  Future<void> speak(String text) async {}

  @override
  Future<void> stopSpeaking() async {}

  @override
  Future<void> suspend() async {}

  @override
  Future<void> resume() async {}

  @override
  Future<void> openSettings() async {}

  @override
  Future<void> dispose() async {
    await _events.close();
    _level.dispose();
    _wake.dispose();
  }
}
