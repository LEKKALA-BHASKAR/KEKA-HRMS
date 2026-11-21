import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../state/providers.dart';

/// The person's choices about the AI assistant on this phone.
@immutable
class AssistantSettings {
  const AssistantSettings({this.enabled = false, this.wakeByVoice = false, this.spokenReplies = true});

  /// The master switch. Off until someone turns it on in Portal; while it is
  /// off the assistant is nowhere in the app and the microphone is never used.
  final bool enabled;

  /// Listen for the wake phrases while the app is open.
  final bool wakeByVoice;

  /// Read answers aloud when the request was spoken.
  final bool spokenReplies;

  /// Whether the microphone should be listening for a wake phrase.
  bool get listensForWake => enabled && wakeByVoice;

  AssistantSettings copyWith({bool? enabled, bool? wakeByVoice, bool? spokenReplies}) => AssistantSettings(
        enabled: enabled ?? this.enabled,
        wakeByVoice: wakeByVoice ?? this.wakeByVoice,
        spokenReplies: spokenReplies ?? this.spokenReplies,
      );
}

/// Reads and saves [AssistantSettings]. It only stores the choices; asking
/// for the microphone and starting to listen is the assistant controller's
/// job, which watches this.
class AssistantSettingsController extends AsyncNotifier<AssistantSettings> {
  @override
  Future<AssistantSettings> build() async {
    final store = ref.read(sessionStoreProvider);
    return AssistantSettings(
      enabled: await store.assistantEnabled(),
      wakeByVoice: await store.assistantWakeByVoice(),
      spokenReplies: await store.assistantSpokenReplies(),
    );
  }

  AssistantSettings get _current => state.valueOrNull ?? const AssistantSettings();

  Future<void> setEnabled(bool on) async {
    await ref.read(sessionStoreProvider).setAssistantEnabled(on);
    state = AsyncData(_current.copyWith(enabled: on));
  }

  Future<void> setWakeByVoice(bool on) async {
    await ref.read(sessionStoreProvider).setAssistantWakeByVoice(on);
    state = AsyncData(_current.copyWith(wakeByVoice: on));
  }

  Future<void> setSpokenReplies(bool on) async {
    await ref.read(sessionStoreProvider).setAssistantSpokenReplies(on);
    state = AsyncData(_current.copyWith(spokenReplies: on));
  }
}

final assistantSettingsProvider =
    AsyncNotifierProvider<AssistantSettingsController, AssistantSettings>(AssistantSettingsController.new);

/// Whether the assistant is switched on; false while the setting is loading.
final assistantEnabledProvider = Provider<bool>(
  (ref) => ref.watch(assistantSettingsProvider.select((s) => s.valueOrNull?.enabled ?? false)),
);
