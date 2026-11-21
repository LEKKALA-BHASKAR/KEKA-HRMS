import '../../../data/hrms_repository.dart';
import '../../../services/voice/voice_io.dart' show WakePhrase;
import '../assistant_models.dart';
import 'assistant_brain.dart';

/// Builds the brain for the signed-in person.
///
/// PLACEHOLDER: replaced by the real engine (a local, rule-based brain that
/// works without a server and in the demo, with the server's language model
/// behind it when the company has enabled one).
AssistantBrain createAssistantBrain({required HrmsRepository repository}) => _PlaceholderBrain();

class _PlaceholderBrain implements AssistantBrain {
  static const _reply = AssistantReply(text: 'The assistant is being set up.', source: ReplySource.system);

  @override
  Future<AssistantReply> greet(BrainContext context, {WakePhrase? phrase}) async => _reply;

  @override
  Future<AssistantReply> respond(String request, BrainContext context, {PendingAction? pending}) async => _reply;

  @override
  Future<AssistantReply> confirm(PendingAction action, BrainContext context) async => _reply;

  @override
  AssistantReply declined(PendingAction action, BrainContext context) => _reply;

  @override
  AssistantReply farewell(BrainContext context) => _reply;

  @override
  List<String> starters(BrainContext context) => const [];

  @override
  void reset() {}
}
