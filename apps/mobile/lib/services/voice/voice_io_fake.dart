import 'dart:async';
import 'dart:collection';

import 'package:flutter/foundation.dart';

import 'voice_io.dart';

/// A [VoiceIO] driven by a test instead of a microphone.
///
/// ```dart
/// final voice = FakeVoiceIO()..willHear('how many leaves do I have');
/// voice.wake(WakePhrase.areYouThere);   // as if the phrase was spoken
/// ...
/// expect(voice.spoken.last, contains('Casual Leave'));
/// ```
///
/// Everything it does is on timers, so it runs under a widget test's fake
/// clock: `tester.pump(duration)` moves it forward.
class FakeVoiceIO implements VoiceIO {
  FakeVoiceIO({
    this.availability = VoiceAvailability.ready,
    this.hearAfter = const Duration(milliseconds: 600),
    this.speakFor = const Duration(milliseconds: 400),
  });

  /// What [startWake] and [prepareDictation] answer.
  VoiceAvailability availability;

  /// How long after [listen] starts a scripted request is "heard".
  Duration hearAfter;

  /// How long [speak] takes.
  Duration speakFor;

  /// Everything said aloud, in order.
  final List<String> spoken = [];

  /// How many times each was called, for assertions.
  int listens = 0;
  int wakeStarts = 0;
  int wakeStops = 0;
  int settingsOpened = 0;
  bool suspended = false;
  bool disposed = false;

  final _level = ValueNotifier<double>(0);
  final _wake = ValueNotifier<bool>(false);
  final _events = StreamController<WakeEvent>.broadcast();
  final Queue<String?> _script = Queue();
  StreamController<SpeechEvent>? _listening;
  Timer? _hearTimer;
  Completer<void>? _speaking;
  Timer? _speakTimer;

  /// Queues what the next [listen] will hear. Null means silence.
  void willHear(String? request) => _script.add(request);

  /// Whether dictation is in progress.
  bool get isListening => _listening != null;

  bool get isSpeaking => _speaking != null;

  /// As if a wake phrase was spoken. Ignored unless wake listening is on.
  void wake([WakePhrase phrase = WakePhrase.areYouThere]) {
    if (_wake.value) _events.add(WokeUp(phrase));
  }

  /// As if a rest phrase was spoken. Ignored unless wake listening is on.
  void rest([RestPhrase phrase = RestPhrase.takeRest]) {
    if (_wake.value) _events.add(ToldToRest(phrase));
  }

  /// Words arriving mid-sentence during the current [listen].
  void partial(String text) => _listening?.add(SpeechPartial(text));

  /// Ends the current [listen] with [text] (or silence when null or blank).
  void finish(String? text) => _end(text == null || text.trim().isEmpty ? const SpeechSilence() : SpeechFinal(text.trim()));

  /// Ends the current [listen] with a failure.
  void fail(String message, {VoiceAvailability? availability}) => _end(SpeechFailure(message, availability: availability));

  void _end(SpeechEvent? terminal) {
    final c = _listening;
    if (c == null) return;
    _listening = null;
    _hearTimer?.cancel();
    _hearTimer = null;
    _level.value = 0;
    if (terminal != null) c.add(terminal);
    c.close();
    // Wake listening comes back when dictation ends, as the real one does.
    if (_wakeWanted && !suspended) _wake.value = true;
  }

  bool _wakeWanted = false;

  @override
  ValueListenable<double> get level => _level;

  @override
  ValueListenable<bool> get wakeActive => _wake;

  @override
  Stream<WakeEvent> get wakeEvents => _events.stream;

  @override
  Future<VoiceAvailability> startWake() async {
    wakeStarts++;
    if (availability != VoiceAvailability.ready) return availability;
    _wakeWanted = true;
    if (!isListening && !isSpeaking && !suspended) _wake.value = true;
    return VoiceAvailability.ready;
  }

  @override
  Future<void> stopWake() async {
    wakeStops++;
    _wakeWanted = false;
    _wake.value = false;
  }

  @override
  Future<VoiceAvailability> prepareDictation({bool request = true}) async => availability;

  @override
  Stream<SpeechEvent> listen({Duration initialSilence = const Duration(seconds: 7)}) {
    listens++;
    if (availability != VoiceAvailability.ready) {
      return Stream.value(SpeechFailure('Microphone access is needed to listen.', availability: availability));
    }
    _end(null);
    _wake.value = false;
    final c = StreamController<SpeechEvent>();
    _listening = c;
    _level.value = 0.4;
    if (_script.isNotEmpty) {
      final request = _script.removeFirst();
      _hearTimer = Timer(request == null ? initialSilence : hearAfter, () {
        if (_listening != c) return;
        if (request != null && request.trim().isNotEmpty) c.add(SpeechPartial(request.trim()));
        finish(request);
      });
    } else {
      // Nothing scripted: silence after the timeout, unless the test calls
      // partial()/finish() first.
      _hearTimer = Timer(initialSilence, () {
        if (_listening == c) finish(null);
      });
    }
    return c.stream;
  }

  @override
  Future<void> stopListening() async => _end(const SpeechSilence());

  @override
  Future<void> cancelListening() async => _end(null);

  @override
  Future<void> speak(String text) async {
    await stopSpeaking();
    if (text.trim().isEmpty) return;
    spoken.add(text);
    _wake.value = false;
    final done = Completer<void>();
    _speaking = done;
    _level.value = 0.6;
    _speakTimer = Timer(speakFor, () => _finishSpeaking(done));
    return done.future;
  }

  void _finishSpeaking(Completer<void> done) {
    if (_speaking != done) return;
    _speaking = null;
    _speakTimer?.cancel();
    _speakTimer = null;
    _level.value = 0;
    if (!done.isCompleted) done.complete();
    if (_wakeWanted && !isListening && !suspended) _wake.value = true;
  }

  @override
  Future<void> stopSpeaking() async {
    final done = _speaking;
    if (done != null) _finishSpeaking(done);
  }

  @override
  Future<void> suspend() async {
    suspended = true;
    _end(null);
    await stopSpeaking();
    _wake.value = false;
  }

  @override
  Future<void> resume() async {
    suspended = false;
    if (_wakeWanted) _wake.value = true;
  }

  @override
  Future<void> openSettings() async {
    settingsOpened++;
  }

  @override
  Future<void> dispose() async {
    disposed = true;
    _end(null);
    await stopSpeaking();
    await _events.close();
  }
}
