import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/boss_colors.dart';

/// The work-session dial: two dashed rings turning slowly in opposite
/// directions around a glowing progress arc, with anything in the middle.
///
/// Shared by Home (how far through the shift you are) and Shift (the
/// hold-to-punch ring), so both screens read as the same instrument.
class SessionDial extends StatefulWidget {
  const SessionDial({
    super.key,
    required this.progress,
    required this.child,
    this.size = 208,
    this.active = true,
    this.gradient = BossColors.gaugeGradient,
    this.strokeWidth = 8,
  });

  /// 0..1 of the arc to fill.
  final double progress;
  final Widget child;
  final double size;

  /// Whether the outer rings turn. Still when nothing is running.
  final bool active;
  final SweepGradient gradient;
  final double strokeWidth;

  @override
  State<SessionDial> createState() => _SessionDialState();
}

class _SessionDialState extends State<SessionDial> with SingleTickerProviderStateMixin {
  late final AnimationController _spin =
      AnimationController(vsync: this, duration: const Duration(seconds: 22));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(SessionDial old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    final still = !widget.active || MediaQuery.disableAnimationsOf(context);
    if (still) {
      _spin.stop();
    } else if (!_spin.isAnimating) {
      _spin.repeat();
    }
  }

  @override
  void dispose() {
    _spin.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          // The rings repaint every frame; keep that off the rest of the card.
          Positioned.fill(
            child: RepaintBoundary(
              child: AnimatedBuilder(
                animation: _spin,
                builder: (context, _) => CustomPaint(
                  painter: _RingsPainter(turn: _spin.value, dim: !widget.active),
                ),
              ),
            ),
          ),
          Positioned.fill(
            child: TweenAnimationBuilder<double>(
              tween: Tween<double>(begin: 0, end: widget.progress.clamp(0.0, 1.0)),
              duration: const Duration(milliseconds: 700),
              curve: Curves.easeOutCubic,
              builder: (context, value, _) => CustomPaint(
                painter: _ArcPainter(
                  progress: value,
                  gradient: widget.gradient,
                  strokeWidth: widget.strokeWidth,
                ),
              ),
            ),
          ),
          widget.child,
        ],
      ),
    );
  }
}

class _RingsPainter extends CustomPainter {
  const _RingsPainter({required this.turn, required this.dim});

  final double turn;
  final bool dim;

  void _dashed(Canvas canvas, Offset c, double r, double dash, double gap, double rotation, Color color) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5
      ..strokeCap = StrokeCap.round
      ..color = color;
    final circumference = 2 * math.pi * r;
    final count = (circumference / (dash + gap)).floor();
    final step = 2 * math.pi / count;
    final sweep = step * dash / (dash + gap);
    final rect = Rect.fromCircle(center: c, radius: r);
    for (var i = 0; i < count; i++) {
      canvas.drawArc(rect, rotation + i * step, sweep, false, paint);
    }
  }

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final unit = size.width / 200; // the design is drawn on a 200-unit box
    final k = dim ? 0.5 : 1.0;
    _dashed(canvas, c, 92 * unit, 6 * unit, 12 * unit, turn * 2 * math.pi,
        BossColors.cyanNeon.withValues(alpha: 0.40 * k));
    // The inner ring turns the other way, a little faster.
    _dashed(canvas, c, 82 * unit, 3 * unit, 14 * unit, -turn * 2 * math.pi * 1.375,
        BossColors.purple.withValues(alpha: 0.30 * k));
  }

  @override
  bool shouldRepaint(_RingsPainter old) => old.turn != turn || old.dim != dim;
}

class _ArcPainter extends CustomPainter {
  const _ArcPainter({required this.progress, required this.gradient, required this.strokeWidth});

  final double progress;
  final SweepGradient gradient;
  final double strokeWidth;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final unit = size.width / 200;
    final r = 72 * unit;
    final w = strokeWidth * unit;
    final rect = Rect.fromCircle(center: c, radius: r);

    canvas.drawCircle(
      c,
      r,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = w
        ..color = const Color(0x0FFFFFFF),
    );
    if (progress <= 0) return;

    // Start at twelve o'clock; the gradient is rotated to start there too.
    const start = -math.pi / 2;
    final sweep = 2 * math.pi * progress;
    final shader = SweepGradient(
      colors: gradient.colors,
      stops: gradient.stops,
      transform: const GradientRotation(start - 0.08),
    ).createShader(rect);

    final glow = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w
      ..strokeCap = StrokeCap.round
      ..shader = shader
      ..maskFilter = MaskFilter.blur(BlurStyle.normal, 7 * unit);
    canvas.drawArc(rect, start, sweep, false, glow);

    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w
      ..strokeCap = StrokeCap.round
      ..shader = shader;
    canvas.drawArc(rect, start, sweep, false, arc);
  }

  @override
  bool shouldRepaint(_ArcPainter old) =>
      old.progress != progress || old.strokeWidth != strokeWidth || old.gradient != gradient;
}

/// Five tiny bars that bounce while a session is live.
class EqualizerBars extends StatefulWidget {
  const EqualizerBars({super.key, this.active = true});

  final bool active;

  @override
  State<EqualizerBars> createState() => _EqualizerBarsState();
}

class _EqualizerBarsState extends State<EqualizerBars> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 4200));

  static const _colors = [
    BossColors.cyanBright,
    BossColors.violet,
    BossColors.pink,
    BossColors.cyanSoft,
    BossColors.mintBright,
  ];
  // Each bar beats at its own rate so they never line up.
  static const _rates = [5.0, 4.0, 6.0, 4.5, 3.5];
  static const _phase = [0.1, 0.3, 0.2, 0.4, 0.15];

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(EqualizerBars old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    final still = !widget.active || MediaQuery.disableAnimationsOf(context);
    if (still) {
      _c.stop();
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 14,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(color: const Color(0x0AFFFFFF), borderRadius: BorderRadius.circular(999)),
      child: RepaintBoundary(
        child: AnimatedBuilder(
          animation: _c,
          builder: (context, _) => Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              for (var i = 0; i < 5; i++) ...[
                if (i > 0) const SizedBox(width: 2),
                Container(
                  width: 2,
                  height: _c.isAnimating
                      ? 3 + 7 * (0.5 + 0.5 * math.sin((_c.value * _rates[i] + _phase[i]) * 2 * math.pi))
                      : 4,
                  decoration: BoxDecoration(color: _colors[i], borderRadius: BorderRadius.circular(1)),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Rebuilds its child once a second with the current time, for running
/// clocks. Only the subtree under it rebuilds, so wrap just the text that
/// changes.
class EverySecond extends StatefulWidget {
  const EverySecond({super.key, required this.builder});

  final Widget Function(BuildContext context, DateTime now) builder;

  @override
  State<EverySecond> createState() => _EverySecondState();
}

class _EverySecondState extends State<EverySecond> {
  late final Timer _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(context, DateTime.now());
}
