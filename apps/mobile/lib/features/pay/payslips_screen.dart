import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import 'payslip_detail_screen.dart';

/// Released payslips, newest first.
class PayslipsScreen extends ConsumerWidget {
  const PayslipsScreen({super.key});

  void _open(BuildContext context, PayslipSummary s) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PayslipDetailScreen(id: s.id, summary: s)));

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(payslipsProvider);
    return BossSubPage(
      title: 'Payslips',
      onRefresh: () async {
        ref.invalidate(payslipsProvider);
        try {
          await ref.read(payslipsProvider.future);
        } catch (_) {
          // Shown as the error state.
        }
      },
      children: [
        AsyncBody<PayslipList>(
          value: async,
          onRetry: () => ref.invalidate(payslipsProvider),
          builder: (list) {
            if (list.hidden) {
              return const EmptyState(
                icon: Icons.lock_outline,
                tone: BossTone.amber,
                title: 'Pay details are switched off',
                message: 'Your company has turned off pay in self-service. Ask HR for your payslip.',
              );
            }
            if (list.items.isEmpty) {
              return const EmptyState(icon: Icons.receipt_long_outlined, tone: BossTone.mint, title: 'No payslips yet', message: 'They appear here after payroll is released.');
            }
            final latest = list.items.first;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _LatestCard(slip: latest, onOpen: () => _open(context, latest)),
                if (list.items.length > 1) ...[
                  const SizedBox(height: 24),
                  const SectionHeader(title: 'History'),
                  const SizedBox(height: 12),
                  GlassCard(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                    child: Column(
                      children: [
                        for (var i = 1; i < list.items.length; i++) ...[
                          if (i > 1) const Divider(),
                          _HistoryRow(slip: list.items[i], onTap: () => _open(context, list.items[i])),
                        ],
                      ],
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ],
    );
  }
}

class _LatestCard extends StatelessWidget {
  const _LatestCard({required this.slip, required this.onOpen});

  final PayslipSummary slip;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final gross = slip.gross;
    final ded = slip.deductions;
    return GlassCard(
      radius: 24,
      padding: const EdgeInsets.all(20),
      glows: const [
        GlowSpot(Alignment.topRight, BossColors.mint, opacity: 0.2),
        GlowSpot(Alignment.bottomLeft, BossColors.violet, opacity: 0.14),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: Text('LATEST · ${slip.label.toUpperCase()}', maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.caps(10.5, color: BossColors.mintBright))),
              const IconTile(icon: Icons.account_balance_outlined, tone: BossTone.mint),
            ],
          ),
          const SizedBox(height: 8),
          Text('NET TAKE-HOME', style: BossText.caps(9.5)),
          const SizedBox(height: 2),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(Fmt.inr(slip.netPay), style: BossText.sora(32, weight: FontWeight.w800)),
          ),
          if (gross != null && ded != null) ...[
            const SizedBox(height: 4),
            Text('Gross ${Fmt.inr(gross)} · Deductions ${Fmt.inr(ded)}', style: BossText.mono(11, color: BossColors.textMuted)),
            const SizedBox(height: 12),
            NeonBar(height: 6, segments: [
              NeonSegment(gross <= 0 ? 0 : slip.netPay / gross, gradient: const LinearGradient(colors: [BossColors.violet, BossColors.cyanBright])),
              NeonSegment(gross <= 0 ? 0 : ded / gross, color: BossColors.roseSoft),
            ]),
          ],
          if (slip.releasedAt != null) ...[
            const SizedBox(height: 10),
            Text('Released ${Fmt.date(slip.releasedAt!)}', style: BossText.mono(10.5)),
          ],
          const SizedBox(height: 16),
          BossButton(label: 'View breakdown', icon: Icons.receipt_long_outlined, style: BossButtonStyle.solid, tone: BossTone.mint, height: 44, onPressed: onOpen),
        ],
      ),
    );
  }
}

class _HistoryRow extends StatelessWidget {
  const _HistoryRow({required this.slip, required this.onTap});

  final PayslipSummary slip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      scale: 0.985,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Row(
          children: [
            const IconTile(icon: Icons.receipt_outlined, tone: BossTone.mint, size: 36, radius: 10, bordered: true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(slip.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.cardTitle),
                  if (slip.releasedAt != null) Text('Released ${Fmt.dayMonth(slip.releasedAt!)}', style: BossText.mono(10.5)),
                ],
              ),
            ),
            Text(Fmt.inr(slip.netPay), style: BossText.mono(13, weight: FontWeight.w700, color: BossColors.text)),
            const SizedBox(width: 4),
            const Icon(Icons.chevron_right_rounded, size: 20, color: BossColors.textFaint),
          ],
        ),
      ),
    );
  }
}
