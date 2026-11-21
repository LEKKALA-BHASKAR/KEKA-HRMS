import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import 'approval_actions.dart';

/// The groups the filter chips offer, by request category.
enum _Group {
  all('All', {}),
  leave('Leave', {'leave', 'compoff', 'encashment'}),
  wfh('WFH / On duty', {'wfh-od'}),
  regularization('Regularization', {'regularization', 'remote'}),
  overtime('Overtime & shift', {'overtime', 'shift'});

  const _Group(this.label, this.categories);
  final String label;
  final Set<String> categories;

  bool has(ApprovalItem i) => this == _Group.all || categories.contains(i.category);
}

/// The colour and icon a request is drawn with.
(BossTone, IconData) kindOf(ApprovalItem i) {
  final title = i.title.toLowerCase();
  if (i.urgent) {
    return (BossTone.rose, title.contains('medical') || title.contains('sick') ? Icons.local_hospital_outlined : Icons.event_available_outlined);
  }
  return switch (i.category) {
    'leave' => (BossTone.violet, title.contains('medical') || title.contains('sick') ? Icons.local_hospital_outlined : Icons.event_available_outlined),
    'compoff' || 'encashment' => (BossTone.violet, Icons.more_time),
    'wfh-od' => (BossTone.cyan, Icons.home_work_outlined),
    'regularization' || 'remote' => (BossTone.amber, Icons.schedule),
    _ => (BossTone.mint, Icons.more_time),
  };
}

class InboxScreen extends ConsumerStatefulWidget {
  const InboxScreen({super.key});

  @override
  ConsumerState<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends ConsumerState<InboxScreen> {
  _Group _group = _Group.all;
  final Set<String> _selected = {};

  /// The key of the card whose decision is running, or 'bulk'.
  String? _busy;
  bool? _busyApprove;

  Future<void> _decide(List<ApprovalItem> items, {required bool approve, required String busyKey}) async {
    if (_busy != null) return;
    setState(() {
      _busy = busyKey;
      _busyApprove = approve;
    });
    try {
      final done = await decideApprovals(context, ref, items, approve: approve);
      if (done && mounted) setState(() => _selected.removeAll(items.map((i) => i.key)));
    } finally {
      if (mounted) {
        setState(() {
          _busy = null;
          _busyApprove = null;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(approvalsProvider);
    final me = ref.watch(meProvider);
    return BossPage(
      gap: 14,
      onRefresh: () async {
        ref.invalidate(approvalsProvider);
        try {
          await ref.read(approvalsProvider.future);
        } catch (_) {
          // Shown as the error state.
        }
      },
      children: [
        AsyncBody<List<ApprovalItem>>(
          value: async,
          onRetry: () => ref.invalidate(approvalsProvider),
          builder: (all) {
            // Forget selections and filters that no longer match anything.
            _selected.retainAll(all.map((i) => i.key));
            if (!all.any(_group.has)) _group = _Group.all;
            final shown = all.where(_group.has).toList();
            final decidable = shown.where((i) => i.canDecide).toList();
            final picked = all.where((i) => _selected.contains(i.key)).toList();

            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _Summary(
                  total: all.length,
                  allSelected: decidable.isNotEmpty && decidable.every((i) => _selected.contains(i.key)),
                  selectable: decidable.length,
                  picked: picked.length,
                  busy: _busy == 'bulk' ? _busyApprove : null,
                  onSelectAll: decidable.isEmpty || _busy != null
                      ? null
                      : (v) => setState(() => v ? _selected.addAll(decidable.map((i) => i.key)) : _selected.removeAll(decidable.map((i) => i.key))),
                  onApprove: picked.isEmpty || _busy != null ? null : () => _decide(picked, approve: true, busyKey: 'bulk'),
                  onReject: picked.isEmpty || _busy != null ? null : () => _decide(picked, approve: false, busyKey: 'bulk'),
                ),
                if (all.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    clipBehavior: Clip.none,
                    child: Row(
                      children: [
                        for (final g in _Group.values)
                          if (g == _Group.all || all.any(g.has)) ...[
                            BossChoiceChip(
                              label: g.label,
                              count: all.where(g.has).length,
                              selected: g == _group,
                              tone: BossTone.cyan,
                              onTap: () => setState(() => _group = g),
                            ),
                            const SizedBox(width: 8),
                          ],
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                if (all.isEmpty)
                  EmptyState(
                    icon: Icons.task_alt,
                    tone: BossTone.mint,
                    title: "You're all caught up",
                    message: me.can.approvesAnything
                        ? 'Leave and attendance requests from your team will appear here.'
                        : "You don't approve requests for anyone yet. When you do, they will appear here.",
                  )
                else
                  for (final item in shown) ...[
                    _ApprovalCard(
                      item: item,
                      selected: _selected.contains(item.key),
                      onSelect: item.canDecide && _busy == null
                          ? (v) => setState(() => v ? _selected.add(item.key) : _selected.remove(item.key))
                          : null,
                      busy: _busy == item.key ? _busyApprove : null,
                      locked: _busy != null,
                      onApprove: () => _decide([item], approve: true, busyKey: item.key),
                      onReject: () => _decide([item], approve: false, busyKey: item.key),
                    ),
                    const SizedBox(height: 14),
                  ],
                const SizedBox(height: 6),
                GlassCard(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  child: Row(
                    children: [
                      const Icon(Icons.verified_user_outlined, size: 18, color: BossColors.cyanSoft),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'Every decision is recorded in the audit log with your name and the time.',
                          style: BossText.body(12, color: BossColors.textDim, height: 1.4),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({
    required this.total,
    required this.allSelected,
    required this.selectable,
    required this.picked,
    required this.busy,
    required this.onSelectAll,
    required this.onApprove,
    required this.onReject,
  });

  final int total;
  final bool allSelected;
  final int selectable;
  final int picked;

  /// Non-null while a bulk decision runs: true approving, false rejecting.
  final bool? busy;
  final ValueChanged<bool>? onSelectAll;
  final VoidCallback? onApprove;
  final VoidCallback? onReject;

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      glows: const [GlowSpot(Alignment.topRight, BossColors.cyan, opacity: 0.16)],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const PulseDot(color: BossColors.cyanBright, size: 8),
              const SizedBox(width: 8),
              Expanded(child: Text('APPROVALS', style: BossText.caps(11, color: BossColors.cyanSoft))),
              total > 0 ? BossChip(label: '$total pending', tone: BossTone.amber) : const BossChip(label: 'All clear', tone: BossTone.mint, dot: true),
            ],
          ),
          if (total > 0) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Transform.translate(
                  offset: const Offset(-10, 0),
                  child: BossCheckbox(value: allSelected, onChanged: onSelectAll, label: 'Select all'),
                ),
                Expanded(
                  child: Transform.translate(
                    offset: const Offset(-10, 0),
                    child: Text('Select all ($selectable)', maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(13, color: BossColors.textMuted)),
                  ),
                ),
                BossIconButton(icon: Icons.close_rounded, size: 40, tooltip: 'Reject selected', color: BossColors.roseSoft, onPressed: onReject),
                const SizedBox(width: 8),
                BossButton(
                  label: picked == 0 ? 'Approve' : 'Approve ($picked)',
                  icon: Icons.done_all_rounded,
                  style: BossButtonStyle.solid,
                  tone: BossTone.cyan,
                  height: 40,
                  expand: false,
                  loading: busy == true,
                  onPressed: onApprove,
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _ApprovalCard extends StatelessWidget {
  const _ApprovalCard({
    required this.item,
    required this.selected,
    required this.onSelect,
    required this.busy,
    required this.locked,
    required this.onApprove,
    required this.onReject,
  });

  final ApprovalItem item;
  final bool selected;
  final ValueChanged<bool>? onSelect;

  /// Non-null while this card's decision runs: true approving, false rejecting.
  final bool? busy;

  /// Some decision is running; buttons are held.
  final bool locked;
  final VoidCallback onApprove;
  final VoidCallback onReject;

  @override
  Widget build(BuildContext context) {
    final (tone, icon) = kindOf(item);
    final can = item.canDecide && !locked;
    return GlassCard(
      edge: tone.base,
      borderColor: selected ? BossColors.violet.withValues(alpha: 0.5) : null,
      padding: const EdgeInsets.fromLTRB(10, 12, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              BossCheckbox(value: selected, onChanged: onSelect, label: 'Select ${item.employee.name}'),
              BossAvatar(name: item.employee.name, photoUrl: item.employee.photoUrl, size: 40),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(item.employee.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.sora(14, weight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    Text(
                      [item.employee.number, item.employee.title].whereType<String>().join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: BossText.mono(11, color: BossColors.textDim),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 110),
                child: BossChip(label: item.urgent ? 'Urgent' : item.categoryLabel, tone: tone, dense: true),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(left: 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: BossColors.well,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: BossColors.stroke),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(icon, size: 18, color: tone.soft),
                          const SizedBox(width: 8),
                          Expanded(child: Text(item.title, style: BossText.body(14, weight: FontWeight.w600, color: BossColors.text))),
                          if (item.dates != null) ...[
                            const SizedBox(width: 8),
                            Flexible(
                              child: Text(item.dates!, maxLines: 2, textAlign: TextAlign.right, style: BossText.mono(12, color: tone.soft, weight: FontWeight.w600)),
                            ),
                          ],
                        ],
                      ),
                      if (item.details.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [for (final d in item.details) FactPill(label: '${d.label}: ${d.value}')],
                        ),
                      ],
                    ],
                  ),
                ),
                if (item.note != null) ...[
                  const SizedBox(height: 10),
                  Text(item.note!, maxLines: 4, overflow: TextOverflow.ellipsis, style: BossText.body(13, color: BossColors.textMuted, height: 1.45)),
                ],
                if (item.requestedOn != null) ...[
                  const SizedBox(height: 6),
                  Text('Requested ${Fmt.ago(item.requestedOn!)}', style: BossText.mono(10, color: BossColors.textFaint)),
                ],
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: BossButton(
                        label: 'Reject',
                        icon: Icons.close_rounded,
                        style: BossButtonStyle.glass,
                        tone: BossTone.rose,
                        height: 42,
                        loading: busy == false,
                        onPressed: can ? onReject : null,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: BossButton(
                        label: 'Approve',
                        icon: Icons.check_circle_outline,
                        style: BossButtonStyle.solid,
                        tone: item.isLeave ? BossTone.mint : BossTone.cyan,
                        height: 42,
                        loading: busy == true,
                        onPressed: can ? onApprove : null,
                      ),
                    ),
                  ],
                ),
                if (!item.canDecide) ...[
                  const SizedBox(height: 8),
                  Text('Waiting on an earlier approver', style: BossText.mono(10, color: BossColors.textDim)),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
