import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import 'attendance_request_sheet.dart';

/// A month of attendance: the summary, a calendar grid, and the detail of
/// the day you tap.
class MonthCard extends ConsumerStatefulWidget {
  const MonthCard({super.key});

  @override
  ConsumerState<MonthCard> createState() => _MonthCardState();
}

class _MonthCardState extends ConsumerState<MonthCard> {
  late DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  DateTime? _selected;

  bool get _isCurrent {
    final n = DateTime.now();
    return _month.year == n.year && _month.month == n.month;
  }

  void _shift(int by) => setState(() {
        _month = DateTime(_month.year, _month.month + by);
        _selected = null;
      });

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(attendanceMonthProvider((year: _month.year, month: _month.month)));
    final m = async.valueOrNull;
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.calendar_month_outlined, size: 18, color: BossColors.violetSoft),
              const SizedBox(width: 8),
              Expanded(child: Text(Fmt.monthYear(_month), style: BossText.cardTitle)),
              BossIconButton(icon: Icons.chevron_left, size: 32, tooltip: 'Previous month', onPressed: () => _shift(-1)),
              const SizedBox(width: 6),
              BossIconButton(icon: Icons.chevron_right, size: 32, tooltip: 'Next month', onPressed: _isCurrent ? null : () => _shift(1)),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              _Count(m?.present, 'Present', BossColors.cyanSoft),
              _Count(m?.wfh, 'WFH', BossColors.text),
              _Count(m?.leave, 'Leave', BossColors.text),
              _Count(m?.holidays, 'Holidays', BossColors.text),
            ],
          ),
          const SizedBox(height: 14),
          const Divider(),
          const SizedBox(height: 12),
          if (async.hasError && m == null)
            SizedBox(
              height: 220,
              child: Center(
                child: LinkAction(
                  label: 'Could not load this month. Try again',
                  icon: Icons.refresh,
                  onTap: () => ref.invalidate(attendanceMonthProvider((year: _month.year, month: _month.month))),
                ),
              ),
            )
          else
            _Grid(month: _month, data: m, selected: _selected, onSelect: (d) => setState(() => _selected = d)),
          if (m != null && _selected != null) ...[
            const SizedBox(height: 12),
            _DayDetail(day: m.days.firstWhere((d) => DateUtils.isSameDay(d.date, _selected), orElse: () => AttendanceDay(date: _selected!, kind: DayKind.working, isFuture: true))),
          ],
          const SizedBox(height: 10),
          Wrap(
            spacing: 12,
            runSpacing: 6,
            children: const [
              _Legend(BossColors.mintBright, 'Present'),
              _Legend(BossColors.cyanBright, 'WFH'),
              _Legend(BossColors.violetSoft, 'Leave'),
              _Legend(BossColors.amberSoft, 'Holiday'),
              _Legend(BossColors.roseSoft, 'Needs a fix'),
            ],
          ),
        ],
      ),
    );
  }
}

class _Count extends StatelessWidget {
  const _Count(this.value, this.label, this.color);

  final int? value;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text(value == null ? '··' : value.toString().padLeft(2, '0'), style: BossText.sora(20, weight: FontWeight.w700, color: color)),
          const SizedBox(height: 2),
          Text(label.toUpperCase(), style: BossText.caps(9)),
        ],
      ),
    );
  }
}

class _Legend extends StatelessWidget {
  const _Legend(this.color, this.label);

  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(width: 6, height: 6, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
        const SizedBox(width: 5),
        Text(label, style: BossText.mono(10)),
      ],
    );
  }
}

Color? _dotFor(AttendanceDay d) {
  if (d.isFuture && d.kind == DayKind.working && !d.isLeave) return null;
  if (d.missingOut || d.warn) return BossColors.roseSoft;
  if (d.kind == DayKind.holiday) return BossColors.amberSoft;
  if (d.isLeave) return BossColors.violetSoft;
  if (d.isWfh) return BossColors.cyanBright;
  if (d.worked) return BossColors.mintBright;
  return null;
}

class _Grid extends StatelessWidget {
  const _Grid({required this.month, required this.data, required this.selected, required this.onSelect});

  final DateTime month;
  final AttendanceMonth? data;
  final DateTime? selected;
  final ValueChanged<DateTime> onSelect;

  static const _heads = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

  @override
  Widget build(BuildContext context) {
    final first = DateTime(month.year, month.month);
    final lead = first.weekday - 1;
    final daysIn = DateTime(month.year, month.month + 1, 0).day;
    final byDay = {for (final d in data?.days ?? const <AttendanceDay>[]) d.date.day: d};
    final today = DateTime.now();
    final cells = lead + daysIn;
    final rows = (cells / 7).ceil();

    return Column(
      children: [
        Row(
          children: [
            for (final h in _heads)
              Expanded(child: Center(child: Text(h, style: BossText.caps(9, color: h == 'SAT' || h == 'SUN' ? BossColors.textFaint : BossColors.textDim)))),
          ],
        ),
        const SizedBox(height: 8),
        // Always six rows tall, so the card does not jump between months.
        for (var r = 0; r < 6; r++)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Row(
              children: [
                for (var c = 0; c < 7; c++)
                  Expanded(
                    child: Builder(builder: (context) {
                      final n = r * 7 + c - lead + 1;
                      if (r >= rows || n < 1 || n > daysIn) return const SizedBox(height: 40);
                      final date = DateTime(month.year, month.month, n);
                      final day = byDay[n];
                      final isToday = DateUtils.isSameDay(date, today);
                      final future = date.isAfter(today);
                      final off = day?.isOff ?? (date.weekday >= 6);
                      final dot = day == null ? null : _dotFor(day);
                      final sel = selected != null && DateUtils.isSameDay(selected, date);
                      return Pressable(
                        onTap: () => onSelect(date),
                        scale: 0.9,
                        semanticLabel: Fmt.dayLong(date),
                        child: Container(
                          height: 40,
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(10),
                            color: sel
                                ? BossColors.violet.withValues(alpha: 0.25)
                                : isToday
                                    ? BossColors.cyan.withValues(alpha: 0.12)
                                    : Colors.transparent,
                            border: Border.all(
                              color: isToday ? BossColors.cyanBright : (sel ? BossColors.violetSoft : Colors.transparent),
                            ),
                            boxShadow: isToday ? const [BoxShadow(color: Color(0x4006B6D4), blurRadius: 12)] : null,
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Text(
                                '$n',
                                style: BossText.mono(
                                  13,
                                  weight: isToday ? FontWeight.w800 : FontWeight.w500,
                                  color: isToday
                                      ? Colors.white
                                      : future
                                          ? BossColors.textGhost
                                          : off
                                              ? BossColors.textFaint
                                              : BossColors.textSoft,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Container(
                                width: 5,
                                height: 5,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: dot ?? Colors.transparent,
                                  boxShadow: dot == null ? null : [BoxShadow(color: dot.withValues(alpha: 0.6), blurRadius: 4)],
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    }),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

class _DayDetail extends StatelessWidget {
  const _DayDetail({required this.day});

  final AttendanceDay day;

  @override
  Widget build(BuildContext context) {
    final d = day;
    final lines = <String>[
      if (d.holidayName != null) 'Holiday: ${d.holidayName}',
      if (d.leaveName != null) 'On leave: ${d.leaveName}',
      if (d.kind == DayKind.weeklyOff && d.holidayName == null) 'Weekly off',
      if (d.firstInMinute != null) 'In ${Fmt.minuteOfDay(d.firstInMinute!)}',
      if (d.lastOutMinute != null) 'Out ${Fmt.minuteOfDay(d.lastOutMinute!)}',
      if (d.open) 'Still clocked in',
      if (d.effectiveMinutes > 0) 'Worked ${Fmt.hoursMinutes(d.effectiveMinutes)}',
      if (d.isWfh) 'Work from home',
      if (d.pending.isNotEmpty) '${d.pending.length} request waiting',
    ];
    final canFix = !d.isFuture && !d.isToday && d.kind == DayKind.working;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: BossColors.well,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: d.warn || d.missingOut ? BossColors.rose.withValues(alpha: 0.4) : BossColors.stroke),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(Fmt.dayLong(d.date), style: BossText.body(13, weight: FontWeight.w600, color: BossColors.text))),
              if (canFix)
                LinkAction(
                  label: 'Fix this day',
                  icon: Icons.edit_calendar_outlined,
                  onTap: () => showAttendanceRequestSheet(context, date: d.date),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            lines.isEmpty ? (d.isFuture ? 'Nothing planned yet.' : 'No punches recorded.') : lines.join(' · '),
            style: BossText.mono(11, color: BossColors.textMuted),
          ),
          if (d.message != null) ...[
            const SizedBox(height: 4),
            Text(d.message!, style: BossText.body(12, color: d.messageTone == 'danger' ? BossColors.roseSoft : BossColors.textDim)),
          ],
        ],
      ),
    );
  }
}
