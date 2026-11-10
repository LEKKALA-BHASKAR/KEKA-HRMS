import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';

/// The holiday calendar that applies to you, a year at a time.
class HolidaysScreen extends ConsumerStatefulWidget {
  const HolidaysScreen({super.key});

  @override
  ConsumerState<HolidaysScreen> createState() => _HolidaysScreenState();
}

class _HolidaysScreenState extends ConsumerState<HolidaysScreen> {
  final int _thisYear = DateTime.now().year;
  late int _year = _thisYear;

  static const _months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  static const _weekdays = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(holidaysProvider(_year));
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    return BossSubPage(
      title: 'Holidays',
      subtitle: '$_year',
      onRefresh: () async {
        ref.invalidate(holidaysProvider(_year));
        try {
          await ref.read(holidaysProvider(_year).future);
        } catch (_) {
          // Shown as the error state.
        }
      },
      children: [
        Row(
          children: [
            BossIconButton(icon: Icons.chevron_left, size: 38, tooltip: 'Previous year', onPressed: _year > _thisYear - 1 ? () => setState(() => _year--) : null),
            Expanded(child: Center(child: Text('$_year', style: BossText.sora(22, weight: FontWeight.w800)))),
            BossIconButton(icon: Icons.chevron_right, size: 38, tooltip: 'Next year', onPressed: _year < _thisYear + 1 ? () => setState(() => _year++) : null),
          ],
        ),
        AsyncBody<List<Holiday>>(
          value: async,
          onRetry: () => ref.invalidate(holidaysProvider(_year)),
          builder: (list) {
            if (list.isEmpty) {
              return EmptyState(icon: Icons.event_busy_outlined, tone: BossTone.amber, title: 'No holidays on your calendar for $_year');
            }
            final sorted = [...list]..sort((a, b) => a.date.compareTo(b.date));
            final upcoming = sorted.where((h) => !h.date.isBefore(today)).toList();
            final next = upcoming.isEmpty ? null : upcoming.first;
            final children = <Widget>[
              Text('${sorted.length} holidays · ${upcoming.length} still to come', style: BossText.mono(12, color: BossColors.textMuted)),
              const SizedBox(height: 16),
            ];
            int? month;
            for (final h in sorted) {
              if (h.date.month != month) {
                month = h.date.month;
                children.add(Padding(
                  padding: const EdgeInsets.only(left: 4, top: 6, bottom: 8),
                  child: Text(_months[month - 1].toUpperCase(), style: BossText.caps(10.5, color: BossColors.violetSoft)),
                ));
              }
              final past = h.date.isBefore(today);
              final days = h.date.difference(today).inDays;
              final isNext = identical(h, next);
              children.add(Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Opacity(
                  opacity: past ? 0.55 : 1,
                  child: GlassCard(
                    padding: const EdgeInsets.all(12),
                    borderColor: isNext ? BossColors.amber.withValues(alpha: 0.55) : null,
                    glows: isNext ? const [GlowSpot(Alignment.centerLeft, BossColors.amber, opacity: 0.18, size: 160)] : const [],
                    child: Row(
                      children: [
                        Container(
                          width: 52,
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          decoration: BoxDecoration(
                            color: BossColors.well,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: isNext ? BossTone.amber.border : BossColors.stroke),
                          ),
                          child: Column(
                            children: [
                              Text('${h.date.day}', style: BossText.sora(20, weight: FontWeight.w800, color: isNext ? BossColors.amberSoft : BossColors.text)),
                              Text(_weekdays[h.date.weekday - 1], style: BossText.caps(9)),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(h.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.cardTitle),
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  Text(Fmt.date(h.date), style: BossText.mono(11)),
                                  if (h.optional) ...[const SizedBox(width: 8), const BossChip(label: 'Optional', tone: BossTone.violet, dense: true)],
                                ],
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        if (past)
                          const Icon(Icons.check_rounded, size: 18, color: BossColors.textDim)
                        else
                          Text(Fmt.inDays(days), style: BossText.mono(11, color: isNext ? BossColors.amberSoft : BossColors.cyanSoft, weight: FontWeight.w600)),
                      ],
                    ),
                  ),
                ),
              ));
            }
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children);
          },
        ),
      ],
    );
  }
}
