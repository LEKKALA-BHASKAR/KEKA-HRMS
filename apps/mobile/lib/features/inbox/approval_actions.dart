import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/hrms_repository.dart';
import '../../data/models.dart';
import '../../state/providers.dart';

/// Approving and rejecting requests, shared by Home's one-tap card and the
/// Inbox so the same checks run wherever the button is pressed:
///
/// * a rejection always asks for a reason (the server requires one),
/// * approving several at once asks first,
/// * and when the person has switched on biometric confirmation, a bulk
///   decision asks for it.
///
/// Returns true when at least one request was decided.
Future<bool> decideApprovals(
  BuildContext context,
  WidgetRef ref,
  List<ApprovalItem> items, {
  required bool approve,
}) async {
  if (items.isEmpty) return false;
  final repo = ref.read(repositoryProvider);
  final many = items.length > 1;
  String? note;

  if (!approve) {
    note = await showBossSheet<String>(
      context,
      title: many ? 'Reject ${items.length} requests' : 'Reject request',
      subtitle: many ? null : '${items.first.employee.name} · ${items.first.title}',
      builder: (_) => const _RejectReason(),
    );
    if (note == null) return false;
  } else if (many) {
    final ok = await confirmBoss(
      context,
      title: 'Approve ${items.length} requests?',
      message: 'Each request is checked on its own. Any that cannot be approved will be left in your inbox with the reason.',
      confirmLabel: 'Approve all',
    );
    if (!ok) return false;
  }
  if (!context.mounted) return false;

  if (many && !repo.isDemo && (ref.read(settingsProvider).valueOrNull?.biometricConfirm ?? false)) {
    final ok = await ref.read(biometricServiceProvider).confirm('Confirm it is you to decide ${items.length} requests');
    if (!ok) {
      if (context.mounted) showBossToast(context, 'Not confirmed, so nothing was decided.', tone: ToastTone.warning);
      return false;
    }
  }

  final ActionResult result;
  try {
    result = await repo.decide(items, approve: approve, note: note);
  } on ApiException catch (e) {
    if (context.mounted) showBossToast(context, e.message, tone: ToastTone.error);
    return false;
  }
  // Refresh either way: a refusal usually means the list on screen is stale.
  refreshApprovals(ref);
  if (!context.mounted) return result.ok;
  if (result.ok) HapticFeedback.mediumImpact();
  showBossToast(context, result.message, tone: result.ok ? ToastTone.success : ToastTone.error);
  return result.ok;
}

class _RejectReason extends StatefulWidget {
  const _RejectReason();

  @override
  State<_RejectReason> createState() => _RejectReasonState();
}

class _RejectReasonState extends State<_RejectReason> {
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
      setState(() => _error = 'Give a reason when rejecting');
      return;
    }
    Navigator.of(context).pop(text);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'The employee sees this reason with the decision.',
          style: BossText.bodyMd.copyWith(color: BossColors.textMuted),
        ),
        const SizedBox(height: 16),
        BossField(
          label: 'Reason',
          controller: _controller,
          hint: 'Why is this being rejected?',
          autofocus: true,
          maxLines: 3,
          maxLength: 1000,
          capitalization: TextCapitalization.sentences,
          error: _error,
          onChanged: (_) {
            if (_error != null) setState(() => _error = null);
          },
        ),
        const SizedBox(height: 20),
        BossButton(
          label: 'Reject',
          icon: Icons.close_rounded,
          style: BossButtonStyle.solid,
          tone: BossTone.rose,
          onPressed: _submit,
        ),
      ],
    );
  }
}
