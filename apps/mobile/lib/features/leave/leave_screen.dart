import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/hrms_repository.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import '../home/home_cards.dart' show balanceTones, parseHex;
import 'apply_leave_sheet.dart';

/// Leave balances and your leave requests.
class LeaveScreen extends ConsumerWidget {
  const LeaveScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(leaveProvider);
    return BossSubPage(
      title: 'Leave',
      action: BossIconButton(icon: Icons.add, tooltip: 'Apply for leave', size: 38, color: BossColors.cyanSoft, onPressed: () => showApplyLeaveSheet(context)),
      onRefresh: () async {
        ref.invalidate(leaveProvider);
        try {
          await ref.read(leaveProvider.future);
        } catch (_) {
          // Shown as the error state.
        }
      },
      children: [
        AsyncBody<LeaveOverview>(
          value: async,
          onRetry: () => ref.invalidate(leaveProvider),
          builder: (o) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _BalanceHero(balances: o.balances, total: o.totalAvailable),
              const SizedBox(height: 16),
              BossButton(label: 'Apply for leave', icon: Icons.event_available_outlined, onPressed: () => showApplyLeaveSheet(context)),
              const SizedBox(height: 24),
              const SectionHeader(title: 'Requests'),
              const SizedBox(height: 12),
              if (o.requests.isEmpty)
                const EmptyState(icon: Icons.event_note_outlined, tone: BossTone.violet, title: 'No leave requests yet', message: 'Requests you make appear here with their status.')
              else
                for (final r in o.requests) ...[_RequestCard(request: r), const SizedBox(height: 12)],
            ],
          ),
        ),
      ],
    );
  }
}

Color balanceColor(List<LeaveBalance> b, int i) => parseHex(b[i].colorHex) ?? balanceTones[i % balanceTones.length].soft;

class _BalanceHero extends StatelessWidget {
  const _BalanceHero({required this.balances, required this.total});

  final List<LeaveBalance> balances;
  final double total;

  @override
  Widget build(BuildContext context) {
    final grand = balances.fold<double>(0, (s, b) => s + b.total);
    return GlassCard(
      radius: 24,
      padding: const EdgeInsets.all(20),
      glows: const [
        GlowSpot(Alignment.topRight, BossColors.violet, opacity: 0.26),
        GlowSpot(Alignment.bottomLeft, BossColors.cyan, opacity: 0.14),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('AVAILABLE', style: BossText.caps(10.5, color: BossColors.violetSoft)),
          const SizedBox(height: 4),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(Fmt.days(total), style: BossText.sora(36, weight: FontWeight.w800)),
              const SizedBox(width: 8),
              Text('DAYS', style: BossText.mono(13, color: BossColors.violetSoft)),
            ],
          ),
          const SizedBox(height: 12),
          NeonBar(height: 8, segments: [
            for (var i = 0; i < balances.length; i++) NeonSegment(grand <= 0 ? 0 : balances[i].available / grand, color: balanceColor(balances, i)),
          ]),
          if (balances.isEmpty) ...[
            const SizedBox(height: 12),
            Text('No leave types are assigned to you yet. HR sets these up in your leave plan.', style: BossText.bodySm),
          ],
          for (var i = 0; i < balances.length; i++) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                Container(width: 8, height: 8, decoration: BoxDecoration(color: balanceColor(balances, i), shape: BoxShape.circle)),
                const SizedBox(width: 10),
                Expanded(child: Text(balances[i].name, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(14, weight: FontWeight.w600, color: BossColors.text))),
                Text('${Fmt.days(balances[i].available)} of ${Fmt.days(balances[i].total)}', style: BossText.mono(12, color: BossColors.textMuted)),
              ],
            ),
            const SizedBox(height: 6),
            NeonBar(height: 4, segments: [NeonSegment(balances[i].fraction, color: balanceColor(balances, i))]),
          ],
        ],
      ),
    );
  }
}

class _RequestCard extends ConsumerStatefulWidget {
  const _RequestCard({required this.request});

  final LeaveRequestItem request;

  @override
  ConsumerState<_RequestCard> createState() => _RequestCardState();
}

class _RequestCardState extends ConsumerState<_RequestCard> {
  bool _busy = false;

  Future<void> _withdraw() async {
    final ok = await confirmBoss(
      context,
      title: 'Withdraw this request?',
      message: '${widget.request.typeName}, ${Fmt.dateRange(widget.request.from, widget.request.to)}. Your approver is told it was withdrawn.',
      confirmLabel: 'Withdraw',
      destructive: true,
    );
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      final r = await ref.read(repositoryProvider).cancelLeave(widget.request.id);
      if (!mounted) return;
      showBossToast(context, r.message, tone: r.ok ? ToastTone.success : ToastTone.error);
      if (r.ok) refreshLeave(ref);
    } on ApiException catch (e) {
      if (mounted) showBossToast(context, e.message, tone: ToastTone.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final r = widget.request;
    final (BossTone tone, bool pulse) = switch (r.status) {
      'PENDING' => (BossTone.amber, true),
      'APPROVED' => (BossTone.mint, false),
      'REJECTED' => (BossTone.rose, false),
      _ => (BossTone.neutral, false),
    };
    return GlassCard(
      edge: tone.base,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: Text(r.typeName, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.cardTitle)),
              const SizedBox(width: 8),
              BossChip(label: r.status.toLowerCase(), tone: tone, pulse: pulse, dot: !pulse),
            ],
          ),
          const SizedBox(height: 6),
          Text('${Fmt.dateRange(r.from, r.to)} · ${Fmt.dayCount(r.days)}', style: BossText.mono(12, color: BossColors.textMuted)),
          if (r.reason != null) ...[
            const SizedBox(height: 6),
            Text(r.reason!, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.bodySm),
          ],
          if (r.canCancel) ...[
            const SizedBox(height: 6),
            Align(
              alignment: Alignment.centerRight,
              child: _busy
                  ? const Padding(padding: EdgeInsets.all(8), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
                  : LinkAction(label: 'Withdraw', icon: Icons.undo_rounded, color: BossColors.roseSoft, onTap: _withdraw),
            ),
          ],
        ],
      ),
    );
  }
}
