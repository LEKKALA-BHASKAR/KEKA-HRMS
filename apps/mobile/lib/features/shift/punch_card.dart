import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../services/device_services.dart';
import '../../state/providers.dart';
import 'attendance_request_sheet.dart';
import 'punch_flow.dart';

/// Where the phone is relative to the workplace fences. It only reads the
/// location when permission was already given: the punch itself asks.
class LocationCard extends ConsumerStatefulWidget {
  const LocationCard({super.key, required this.policy});

  final ClockPolicy policy;

  @override
  ConsumerState<LocationCard> createState() => _LocationCardState();
}

class _LocationCardState extends ConsumerState<LocationCard> {
  GeoFix? _fix;
  bool _locating = false;

  GeoFence? get _fence => widget.policy.fences?.firstOrNull;

  @override
  void initState() {
    super.initState();
    _quietFix();
  }

  Future<void> _quietFix() async {
    final location = ref.read(locationServiceProvider);
    if (ref.read(repositoryProvider).isDemo) {
      if (_fence != null) setState(() => _fix = location.simulatedInside(_fence!));
      return;
    }
    if (!widget.policy.requireLocation || !await location.hasPermission()) return;
    try {
      final fix = await location.current();
      if (mounted) setState(() => _fix = fix);
    } on LocationFailure {
      // Nothing to show; the punch reports it if it matters.
    }
  }

  Future<void> _locate() async {
    final location = ref.read(locationServiceProvider);
    if (ref.read(repositoryProvider).isDemo) return _quietFix();
    setState(() => _locating = true);
    try {
      final fix = await location.current();
      if (mounted) setState(() => _fix = fix);
    } on LocationFailure catch (f) {
      if (mounted) showBossToast(context, f.message, tone: ToastTone.warning);
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.policy;
    final fences = p.fences ?? const <GeoFence>[];
    final fix = _fix;
    final inside = fix?.insideOf(fences);
    final nearest = fix?.nearest(fences);
    return GlassCard(
      glows: const [GlowSpot(Alignment.topLeft, BossColors.cyan, opacity: 0.12)],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        PulseDot(color: p.requireLocation ? BossColors.cyanBright : BossColors.textDim, size: 7, animate: p.requireLocation),
                        const SizedBox(width: 8),
                        Text(p.requireLocation ? 'GEO-FENCE' : 'LOCATION', style: BossText.caps(10.5, color: BossColors.cyanSoft)),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      p.requireLocation ? (_fence?.name ?? 'Your workplace') : 'Not required by your policy',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: BossText.cardTitle,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              EverySecond(
                builder: (context, now) => Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(Fmt.dayShort(now).toUpperCase(), style: BossText.caps(10)),
                    const SizedBox(height: 4),
                    Text(
                      '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}:${now.second.toString().padLeft(2, '0')}',
                      style: BossText.mono(15, weight: FontWeight.w700, color: BossColors.cyanSoft),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (p.requireLocation) ...[
            const SizedBox(height: 12),
            const Divider(),
            const SizedBox(height: 10),
            Row(
              children: [
                const Icon(Icons.my_location, size: 15, color: BossColors.textDim),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    fix == null
                        ? 'Location not read yet'
                        : '${fix.latitude.toStringAsFixed(4)}, ${fix.longitude.toStringAsFixed(4)}  ±${fix.accuracyM.round()}m',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: BossText.mono(11, color: BossColors.textMuted),
                  ),
                ),
                if (fix != null && inside != null)
                  Flexible(child: BossChip(label: 'Inside', tone: BossTone.mint, dot: true, dense: true))
                else if (fix != null && nearest != null)
                  Flexible(child: BossChip(label: '${nearest.metresOutside.round()} m outside', tone: BossTone.amber, dense: true))
                else
                  LinkAction(label: _locating ? 'Locating…' : 'Locate', icon: Icons.near_me_outlined, onTap: _locating ? null : _locate),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// The punch dial: hold to check in or out.
class PunchCard extends ConsumerStatefulWidget {
  const PunchCard({super.key, required this.today});

  final AttendanceToday today;

  @override
  ConsumerState<PunchCard> createState() => _PunchCardState();
}

class _PunchCardState extends ConsumerState<PunchCard> with SingleTickerProviderStateMixin {
  static const _hold = Duration(milliseconds: 1200);

  late final AnimationController _press = AnimationController(vsync: this, duration: _hold)
    ..addStatusListener((s) {
      if (s == AnimationStatus.completed) _fire();
    });
  bool _busy = false;

  @override
  void dispose() {
    _press.dispose();
    super.dispose();
  }

  Future<void> _fire({bool? isIn, String? comment}) async {
    if (_busy) return;
    HapticFeedback.heavyImpact();
    setState(() => _busy = true);
    try {
      await PunchFlow.run(context, ref, isIn: isIn ?? !widget.today.isClockedIn, comment: comment);
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        _press.value = 0;
      }
    }
  }

  void _down() {
    if (_busy) return;
    HapticFeedback.selectionClick();
    _press.forward(from: 0);
  }

  void _up() {
    if (_press.isAnimating) _press.reverse();
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.today;
    final inNow = t.isClockedIn;
    final action = inNow ? 'check out' : 'check in';
    final required = t.requiredMinutes;
    return GlassCard(
      radius: 28,
      padding: const EdgeInsets.all(20),
      glows: const [
        GlowSpot(Alignment.topRight, BossColors.violet, opacity: 0.2),
        GlowSpot(Alignment.bottomLeft, BossColors.cyan, opacity: 0.18),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: inNow
                ? BossChip(label: 'On shift · ${t.shift?.name ?? 'Today'}', tone: BossTone.mint, pulse: true)
                : const BossChip(label: 'Not clocked in', tone: BossTone.neutral, dot: true),
          ),
          const SizedBox(height: 10),
          Center(
            child: Semantics(
              button: true,
              label: 'Hold to $action',
              onTap: _busy ? null : () => _fire(),
              child: GestureDetector(
                onTapDown: (details) => _down(),
                onTapUp: (details) => _up(),
                onTapCancel: _up,
                onTap: () {
                  if (!_busy && !_press.isCompleted) showBossToast(context, 'Hold the dial to $action.');
                },
                child: EverySecond(
                  builder: (context, now) => AnimatedBuilder(
                    animation: _press,
                    builder: (context, child) => Stack(
                      alignment: Alignment.center,
                      children: [
                        SessionDial(size: 220, progress: t.progressAt(now), active: inNow, child: child!),
                        if (_press.value > 0)
                          SizedBox(
                            width: 220 * 0.84,
                            height: 220 * 0.84,
                            child: CustomPaint(painter: _HoldRing(_press.value)),
                          ),
                      ],
                    ),
                    child: _busy
                        ? const SizedBox(width: 32, height: 32, child: CircularProgressIndicator(strokeWidth: 2.5))
                        : Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 56,
                                height: 56,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: BossColors.cyan.withValues(alpha: 0.12),
                                  border: Border.all(color: BossTone.cyan.border),
                                  boxShadow: const [BoxShadow(color: Color(0x3306B6D4), blurRadius: 18)],
                                ),
                                child: const Icon(Icons.fingerprint, size: 32, color: BossColors.cyanSoft),
                              ),
                              const SizedBox(height: 10),
                              Text('HOLD TO ${action.toUpperCase()}', style: BossText.caps(10, color: BossColors.text, weight: FontWeight.w700)),
                            ],
                          ),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 10),
          EverySecond(
            builder: (context, now) {
              final worked = t.workedAt(now);
              final pct = (t.progressAt(now) * 100).round();
              return Column(
                children: [
                  Text('${Fmt.clock(worked)} ELAPSED', style: BossText.mono(14, weight: FontWeight.w700, color: BossColors.cyanSoft)),
                  const SizedBox(height: 4),
                  Text('${Fmt.hoursMinutes(required)} shift · $pct% done', style: BossText.body(12, color: BossColors.textDim)),
                  const SizedBox(height: 10),
                  NeonBar(segments: [
                    NeonSegment(t.progressAt(now), gradient: const LinearGradient(colors: [BossColors.violet, BossColors.cyanBright])),
                  ]),
                ],
              );
            },
          ),
          const SizedBox(height: 16),
          EverySecond(builder: (context, now) => _Stats(today: t, now: now)),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: inNow
                    ? BossButton(
                        label: 'Break',
                        icon: Icons.coffee_outlined,
                        style: BossButtonStyle.glass,
                        tone: BossTone.amber,
                        height: 44,
                        onPressed: _busy ? null : () => _fire(isIn: false, comment: 'Break'),
                      )
                    : BossButton(
                        label: t.hasPunchedToday ? 'Resume' : 'Check in',
                        icon: Icons.login,
                        style: BossButtonStyle.glass,
                        tone: BossTone.mint,
                        height: 44,
                        onPressed: _busy ? null : () => _fire(isIn: true),
                      ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: BossButton(
                  label: 'On duty',
                  icon: Icons.work_outline,
                  style: BossButtonStyle.glass,
                  tone: BossTone.cyan,
                  height: 44,
                  onPressed: () => showAttendanceRequestSheet(context, type: AttendanceRequestType.onDuty),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Stats extends StatelessWidget {
  const _Stats({required this.today, required this.now});

  final AttendanceToday today;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final t = today;
    final worked = t.workedAt(now);
    final remaining = Duration(minutes: t.requiredMinutes) - worked;
    final over = worked - Duration(minutes: t.requiredMinutes);
    final cells = [
      ('First in', t.firstIn == null ? '—' : Fmt.time(t.firstIn!), t.firstIn == null ? BossColors.textDim : BossColors.cyanSoft),
      ('Est. out', !t.isClockedIn ? '—' : (remaining.isNegative ? 'Done' : Fmt.time(now.add(remaining))), remaining.isNegative ? BossColors.mintBright : BossColors.text),
      ('Overtime', over.inMinutes > 0 ? '+${Fmt.hoursMinutes(over.inMinutes)}' : '—', over.inMinutes > 0 ? BossColors.mintBright : BossColors.textDim),
    ];
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12),
      decoration: BoxDecoration(
        color: BossColors.well,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: BossColors.stroke),
      ),
      child: Row(
        children: [
          for (var i = 0; i < cells.length; i++) ...[
            if (i > 0) Container(width: 1, height: 32, color: BossColors.stroke),
            Expanded(
              child: Column(
                children: [
                  Text(cells[i].$1.toUpperCase(), style: BossText.caps(9)),
                  const SizedBox(height: 4),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(cells[i].$2, style: BossText.mono(13, weight: FontWeight.w700, color: cells[i].$3)),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// The ring that fills while the dial is held.
class _HoldRing extends CustomPainter {
  const _HoldRing(this.t);

  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round
      ..shader = const SweepGradient(colors: [BossColors.mintBright, BossColors.cyanBright, BossColors.mintBright]).createShader(rect);
    canvas.drawArc(rect.deflate(2), -math.pi / 2, 2 * math.pi * t, false, paint);
  }

  @override
  bool shouldRepaint(_HoldRing old) => old.t != t;
}
