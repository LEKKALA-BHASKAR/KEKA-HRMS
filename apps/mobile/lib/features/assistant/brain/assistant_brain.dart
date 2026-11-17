import 'package:flutter/foundation.dart';

import '../../../data/models.dart';
import '../../../services/voice/voice_io.dart' show WakePhrase;
import '../assistant_models.dart';

/// The assistant's reasoning: what a request means, what the answer is, and
/// what it is ready to do about it.
///
/// A brain never draws and never speaks; it turns words into an
/// [AssistantReply]. It reads the person's data through the app's own
/// `HrmsRepository`, so it sees exactly what the screens see, and every
/// change it makes goes through the same server checks as a tap would.
///
/// No method here throws for an ordinary failure (no signal, a refusal by
/// the server): each returns a reply that says what went wrong in words fit
/// to show and to speak.
abstract interface class AssistantBrain {
  /// The opening line when the assistant is summoned. [phrase] is the wake
  /// phrase that was spoken, when it was summoned by voice: "let's start
  /// work" earns a short briefing of the day.
  Future<AssistantReply> greet(BrainContext context, {WakePhrase? phrase});

  /// Answers one request.
  ///
  /// [pending] is the action the previous reply proposed and the person has
  /// not yet decided on. With one, "yes" carries it out, "no" drops it, and
  /// anything else is either a change to it ("make it half a day") or a new
  /// request.
  Future<AssistantReply> respond(String request, BrainContext context, {PendingAction? pending});

  /// Carries out an action the person confirmed with the button.
  Future<AssistantReply> confirm(PendingAction action, BrainContext context);

  /// What to say when the person declines an action with the button.
  AssistantReply declined(PendingAction action, BrainContext context);

  /// What to say on the way out when told to rest.
  AssistantReply farewell(BrainContext context);

  /// Requests to offer before anything has been asked.
  List<String> starters(BrainContext context);

  /// Forgets any half-finished request. Called when the assistant is put away.
  void reset();
}

/// What a brain may assume about the moment a request is made.
@immutable
class BrainContext {
  const BrainContext({required this.now, required this.me, this.byVoice = false});

  /// The time on the phone. Passed in, never read from the clock, so the
  /// meaning of "tomorrow" can be tested.
  final DateTime now;

  /// The signed-in person.
  final Me me;

  /// The request was spoken, so the reply will be read aloud.
  final bool byVoice;
}
