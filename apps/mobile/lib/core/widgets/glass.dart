import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/boss_colors.dart';

/// A soft patch of coloured light inside a card or behind the page. Drawn as
/// a radial fade, which reads like a heavy blur at a fraction of the cost.
@immutable
class GlowSpot {
  const GlowSpot(this.alignment, this.color, {this.size = 190, this.opacity = 0.20});

  final Alignment alignment;
  final Color color;
  final double size;
  final double opacity;
}

/// Gives anything a press-down feel: scales slightly while held and ticks the
/// haptic engine on tap. Every tappable surface in the app goes through this
/// so they all respond the same way.
class Pressable extends StatefulWidget {
  const Pressable({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.scale = 0.97,
    this.haptic = true,
    this.semanticLabel,
  });

  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final double scale;
  final bool haptic;
  final String? semanticLabel;

  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> {
  bool _down = false;

  bool get _enabled => widget.onTap != null || widget.onLongPress != null;

  void _set(bool v) {
    if (_enabled && _down != v) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: _enabled,
      enabled: _enabled,
      label: widget.semanticLabel,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => _set(true),
        onTapUp: (_) => _set(false),
        onTapCancel: () => _set(false),
        onTap: widget.onTap == null
            ? null
            : () {
                if (widget.haptic) HapticFeedback.selectionClick();
                widget.onTap!();
              },
        onLongPress: widget.onLongPress,
        child: AnimatedScale(
          scale: _down ? widget.scale : 1,
          duration: const Duration(milliseconds: 110),
          curve: Curves.easeOut,
          child: widget.child,
        ),
      ),
    );
  }
}

/// The frosted panel every card in the app is built from: a faint diagonal
/// sheen, a hairline that is brighter along the top edge (the "edge light"),
/// and optional glow spots inside.
///
/// Cards do not blur what is behind them. On the near-black canvas a blur is
/// invisible, and a dozen backdrop filters in one scroll view is what makes a
/// glass UI stutter. Only the fixed header and dock blur (see [FrostedBar]).
class GlassCard extends StatelessWidget {
  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.radius = 16,
    this.glows = const [],
    this.borderColor,
    this.fill,
    this.edge,
    this.onTap,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final List<GlowSpot> glows;

  /// Replaces the edge-light hairline with a flat tinted one (focus, urgency).
  final Color? borderColor;

  /// Replaces the glass sheen with a flat fill, for the more opaque panels.
  final Color? fill;

  /// A coloured strip down the left edge, as on the approval cards.
  final Color? edge;

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(radius);
    Widget card = CustomPaint(
      painter: _GlassPainter(radius: radius, borderColor: borderColor, fill: fill),
      child: ClipRRect(
        borderRadius: r,
        child: Stack(
          children: [
            for (final g in glows)
              Positioned.fill(
                child: IgnorePointer(
                  child: Align(
                    alignment: g.alignment,
                    child: FractionalTranslation(
                      translation: Offset(g.alignment.x * 0.42, g.alignment.y * 0.42),
                      child: _Glow(spot: g),
                    ),
                  ),
                ),
              ),
            if (edge != null)
              Positioned(
                left: 0,
                top: 0,
                bottom: 0,
                child: IgnorePointer(
                  child: Container(
                    width: 3,
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [edge!, edge!.withValues(alpha: 0.25)],
                      ),
                    ),
                  ),
                ),
              ),
            Padding(padding: padding, child: child),
          ],
        ),
      ),
    );
    if (onTap != null) card = Pressable(onTap: onTap, scale: 0.985, child: card);
    return card;
  }
}

class _Glow extends StatelessWidget {
  const _Glow({required this.spot});
  final GlowSpot spot;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: spot.size,
      height: spot.size,
      child: DecoratedBox(
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: RadialGradient(
            colors: [
              spot.color.withValues(alpha: spot.opacity),
              spot.color.withValues(alpha: spot.opacity * 0.4),
              spot.color.withValues(alpha: 0),
            ],
            stops: const [0, 0.45, 1],
          ),
        ),
      ),
    );
  }
}

class _GlassPainter extends CustomPainter {
  const _GlassPainter({required this.radius, this.borderColor, this.fill});

  final double radius;
  final Color? borderColor;
  final Color? fill;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rrect = RRect.fromRectAndRadius(rect, Radius.circular(radius));

    final body = Paint();
    if (fill != null) {
      body.color = fill!;
    } else {
      body.shader = BossColors.glassGradient.createShader(rect);
    }
    canvas.drawRRect(rrect, body);

    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    if (borderColor != null) {
      stroke.color = borderColor!;
    } else {
      // Edge light: brightest along the top, fading down the sides.
      stroke.shader = const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Color(0x26FFFFFF), Color(0x12FFFFFF), Color(0x0AFFFFFF)],
        stops: [0, 0.35, 1],
      ).createShader(rect);
    }
    canvas.drawRRect(rrect.deflate(0.5), stroke);
  }

  @override
  bool shouldRepaint(_GlassPainter old) =>
      old.radius != radius || old.borderColor != borderColor || old.fill != fill;
}

/// A real backdrop blur, for the two surfaces that float over scrolling
/// content: the header and the navigation dock.
class FrostedBar extends StatelessWidget {
  const FrostedBar({
    super.key,
    required this.child,
    this.radius = BorderRadius.zero,
    this.color = const Color(0xCC070B14),
    this.border,
    this.sigma = 24,
    this.shadows = const [],
  });

  final Widget child;
  final BorderRadius radius;
  final Color color;
  final BoxBorder? border;
  final double sigma;
  final List<BoxShadow> shadows;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(borderRadius: radius, boxShadow: shadows),
      child: ClipRRect(
        borderRadius: radius,
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: sigma, sigmaY: sigma),
          child: DecoratedBox(
            decoration: BoxDecoration(color: color, borderRadius: radius, border: border),
            child: child,
          ),
        ),
      ),
    );
  }
}

/// A box with a gradient outline and a dark interior: the brand mark, avatar
/// halos, the AI orb and the rim-lit button are all this shape.
class GradientRim extends StatelessWidget {
  const GradientRim({
    super.key,
    required this.child,
    this.gradient = BossColors.haloGradient,
    this.radius = 16,
    this.thickness = 1.5,
    this.inner = BossColors.obsidian,
    this.glow,
    this.circle = false,
  });

  final Widget child;
  final Gradient gradient;
  final double radius;
  final double thickness;
  final Color inner;

  /// Colour of the soft halo around the rim; null for none.
  final Color? glow;
  final bool circle;

  @override
  Widget build(BuildContext context) {
    final outer = circle ? null : BorderRadius.circular(radius);
    final innerR = circle ? null : BorderRadius.circular((radius - thickness).clamp(0, radius));
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: gradient,
        shape: circle ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: outer,
        boxShadow: glow == null
            ? null
            : [BoxShadow(color: glow!, blurRadius: 18, spreadRadius: -2)],
      ),
      child: Padding(
        padding: EdgeInsets.all(thickness),
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: inner,
            shape: circle ? BoxShape.circle : BoxShape.rectangle,
            borderRadius: innerR,
          ),
          child: child,
        ),
      ),
    );
  }
}

/// Paints its child with a gradient: the brand wordmark and gradient icons.
class GradientMask extends StatelessWidget {
  const GradientMask({super.key, required this.child, required this.gradient});

  final Widget child;
  final Gradient gradient;

  @override
  Widget build(BuildContext context) {
    return ShaderMask(
      blendMode: BlendMode.srcIn,
      shaderCallback: (bounds) => gradient.createShader(Offset.zero & bounds.size),
      child: child,
    );
  }
}

/// A small square of tinted glass holding an icon, used at the corner of the
/// stat tiles and as the lead of list rows.
class IconTile extends StatelessWidget {
  const IconTile({
    super.key,
    required this.icon,
    required this.tone,
    this.size = 28,
    this.iconSize,
    this.radius = 8,
    this.bordered = false,
  });

  final IconData icon;
  final BossTone tone;
  final double size;
  final double? iconSize;
  final double radius;
  final bool bordered;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: tone.base.withValues(alpha: bordered ? 0.15 : 0.20),
        borderRadius: BorderRadius.circular(radius),
        border: bordered ? Border.all(color: tone.border) : null,
      ),
      child: Icon(icon, size: iconSize ?? size * 0.58, color: tone.soft),
    );
  }
}
