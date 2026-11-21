import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../services/voice/platform_voice_io.dart';
import '../../services/voice/voice_io.dart';
import '../../state/providers.dart';
import '../shell/app_destination.dart';
import 'assistant_models.dart';
import 'brain/assistant_brain.dart';
import 'brain/brain_factory.dart';

// ---------------------------------------------------------------------------
//  What the assistant depends on (overridden in tests)
// ---------------------------------------------------------------------------

/// The microphone and the speaker. Nothing touches the device until a method
/// is called, so reading this provider is free.
final voiceIOProvider = Provider<VoiceIO>((ref) {
  final voice = PlatformVoiceIO();
  ref.onDispose(voice.dispose);
  return voice;
});

/// The reasoning, rebuilt when the signed-in person changes. Read only below
/// the signed-in part of the tree.
final assistantBrainProvider = Provider<AssistantBrain>(
  (ref) => createAssistantBrain(repository: ref.watch(repositoryProvider)),
);

/// The time, as the assistant sees it. Tests pin it.
final assistantClockProvider = Provider<DateTime Function()>((ref) => DateTime.now);

// ---------------------------------------------------------------------------
//  State
// ---------------------------------------------------------------------------

/// What the assistant is doing; the orb shows each differently.
enum AssistantPhase {
  /// Open and waiting.
  idle,

  /// The microphone is on and words are being recognised.
  listening,

  /// A request is being worked out.
  thinking,

  /// The reply is being read aloud.
  speaking,
}

/// How the assistant was brought up.
enum SummonSource { tap, voice }

/// Why voice is not working, when it is not.
enum VoiceProblem {
  /// The person declined the microphone; asking again is possible.
  microphoneDenied,

  /// Microphone access is switched off for the app in system settings.
  microphoneBlocked,

  /// The phone has no speech recogniser.
  unsupported,
}

/// What became of an action a reply proposed.
enum ActionOutcome { awaiting, done, declined, replaced }

/// One line of the conversation.
@immutable
class ChatLine {
  const ChatLine.user({required this.id, required this.text, required this.at, this.spoken = false})
      : fromUser = true,
        reply = null,
        outcome = null;

  const ChatLine.assistant({required this.id, required AssistantReply this.reply, required this.at, this.outcome})
      : fromUser = false,
        text = '',
        spoken = false;

  final int id;
  final bool fromUser;

  /// The person's own words; empty on the assistant's lines (see [reply]).
  final String text;

  /// Said rather than typed.
  final bool spoken;

  /// The assistant's answer; null on the person's lines.
  final AssistantReply? reply;

  /// For a reply that proposed an action: where that stands.
  final ActionOutcome? outcome;

  final DateTime at;

  ChatLine withOutcome(ActionOutcome next) => ChatLine.assistant(id: id, reply: reply!, at: at, outcome: next);
}

@immutable
class AssistantState {
  const AssistantState({
    this.open = false,
    this.phase = AssistantPhase.idle,
    this.lines = const [],
    this.heard = '',
    this.pending,
    this.working = false,
    this.suggestions = const [],
    this.problem,
    this.source,
    this.session = 0,
    this.muted = false,
  });

  /// The assistant is on screen.
  final bool open;
  final AssistantPhase phase;

  /// The conversation since it was last cleared, oldest first.
  final List<ChatLine> lines;

  /// The words recognised so far, while [phase] is listening.
  final String heard;

  /// The action the latest reply proposed, waiting for a yes or a no.
  final PendingAction? pending;

  /// A confirmed action is being carried out.
  final bool working;

  /// Requests to offer as chips.
  final List<String> suggestions;

  /// Set when voice cannot be used, so the screen can say why and offer the fix.
  final VoiceProblem? problem;

  /// How it was last summoned.
  final SummonSource? source;

  /// Goes up by one on every summon, so the screen can play its entrance once.
  final int session;

  /// Replies are shown but not read aloud (the speaker button).
  final bool muted;

  /// The latest thing the assistant said, if any.
  AssistantReply? get lastReply {
    for (final l in lines.reversed) {
      if (!l.fromUser) return l.reply;
    }
    return null;
  }

  AssistantState copyWith({
    bool? open,
    AssistantPhase? phase,
    List<ChatLine>? lines,
    String? heard,
    PendingAction? Function()? pending,
    bool? working,
    List<String>? suggestions,
    VoiceProblem? Function()? problem,
    SummonSource? source,
    int? session,
    bool? muted,
  }) =>
      AssistantState(
        open: open ?? this.open,
        phase: phase ?? this.phase,
        lines: lines ?? this.lines,
        heard: heard ?? this.heard,
        pending: pending != null ? pending() : this.pending,
        working: working ?? this.working,
        suggestions: suggestions ?? this.suggestions,
        problem: problem != null ? problem() : this.problem,
        source: source ?? this.source,
        session: session ?? this.session,
        muted: muted ?? this.muted,
      );
}

/// What the assistant needs the app's interface to do for it. The widget that
/// presents the assistant implements this and binds itself while it is mounted.
abstract interface class AssistantHost {
  /// Opens a screen. Called after the assistant has stepped aside.
  Future<void> navigate(AppDestination destination);

  /// Runs the app's clock-in / clock-out flow (location, selfie, biometric
  /// check, as the attendance policy requires). True when a punch was recorded.
  Future<bool> runPunch({required bool isIn});
}

// ---------------------------------------------------------------------------
//  The controller
// ---------------------------------------------------------------------------

/// Runs the assistant: summons and dismisses it, moves a request from the
/// microphone or the keyboard through the brain to the screen and the
/// speaker, and holds a proposed action until the person decides.
///
/// SKELETON: the text path below works end to end so the interface can be
/// built against it. Voice (wake phrases, dictation, speech, the follow-up
/// listening loop, the app lifecycle) is filled in by the controller work
/// package; the public surface of this class is the contract and stays.
class AssistantController extends Notifier<AssistantState> {
  int _seq = 0;
  AssistantHost? _host;

  @override
  AssistantState build() => const AssistantState();

  VoiceIO get _voice => ref.read(voiceIOProvider);
  AssistantBrain get _brain => ref.read(assistantBrainProvider);

  BrainContext _context({bool byVoice = false}) =>
      BrainContext(now: ref.read(assistantClockProvider)(), me: ref.read(meProvider), byVoice: byVoice);

  /// 0..1 for the orb: the microphone while listening, the voice while speaking.
  ValueListenable<double> get level => _voice.level;

  void bindHost(AssistantHost host) => _host = host;

  void unbindHost(AssistantHost host) {
    if (identical(_host, host)) _host = null;
  }

  /// Brings the assistant up. By voice it greets aloud and listens; by tap it
  /// greets on screen and listens only if the microphone is already allowed.
  Future<void> summon({SummonSource source = SummonSource.tap, WakePhrase? phrase}) async {
    if (state.open) return;
    final context = _context(byVoice: source == SummonSource.voice);
    state = state.copyWith(
      open: true,
      phase: AssistantPhase.thinking,
      source: source,
      session: state.session + 1,
      suggestions: _brain.starters(context),
    );
    final greeting = await _brain.greet(context, phrase: phrase);
    if (!state.open) return;
    _say(greeting);
  }

  /// Puts the assistant away. With [sayGoodbye] it speaks a short farewell first.
  Future<void> dismiss({bool sayGoodbye = false}) async {
    if (!state.open) return;
    _brain.reset();
    state = state.copyWith(open: false, phase: AssistantPhase.idle, heard: '', pending: () => null, working: false);
  }

  /// A typed request (or a tapped suggestion).
  Future<void> send(String text) async {
    final request = text.trim();
    if (request.isEmpty || !state.open || state.phase == AssistantPhase.thinking || state.working) return;
    final context = _context();
    final pending = state.pending;
    state = state.copyWith(
      phase: AssistantPhase.thinking,
      lines: [...state.lines, ChatLine.user(id: ++_seq, text: request, at: context.now)],
    );
    final reply = await _brain.respond(request, context, pending: pending);
    if (!state.open) return;
    _say(reply, replaces: pending != null);
  }

  /// The microphone button: starts listening, or stops and uses what was heard.
  Future<void> micPressed() async {}

  /// Stops the assistant mid-sentence, or abandons the request in flight.
  Future<void> interrupt() async {}

  /// The Confirm button on a proposed action.
  Future<void> confirmPending() async {
    final action = state.pending;
    if (action == null || state.working) return;
    state = state.copyWith(working: true, phase: AssistantPhase.thinking);
    final AssistantReply reply;
    if (action is PunchPending) {
      final done = await _host?.runPunch(isIn: action.isIn) ?? false;
      reply = AssistantReply(
        text: done ? 'Done.' : 'Nothing was recorded.',
        tone: done ? ReplyTone.success : ReplyTone.warning,
        source: ReplySource.system,
      );
    } else {
      reply = await _brain.confirm(action, _context());
    }
    if (!state.open) return;
    _settle(ActionOutcome.done);
    state = state.copyWith(working: false);
    _say(reply);
  }

  /// The Cancel button on a proposed action.
  Future<void> declinePending() async {
    final action = state.pending;
    if (action == null || state.working) return;
    _settle(ActionOutcome.declined);
    _say(_brain.declined(action, _context()));
  }

  /// The speaker button: replies are shown but not read aloud.
  void toggleMuted() => state = state.copyWith(muted: !state.muted);

  /// Empties the conversation.
  void clear() {
    _brain.reset();
    state = state.copyWith(lines: const [], pending: () => null, heard: '');
  }

  // --- internals -------------------------------------------------------------

  /// Marks the action that was waiting as decided.
  void _settle(ActionOutcome outcome) {
    final lines = [...state.lines];
    for (var i = lines.length - 1; i >= 0; i--) {
      if (lines[i].outcome == ActionOutcome.awaiting) {
        lines[i] = lines[i].withOutcome(outcome);
        break;
      }
    }
    state = state.copyWith(lines: lines, pending: () => null);
  }

  /// Shows a reply and makes its proposed action, if any, the pending one.
  void _say(AssistantReply reply, {bool replaces = false}) {
    if (replaces && state.pending != null) _settle(reply.action == null ? ActionOutcome.declined : ActionOutcome.replaced);
    final now = ref.read(assistantClockProvider)();
    state = state.copyWith(
      phase: AssistantPhase.idle,
      lines: [
        ...state.lines,
        ChatLine.assistant(id: ++_seq, reply: reply, at: now, outcome: reply.action == null ? null : ActionOutcome.awaiting),
      ],
      pending: () => reply.action,
      suggestions: reply.suggestions.isEmpty ? state.suggestions : reply.suggestions,
    );
    for (final effect in reply.effects) {
      switch (effect) {
        case DismissEffect():
          unawaited(dismiss());
        case NavigateEffect(:final destination):
          unawaited(dismiss().then((_) => _host?.navigate(destination)));
        case RefreshEffect(:final areas):
          _refresh(areas);
      }
    }
  }

  void _refresh(Set<RefreshArea> areas) {
    if (areas.contains(RefreshArea.leave)) ref.invalidate(leaveProvider);
    if (areas.contains(RefreshArea.attendance)) {
      ref.invalidate(attendanceTodayProvider);
      ref.invalidate(attendanceMonthProvider);
    }
    if (areas.contains(RefreshArea.approvals)) ref.invalidate(approvalsProvider);
    if (areas.contains(RefreshArea.notifications)) ref.invalidate(notificationsProvider);
    ref.invalidate(homeProvider);
  }
}

final assistantProvider = NotifierProvider<AssistantController, AssistantState>(AssistantController.new);
