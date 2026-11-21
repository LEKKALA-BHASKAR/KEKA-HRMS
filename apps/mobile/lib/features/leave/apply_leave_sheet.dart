import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/hrms_repository.dart';
import '../../data/models.dart';
import '../../state/providers.dart';

/// Opens the apply-for-leave sheet.
Future<void> showApplyLeaveSheet(BuildContext context) {
  return showBossSheet<void>(
    context,
    title: 'Apply for leave',
    subtitle: 'Checked against your balance and the leave rules as you go.',
    builder: (sheet) => const _ApplyForm(),
  );
}

class _ApplyForm extends ConsumerStatefulWidget {
  const _ApplyForm();

  @override
  ConsumerState<_ApplyForm> createState() => _ApplyFormState();
}

class _ApplyFormState extends ConsumerState<_ApplyForm> {
  String? _typeId;
  late DateTime _from = _nextWorkday();
  late DateTime _to = _from;
  DayPortion _fromPortion = DayPortion.full;
  DayPortion _toPortion = DayPortion.full;
  final _reason = TextEditingController();

  Timer? _debounce;
  int _checkSeq = 0;
  bool _checking = false;
  ActionResult? _check;
  bool _busy = false;
  String? _submitError;

  static DateTime _nextWorkday() {
    final n = DateTime.now();
    var d = DateTime(n.year, n.month, n.day).add(const Duration(days: 1));
    while (d.weekday >= DateTime.saturday) {
      d = d.add(const Duration(days: 1));
    }
    return d;
  }

  bool get _single => DateUtils.isSameDay(_from, _to);

  LeaveDraft? get _draft => _typeId == null
      ? null
      : LeaveDraft(
          leaveTypeId: _typeId!,
          from: _from,
          to: _to,
          fromPortion: _fromPortion,
          toPortion: _single ? _fromPortion : _toPortion,
          reason: _reason.text.trim(),
        );

  @override
  void dispose() {
    _debounce?.cancel();
    _reason.dispose();
    super.dispose();
  }

  /// Re-check after the person stops changing things for a moment.
  void _changed() {
    _debounce?.cancel();
    setState(() {
      _submitError = null;
      if (_draft != null) _checking = true;
    });
    if (_draft == null) return;
    _debounce = Timer(const Duration(milliseconds: 450), _runCheck);
  }

  Future<void> _runCheck() async {
    final draft = _draft;
    if (draft == null) return;
    final seq = ++_checkSeq;
    try {
      final r = await ref.read(repositoryProvider).previewLeave(draft);
      if (!mounted || seq != _checkSeq) return;
      setState(() {
        _check = r;
        _checking = false;
      });
    } on ApiException catch (e) {
      if (!mounted || seq != _checkSeq) return;
      setState(() {
        _check = ActionResult(ok: false, message: e.message);
        _checking = false;
      });
    }
  }

  Future<void> _submit() async {
    final draft = _draft;
    if (draft == null) return;
    _debounce?.cancel();
    setState(() {
      _busy = true;
      _submitError = null;
    });
    try {
      final r = await ref.read(repositoryProvider).applyLeave(draft);
      if (!mounted) return;
      if (r.ok) {
        refreshLeave(ref);
        Navigator.of(context).pop();
        showBossToast(context, r.message, tone: ToastTone.success);
      } else {
        setState(() => _check = r);
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _submitError = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pick({required bool from}) async {
    final now = DateTime.now();
    final d = await pickBossDate(
      context,
      initial: from ? _from : _to,
      first: from ? DateTime(now.year, now.month - 1, 1) : _from,
      last: DateTime(now.year + 1, 12, 31),
      helpText: from ? 'First day' : 'Last day',
    );
    if (d == null) return;
    if (from) {
      _from = d;
      if (_to.isBefore(d)) _to = d;
    } else {
      _to = d;
    }
    _changed();
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(leaveProvider);
    return AsyncBody<LeaveOverview>(
      value: async,
      onRetry: () => ref.invalidate(leaveProvider),
      loading: const Column(children: [Skeleton(height: 40), SizedBox(height: 12), Skeleton(height: 48), SizedBox(height: 12), Skeleton(height: 90)]),
      builder: (o) {
        final type = o.types.where((t) => t.id == _typeId).firstOrNull;
        final balance = type == null ? null : o.balances.where((b) => b.code == type.code).firstOrNull;
        final errors = _check?.errors ?? const <String, String>{};
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('LEAVE TYPE', style: BossText.caps(10)),
            const SizedBox(height: 8),
            if (o.types.isEmpty)
              Text('No leave types are available to you yet.', style: BossText.bodySm)
            else
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final t in o.types)
                    BossChoiceChip(
                      label: t.name,
                      selected: t.id == _typeId,
                      onTap: _busy
                          ? null
                          : () {
                              _typeId = t.id;
                              if (!t.allowHalfDay) _fromPortion = _toPortion = DayPortion.full;
                              _changed();
                            },
                    ),
                ],
              ),
            if (type != null) ...[
              const SizedBox(height: 8),
              Text(
                balance != null ? '${Fmt.dayCount(balance.available)} available' : (type.isPaid ? 'No balance limit shown' : 'Unpaid: these days are loss of pay'),
                style: BossText.mono(11, color: type.isPaid ? BossColors.cyanSoft : BossColors.amberSoft),
              ),
            ],
            if (errors['leaveTypeId'] != null) ...[const SizedBox(height: 6), Text(errors['leaveTypeId']!, style: BossText.body(12, color: BossColors.roseSoft))],
            const SizedBox(height: 18),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: BossPickerField(label: 'From', value: Fmt.dayShort(_from), icon: Icons.event_outlined, error: errors['fromDate'], onTap: _busy ? null : () => _pick(from: true))),
                const SizedBox(width: 12),
                Expanded(child: BossPickerField(label: 'To', value: Fmt.dayShort(_to), icon: Icons.event_outlined, error: errors['toDate'], onTap: _busy ? null : () => _pick(from: false))),
              ],
            ),
            if (type == null || type.allowHalfDay) ...[
              const SizedBox(height: 16),
              if (_single)
                _PortionRow(
                  label: 'Duration',
                  options: DayPortion.values,
                  value: _fromPortion,
                  onChanged: (p) {
                    _fromPortion = p;
                    _changed();
                  },
                )
              else ...[
                _PortionRow(
                  label: 'First day',
                  options: const [DayPortion.full, DayPortion.secondHalf],
                  value: _fromPortion == DayPortion.firstHalf ? DayPortion.full : _fromPortion,
                  onChanged: (p) {
                    _fromPortion = p;
                    _changed();
                  },
                ),
                const SizedBox(height: 12),
                _PortionRow(
                  label: 'Last day',
                  options: const [DayPortion.full, DayPortion.firstHalf],
                  value: _toPortion == DayPortion.secondHalf ? DayPortion.full : _toPortion,
                  onChanged: (p) {
                    _toPortion = p;
                    _changed();
                  },
                ),
              ],
            ],
            const SizedBox(height: 16),
            BossField(
              label: 'Reason',
              controller: _reason,
              hint: 'Optional unless your company asks for one',
              maxLines: 3,
              maxLength: 500,
              capitalization: TextCapitalization.sentences,
              enabled: !_busy,
              error: errors['reason'],
            ),
            if (_checking || _check != null || _submitError != null) ...[
              const SizedBox(height: 16),
              _CheckPanel(checking: _checking, result: _submitError != null ? ActionResult(ok: false, message: _submitError!) : _check),
            ],
            const SizedBox(height: 20),
            BossButton(
              label: 'Submit request',
              icon: Icons.send_outlined,
              loading: _busy,
              onPressed: _typeId == null || _busy || _checking ? null : _submit,
            ),
          ],
        );
      },
    );
  }
}

class _PortionRow extends StatelessWidget {
  const _PortionRow({required this.label, required this.options, required this.value, required this.onChanged});

  final String label;
  final List<DayPortion> options;
  final DayPortion value;
  final ValueChanged<DayPortion> onChanged;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label.toUpperCase(), style: BossText.caps(10)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final p in options) BossChoiceChip(label: p.label, selected: p == value, tone: BossTone.cyan, onTap: () => onChanged(p)),
          ],
        ),
      ],
    );
  }
}

class _CheckPanel extends StatelessWidget {
  const _CheckPanel({required this.checking, required this.result});

  final bool checking;
  final ActionResult? result;

  @override
  Widget build(BuildContext context) {
    final r = result;
    final tone = checking || r == null ? BossTone.neutral : (r.ok ? BossTone.mint : BossTone.amber);
    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tone.base.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tone.border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (checking)
            const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
          else
            Icon(r!.ok ? Icons.check_circle_outline : Icons.info_outline, size: 18, color: tone.soft),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              checking ? 'Checking against your balance and the rules…' : r!.message,
              style: BossText.body(13, color: checking ? BossColors.textDim : tone.soft, height: 1.4),
            ),
          ),
        ],
      ),
    );
  }
}
