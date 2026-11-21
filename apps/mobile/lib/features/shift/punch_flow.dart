import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/hrms_repository.dart';
import '../../data/models.dart';
import '../../services/device_services.dart';
import '../../state/providers.dart';

/// Clocking in or out, from wherever the button is.
///
/// Home and Shift both call [PunchFlow.run]; it gathers whatever the
/// attendance policy asks for (a biometric check if the person switched that
/// on, a location, a selfie, a comment), sends the punch, and handles the
/// answers that need a follow-up: a punch outside the geo-fence can be sent
/// for approval with a reason, and one made without signal is kept on the
/// phone. The server decides every punch; nothing here is trusted by it.
abstract final class PunchFlow {
  /// Returns true when a punch was recorded (or queued for later).
  static Future<bool> run(BuildContext context, WidgetRef ref, {required bool isIn, String? comment}) async {
    final repo = ref.read(repositoryProvider);
    final verb = isIn ? 'clock in' : 'clock out';

    // The policy: use what is on screen, else ask.
    AttendanceToday? today = ref.read(attendanceTodayProvider).valueOrNull ?? ref.read(homeProvider).valueOrNull?.attendance;
    if (today == null) {
      try {
        today = await repo.attendanceToday();
      } on ApiException catch (e) {
        if (context.mounted) showBossToast(context, e.message, tone: ToastTone.error);
        return false;
      }
    }
    final policy = today.policy;
    if (!context.mounted) return false;

    if (!policy.allowed) {
      showBossToast(context, 'Your attendance policy does not allow clocking in from the phone.', tone: ToastTone.warning);
      return false;
    }

    // 1. Prove it is you, if you asked the app to check.
    final settings = ref.read(settingsProvider).valueOrNull;
    if (!repo.isDemo && (settings?.biometricConfirm ?? false)) {
      final ok = await ref.read(biometricServiceProvider).confirm('Confirm it is you to $verb');
      if (!ok) {
        if (context.mounted) showBossToast(context, 'Not confirmed, so nothing was recorded.', tone: ToastTone.warning);
        return false;
      }
    }
    if (!context.mounted) return false;

    // 2. Where you are, when the policy checks it.
    GeoFix? fix;
    if (policy.requireLocation) {
      final location = ref.read(locationServiceProvider);
      if (repo.isDemo) {
        fix = location.simulatedInside(policy.fences?.firstOrNull ?? const GeoFence(name: 'Workplace', lat: 0, lng: 0, radiusM: 100));
      } else {
        try {
          fix = await location.current();
        } on LocationFailure catch (f) {
          if (context.mounted) await _locationProblem(context, ref, f);
          return false;
        }
      }
    }
    if (!context.mounted) return false;

    // 3. A selfie, when the policy wants one.
    String? selfie;
    if (policy.requireSelfie && !repo.isDemo) {
      try {
        selfie = await ref.read(selfieServiceProvider).capture();
      } on PlatformException {
        if (context.mounted) {
          showBossToast(context, 'The camera is not available. Allow camera access in Settings to $verb.', tone: ToastTone.error);
        }
        return false;
      }
      if (selfie == null) {
        if (context.mounted) showBossToast(context, 'Your policy needs a selfie to $verb. Nothing was recorded.', tone: ToastTone.warning);
        return false;
      }
    }
    if (!context.mounted) return false;

    // 4. A comment, when the policy wants one.
    var note = comment;
    if (policy.requireComment && (note == null || note.trim().isEmpty)) {
      note = await _askText(
        context,
        title: isIn ? 'Clocking in' : 'Clocking out',
        message: 'Your attendance policy asks for a comment with each punch.',
        label: 'Comment',
        hint: 'Where are you working from?',
        action: isIn ? 'Clock in' : 'Clock out',
      );
      if (note == null) return false;
    }
    if (!context.mounted) return false;

    final request = PunchRequest(
      isIn: isIn,
      latitude: fix?.latitude,
      longitude: fix?.longitude,
      accuracyM: fix?.accuracyM,
      mocked: fix?.mocked ?? false,
      comment: note?.trim(),
      selfiePath: selfie,
    );
    return _send(context, ref, request);
  }

  static Future<bool> _send(BuildContext context, WidgetRef ref, PunchRequest request) async {
    final repo = ref.read(repositoryProvider);
    final PunchResult result;
    try {
      result = await repo.punch(request);
    } on ApiException catch (e) {
      if (context.mounted) showBossToast(context, e.message, tone: ToastTone.error);
      return false;
    }
    if (!context.mounted) return result.ok;

    if (result.ok) {
      HapticFeedback.heavyImpact();
      refreshAttendance(ref);
      showBossToast(context, result.message, tone: result.queuedOffline ? ToastTone.warning : ToastTone.success);
      return true;
    }

    // Refused by the geo-fence, but the policy lets it go to the manager.
    if (result.exceptionAllowed && !request.exception) {
      final reason = await _askText(
        context,
        title: 'Outside your workplace',
        message: '${result.message}\n\nYou can still send this punch to your manager for approval.',
        label: 'Reason',
        hint: 'Client visit, working from another office...',
        action: 'Send for approval',
      );
      if (reason == null || !context.mounted) return false;
      return _send(context, ref, request.asException(reason));
    }

    showBossToast(context, result.message, tone: ToastTone.error);
    return false;
  }

  static Future<void> _locationProblem(BuildContext context, WidgetRef ref, LocationFailure failure) {
    return showBossSheet<void>(
      context,
      title: 'Location needed',
      builder: (sheet) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const IconTile(icon: Icons.location_off_outlined, tone: BossTone.amber, size: 40, radius: 12, bordered: true),
              const SizedBox(width: 12),
              Expanded(child: Text(failure.message, style: BossText.bodyMd.copyWith(color: BossColors.textMuted))),
            ],
          ),
          const SizedBox(height: 20),
          if (failure.canOpenSettings) ...[
            BossButton(
              label: 'Open settings',
              icon: Icons.settings_outlined,
              onPressed: () {
                Navigator.of(sheet).pop();
                ref.read(locationServiceProvider).openSettings();
              },
            ),
            const SizedBox(height: 10),
          ],
          BossButton(label: 'Close', style: BossButtonStyle.glass, onPressed: () => Navigator.of(sheet).pop()),
        ],
      ),
    );
  }

  /// A sheet that asks for one line of text. Null when dismissed.
  static Future<String?> _askText(
    BuildContext context, {
    required String title,
    required String message,
    required String label,
    required String hint,
    required String action,
  }) {
    return showBossSheet<String>(
      context,
      title: title,
      builder: (sheet) => _TextPrompt(message: message, label: label, hint: hint, action: action),
    );
  }
}

class _TextPrompt extends StatefulWidget {
  const _TextPrompt({required this.message, required this.label, required this.hint, required this.action});

  final String message;
  final String label;
  final String hint;
  final String action;

  @override
  State<_TextPrompt> createState() => _TextPromptState();
}

class _TextPromptState extends State<_TextPrompt> {
  final _controller = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final text = _controller.text.trim();
    if (text.isEmpty) {
      setState(() => _error = 'Required');
      return;
    }
    Navigator.of(context).pop(text);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(widget.message, style: BossText.bodyMd.copyWith(color: BossColors.textMuted)),
        const SizedBox(height: 16),
        BossField(
          label: widget.label,
          controller: _controller,
          hint: widget.hint,
          autofocus: true,
          maxLines: 3,
          maxLength: 500,
          capitalization: TextCapitalization.sentences,
          error: _error,
          onChanged: (_) {
            if (_error != null) setState(() => _error = null);
          },
        ),
        const SizedBox(height: 20),
        BossButton(label: widget.action, icon: Icons.send_outlined, onPressed: _submit),
      ],
    );
  }
}
