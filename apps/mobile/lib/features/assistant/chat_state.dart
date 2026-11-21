import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/hrms_repository.dart';
import '../../data/models.dart';
import '../../state/providers.dart';

/// One question and what came back.
@immutable
class ChatEntry {
  const ChatEntry({required this.id, required this.question, required this.askedAt, this.answer, this.error, this.elapsedMs});

  final int id;
  final String question;
  final DateTime askedAt;
  final AssistantAnswer? answer;
  final String? error;

  /// Measured on this phone, from send to answer.
  final int? elapsedMs;

  bool get pending => answer == null && error == null;
}

/// The conversation with Ask BOSS. Kept outside the screen so it survives
/// switching tabs; started afresh when the person signing in changes.
class ChatController extends Notifier<List<ChatEntry>> {
  int _seq = 0;

  @override
  List<ChatEntry> build() {
    ref.watch(repositoryProvider);
    return const [];
  }

  static const maxLength = 500;

  Future<void> ask(String raw) async {
    final q = raw.trim();
    if (q.isEmpty || state.any((e) => e.pending)) return;
    final question = q.length > maxLength ? q.substring(0, maxLength) : q;
    final id = ++_seq;
    state = [...state, ChatEntry(id: id, question: question, askedAt: DateTime.now())];
    await _run(id, question);
  }

  /// Asks a failed question again, in place.
  Future<void> retry(int id) async {
    final i = state.indexWhere((e) => e.id == id);
    if (i < 0) return;
    final e = state[i];
    _replace(id, ChatEntry(id: id, question: e.question, askedAt: DateTime.now()));
    await _run(id, e.question);
  }

  Future<void> _run(int id, String question) async {
    final watch = Stopwatch()..start();
    final repo = ref.read(repositoryProvider);
    try {
      final answer = await repo.ask(question);
      _settle(id, (e) => ChatEntry(id: id, question: e.question, askedAt: e.askedAt, answer: answer, elapsedMs: watch.elapsedMilliseconds));
    } on ApiException catch (err) {
      _settle(id, (e) => ChatEntry(id: id, question: e.question, askedAt: e.askedAt, error: err.message));
    } catch (_) {
      _settle(id, (e) => ChatEntry(id: id, question: e.question, askedAt: e.askedAt, error: 'Something went wrong. Try again.'));
    }
  }

  void _settle(int id, ChatEntry Function(ChatEntry) next) {
    final i = state.indexWhere((e) => e.id == id);
    if (i >= 0) _replace(id, next(state[i]));
  }

  void _replace(int id, ChatEntry entry) {
    state = [for (final e in state) e.id == id ? entry : e];
  }

  void clear() => state = const [];
}

final chatProvider = NotifierProvider<ChatController, List<ChatEntry>>(ChatController.new);
