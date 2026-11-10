import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import 'attendance_request_sheet.dart';
import 'month_card.dart';
import 'punch_card.dart';

/// The Shift tab: where you are, the punch dial, your shift, the month,
/// today's punches and anything that needs fixing.
class ShiftScreen extends ConsumerWidget {
  const ShiftScreen({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    try {
      await ref.read(repositoryProvider).syncOfflinePunches();
    } catch (_) {
      // Still offline.
    }
    refreshAttendance(ref);
    try {
      await ref.read(attendanceTodayProvider.future);
    } catch (_) {
      // Shown as the error state.
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final today = ref.watch(attendanceTodayProvider);
    final now = DateTime.now();
    final month = ref.watch(attendanceMonthProvider((year: now.year, month: now.month))).valueOrNull;
    return BossPage(
      onRefresh: () => _refresh(ref),
      children: [
        AsyncBody<AttendanceToday>(
          value: today,
          onRetry: () => ref.invalidate(attendanceTodayProvider),
          builder: (t) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              LocationCard(policy: t.policy),
              const SizedBox(height: 16),
              PunchCard(today: t),
              if (t.shift != null) ...[
                const SizedBox(height: 16),
                _ShiftCard(shift: t.shift!),
              ],
              const SizedBox(height: 16),
              const MonthCard(),
              const SizedBox(height: 16),
              _TodayCard(today: t),
              ..._attention(context, month),
              const SizedBox(height: 20),
              BossButton(
                label: 'Request regularization or WFH',
                icon: Icons.swap_horiz_rounded,
                onPressed: () => showAttendanceRequestSheet(context),
              ),
            ],
          ),
        ),
      ],
    );
  }

  List<Widget> _attention(BuildContext context, AttendanceMonth? month) {
    if (month == null) return const [];
    final days = month.days.where((d) => !d.isToday && !d.isFuture && (d.missingOut || d.warn)).toList().reversed.take(3).toList();
    if (days.isEmpty) return const [];
    return [
      const SizedBox(height: 24),
      const SectionHeader(title: 'Needs attention', badge: 'FIX', badgeTone: BossTone.amber),
      const SizedBox(height: 12),
      for (final d in days) ...[
        GlassCard(
          edge: BossColors.amber,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(Icons.warning_amber_rounded, size: 18, color: BossColors.amberSoft),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(d.missingOut ? 'Missing clock-out' : 'Needs a look', style: BossText.cardTitle),
                  ),
                  Text(Fmt.dayShort(d.date).toUpperCase(), style: BossText.caps(10, color: BossColors.amberSoft)),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                [
                  if (d.firstInMinute != null) 'Clock-in recorded at ${Fmt.minuteOfDay(d.firstInMinute!)}.',
                  d.message ?? (d.missingOut ? 'No clock-out was recorded for this day.' : ''),
                ].where((s) => s.isNotEmpty).join(' '),
                style: BossText.body(13, color: BossColors.textMuted, height: 1.4),
              ),
              const SizedBox(height: 12),
              Align(
                alignment: Alignment.centerRight,
                child: BossButton(
                  label: 'Regularize',
                  icon: Icons.edit_calendar_outlined,
                  height: 38,
                  expand: false,
                  onPressed: () => showAttendanceRequestSheet(context, date: d.date),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
      ],
    ];
  }
}

class _ShiftCard extends ConsumerWidget {
  const _ShiftCard({required this.shift});

  final ShiftInfo shift;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final queued = ref.watch(pendingOfflinePunchesProvider).valueOrNull ?? 0;
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(icon: Icons.schedule, tone: BossTone.violet, size: 40, radius: 12, bordered: true),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(shift.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.cardTitle),
                    const SizedBox(height: 2),
                    Text(
                      'Scheduled ${Fmt.minuteOfDay(shift.startMinute)} – ${Fmt.minuteOfDay(shift.endMinute)}',
                      style: BossText.mono(11),
                    ),
                  ],
                ),
              ),
              const BossChip(label: 'Active', tone: BossTone.cyan),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _Panel(
                  icon: Icons.hourglass_bottom_rounded,
                  label: 'Grace window',
                  value: '${shift.graceMinutes} min',
                  tone: BossTone.mint,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _Panel(
                  icon: queued == 0 ? Icons.cloud_done_outlined : Icons.cloud_upload_outlined,
                  label: 'Offline queue',
                  value: queued == 0 ? 'All sent' : '$queued waiting',
                  tone: queued == 0 ? BossTone.mint : BossTone.amber,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({required this.icon, required this.label, required this.value, required this.tone});

  final IconData icon;
  final String label;
  final String value;
  final BossTone tone;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: BossColors.well,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: BossColors.stroke),
      ),
      child: Row(
        children: [
          Icon(icon, size: 18, color: tone.soft),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.caps(9)),
                const SizedBox(height: 2),
                Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(13, weight: FontWeight.w600, color: tone.soft)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _TodayCard extends StatelessWidget {
  const _TodayCard({required this.today});

  final AttendanceToday today;

  @override
  Widget build(BuildContext context) {
    final t = today;
    final (String chip, BossTone tone) = t.isClockedIn
        ? ('Session open', BossTone.mint)
        : t.hasPunchedToday
            ? ('Closed', BossTone.neutral)
            : ('No punches', BossTone.amber);
    final firstIn = t.punches.where((p) => p.isIn).firstOrNull;
    final lastOut = t.isClockedIn ? null : t.punches.where((p) => !p.isIn).lastOrNull;
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              PulseDot(color: tone.soft, size: 7, animate: t.isClockedIn),
              const SizedBox(width: 8),
              Expanded(child: Text('Today · ${Fmt.dayMonth(DateTime.now())}', style: BossText.cardTitle)),
              BossChip(label: chip, tone: tone),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _PunchPanel(
                  icon: Icons.login,
                  label: 'In punch',
                  value: firstIn == null ? '— : —' : Fmt.time(firstIn.at),
                  note: firstIn == null ? 'Not yet' : _source(firstIn),
                  tone: BossTone.cyan,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _PunchPanel(
                  icon: Icons.logout,
                  label: 'Out punch',
                  value: lastOut == null ? '— : —' : Fmt.time(lastOut.at),
                  note: t.isClockedIn ? 'Clock running' : (lastOut == null ? 'Not yet' : _source(lastOut)),
                  tone: BossTone.violet,
                ),
              ),
            ],
          ),
          if (t.punches.length > 2) ...[
            const SizedBox(height: 12),
            for (final p in t.punches)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(
                  children: [
                    Icon(p.isIn ? Icons.south_east_rounded : Icons.north_east_rounded, size: 15, color: p.isIn ? BossColors.cyanSoft : BossColors.violetSoft),
                    const SizedBox(width: 8),
                    Text(Fmt.time(p.at), style: BossText.mono(12, color: BossColors.textSoft)),
                    const SizedBox(width: 8),
                    Text(p.isIn ? 'IN' : 'OUT', style: BossText.caps(10)),
                    const Spacer(),
                    Text(p.pending ? 'awaiting approval' : p.source.toLowerCase(), style: BossText.mono(10, color: p.pending ? BossColors.amberSoft : BossColors.textFaint)),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }

  static String _source(Punch p) => p.pending ? 'Awaiting approval' : 'From ${p.source.toLowerCase()}';
}

class _PunchPanel extends StatelessWidget {
  const _PunchPanel({required this.icon, required this.label, required this.value, required this.note, required this.tone});

  final IconData icon;
  final String label;
  final String value;
  final String note;
  final BossTone tone;

  @override
  Widget build(BuildContext context) {
    return Container(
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
            children: [
              Icon(icon, size: 14, color: tone.soft),
              const SizedBox(width: 6),
              Text(label.toUpperCase(), style: BossText.caps(9.5, color: tone.soft)),
            ],
          ),
          const SizedBox(height: 8),
          Text(value, style: BossText.mono(18, weight: FontWeight.w700, color: BossColors.text)),
          const SizedBox(height: 2),
          Text(note, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(11, color: BossColors.textDim)),
        ],
      ),
    );
  }
}
