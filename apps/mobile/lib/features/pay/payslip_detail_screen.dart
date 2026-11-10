import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';

/// One payslip: take-home, gross against deductions, and every line.
class PayslipDetailScreen extends ConsumerWidget {
  const PayslipDetailScreen({super.key, required this.id, this.summary});

  final String id;

  /// What the list already knows, for the title while the detail loads.
  final PayslipSummary? summary;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(payslipProvider(id));
    final label = async.valueOrNull?.summary.label ?? summary?.label ?? 'Payslip';
    return BossSubPage(
      title: label,
      subtitle: 'Payslip',
      onRefresh: () async {
        ref.invalidate(payslipProvider(id));
        try {
          await ref.read(payslipProvider(id).future);
        } catch (_) {
          // Shown as the error state.
        }
      },
      children: [
        AsyncBody<PayslipDetail>(
          value: async,
          onRetry: () => ref.invalidate(payslipProvider(id)),
          builder: (d) {
            final earned = d.earnings.fold<double>(0, (s, l) => s + l.amount);
            final deducted = d.deductions.fold<double>(0, (s, l) => s + l.amount);
            final gross = d.summary.gross ?? earned;
            final ded = d.summary.deductions ?? deducted;
            final pct = gross <= 0 ? null : (d.summary.netPay / gross * 100);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                GlassCard(
                  radius: 24,
                  padding: const EdgeInsets.all(20),
                  glows: const [GlowSpot(Alignment.topRight, BossColors.cyan, opacity: 0.16), GlowSpot(Alignment.bottomLeft, BossColors.violet, opacity: 0.18)],
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text('NET TAKE-HOME', style: BossText.caps(10.5)),
                      const SizedBox(height: 4),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(Fmt.inr(d.summary.netPay), style: BossText.sora(32, weight: FontWeight.w800, color: BossColors.lilac)),
                      ),
                      const SizedBox(height: 16),
                      Row(
                        children: [
                          Expanded(child: _Panel(label: 'Gross', value: Fmt.inr(gross), color: BossColors.text)),
                          const SizedBox(width: 12),
                          Expanded(child: _Panel(label: 'Deductions', value: '−${Fmt.inr(ded)}', color: BossColors.roseSoft)),
                        ],
                      ),
                      if (pct != null) ...[
                        const SizedBox(height: 16),
                        Row(
                          children: [
                            Text('COMPOSITION', style: BossText.caps(9.5)),
                            const Spacer(),
                            Text('${pct.toStringAsFixed(1)}% take-home', style: BossText.caps(9.5, color: BossColors.cyanSoft)),
                          ],
                        ),
                        const SizedBox(height: 8),
                        NeonBar(height: 6, segments: [
                          NeonSegment(pct / 100, gradient: const LinearGradient(colors: [BossColors.violet, BossColors.cyanBright])),
                          NeonSegment(gross <= 0 ? 0 : ded / gross, color: BossColors.roseSoft),
                        ]),
                      ],
                      if (d.paidDays != null || (d.lopDays ?? 0) > 0) ...[
                        const SizedBox(height: 14),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            if (d.paidDays != null) FactPill(label: 'Paid days ${Fmt.days(d.paidDays!)}', icon: Icons.event_available_outlined, tone: BossTone.mint),
                            if ((d.lopDays ?? 0) > 0) FactPill(label: 'Loss of pay ${Fmt.days(d.lopDays!)}', icon: Icons.event_busy_outlined, tone: BossTone.rose),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                _Lines(title: 'Earnings', tone: BossTone.mint, lines: d.earnings, total: earned),
                const SizedBox(height: 16),
                _Lines(title: 'Deductions', tone: BossTone.rose, lines: d.deductions, total: deducted),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({required this.label, required this.value, required this.color});

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: BossColors.surfaceLow, borderRadius: BorderRadius.circular(12), border: Border.all(color: BossColors.stroke)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.toUpperCase(), style: BossText.caps(9.5)),
          const SizedBox(height: 4),
          FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: BossText.sora(16, weight: FontWeight.w700, color: color))),
        ],
      ),
    );
  }
}

class _Lines extends StatelessWidget {
  const _Lines({required this.title, required this.tone, required this.lines, required this.total});

  final String title;
  final BossTone tone;
  final List<PayLine> lines;
  final double total;

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(width: 8, height: 8, decoration: BoxDecoration(color: tone.soft, shape: BoxShape.circle)),
              const SizedBox(width: 8),
              Text(title, style: BossText.cardTitle),
            ],
          ),
          const SizedBox(height: 10),
          if (lines.isEmpty) Text('None this month.', style: BossText.bodySm),
          for (final l in lines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(
                children: [
                  Expanded(child: Text(l.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(13, color: BossColors.textMuted))),
                  const SizedBox(width: 12),
                  Text(Fmt.inr(l.amount), style: BossText.mono(12.5, color: BossColors.textSoft)),
                ],
              ),
            ),
          const SizedBox(height: 6),
          const Divider(),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: Text('TOTAL', style: BossText.caps(10, color: tone.soft))),
              Text(Fmt.inr(total), style: BossText.mono(13.5, weight: FontWeight.w700, color: tone.soft)),
            ],
          ),
        ],
      ),
    );
  }
}
