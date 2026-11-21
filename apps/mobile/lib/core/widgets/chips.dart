import 'package:flutter/material.dart';

import '../theme/boss_colors.dart';
import '../theme/boss_text.dart';

/// A dot with a ring that pings outward, marking something as live.
class PulseDot extends StatefulWidget {
  const PulseDot({super.key, required this.color, this.size = 8, this.animate = true});

  final Color color;
  final double size;
  final bool animate;

  @override
  State<PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends State<PulseDot> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1500));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(PulseDot old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    // Respect "reduce motion": a steady dot says the same thing.
    final still = !widget.animate || MediaQuery.disableAnimationsOf(context);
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
    final s = widget.size;
    return SizedBox(
      width: s,
      height: s,
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.center,
        children: [
          AnimatedBuilder(
            animation: _c,
            builder: (context, _) {
              if (!_c.isAnimating) return const SizedBox.shrink();
              final t = Curves.easeOut.transform(_c.value);
              return Transform.scale(
                scale: 1 + t * 1.4,
                child: Container(
                  width: s,
                  height: s,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: widget.color.withValues(alpha: 0.7 * (1 - t)),
                  ),
                ),
              );
            },
          ),
          Container(
            width: s,
            height: s,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: widget.color,
              boxShadow: [BoxShadow(color: widget.color.withValues(alpha: 0.6), blurRadius: 6)],
            ),
          ),
        ],
      ),
    );
  }
}

/// A capsule of tinted glass with a mono label: status, category, counters.
class BossChip extends StatelessWidget {
  const BossChip({
    super.key,
    required this.label,
    this.tone = BossTone.cyan,
    this.icon,
    this.pulse = false,
    this.dot = false,
    this.caps = true,
    this.dense = false,
    this.solid = false,
  });

  final String label;
  final BossTone tone;
  final IconData? icon;

  /// A pinging dot before the label ("ON SHIFT").
  final bool pulse;

  /// A steady dot before the label.
  final bool dot;
  final bool caps;
  final bool dense;

  /// Filled with the accent itself, for the selected filter.
  final bool solid;

  @override
  Widget build(BuildContext context) {
    final fg = solid ? const Color(0xFF14052E) : tone.soft;
    final size = dense ? 9.0 : 10.0;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: dense ? 8 : 10, vertical: dense ? 2.5 : 4.5),
      decoration: BoxDecoration(
        color: solid ? tone.soft : tone.fill,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: solid ? Colors.transparent : tone.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (pulse) ...[PulseDot(color: tone.soft, size: 6), const SizedBox(width: 6)],
          if (dot && !pulse) ...[
            Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(color: tone.soft, shape: BoxShape.circle),
            ),
            const SizedBox(width: 6),
          ],
          if (icon != null) ...[Icon(icon, size: size + 3, color: fg), const SizedBox(width: 4)],
          Flexible(
            child: Text(
              caps ? label.toUpperCase() : label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: caps
                  ? BossText.caps(size, color: fg, weight: FontWeight.w700)
                  : BossText.mono(size + 1, color: fg, weight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}

/// A squarer tag for a short code beside a title: "L4", "v1.0", "URGENT".
class BossBadge extends StatelessWidget {
  const BossBadge({super.key, required this.label, this.tone = BossTone.cyan, this.icon});

  final String label;
  final BossTone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: tone.base.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: tone.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 10, color: tone.soft), const SizedBox(width: 3)],
          Text(label, style: BossText.caps(9, color: tone.soft, weight: FontWeight.w700, letterSpacing: 0.06)),
        ],
      ),
    );
  }
}

/// A neutral fact in a quiet box: "Leave balance: 8.0d remaining".
class FactPill extends StatelessWidget {
  const FactPill({super.key, required this.label, this.tone, this.icon});

  final String label;
  final BossTone? tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final t = tone;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: t == null ? const Color(0x0FFFFFFF) : t.base.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: t == null ? BossColors.stroke : t.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: t?.soft ?? BossColors.textDim),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: BossText.body(12, color: t?.soft ?? BossColors.textMuted, weight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}

/// The heading above each block on a screen, with an optional tag and action.
class SectionHeader extends StatelessWidget {
  const SectionHeader({super.key, required this.title, this.badge, this.badgeTone = BossTone.violet, this.caption, this.trailing});

  final String title;
  final String? badge;
  final BossTone badgeTone;

  /// A quiet mono note after the title ("NOV 2026").
  final String? caption;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 4),
      child: Row(
        children: [
          Flexible(
            child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.section),
          ),
          if (badge != null) ...[const SizedBox(width: 8), BossBadge(label: badge!, tone: badgeTone)],
          if (caption != null) ...[
            const SizedBox(width: 8),
            Text(caption!.toUpperCase(), style: BossText.mono(11, color: BossColors.textDim)),
          ],
          const Spacer(),
          ?trailing,
        ],
      ),
    );
  }
}

/// A text action in the accent colour, for section headers: "View queue (2)".
class LinkAction extends StatelessWidget {
  const LinkAction({super.key, required this.label, this.onTap, this.icon, this.color = BossColors.cyanBright});

  final String label;
  final VoidCallback? onTap;
  final IconData? icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(label, style: BossText.mono(11, color: color)),
            if (icon != null) ...[const SizedBox(width: 3), Icon(icon, size: 13, color: color)],
          ],
        ),
      ),
    );
  }
}

/// A thin progress track made of one or more neon segments.
class NeonBar extends StatelessWidget {
  const NeonBar({super.key, required this.segments, this.height = 6});

  /// Each segment is a fraction of the full width (0..1) and its paint.
  final List<NeonSegment> segments;
  final double height;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(999),
      child: Container(
        height: height,
        color: const Color(0x14FFFFFF),
        child: LayoutBuilder(
          builder: (context, c) {
            const gap = 2.0;
            final children = <Widget>[];
            var used = 0.0;
            for (final s in segments) {
              // Never wider than what is left, so fractions that add up to
              // more than one cannot overflow the track.
              var w = c.maxWidth * s.fraction.clamp(0.0, 1.0);
              if (children.isNotEmpty) w -= gap;
              w = w.clamp(0.0, c.maxWidth - used - (children.isEmpty ? 0 : gap));
              if (w < 1) continue;
              if (children.isNotEmpty) {
                children.add(const SizedBox(width: gap));
                used += gap;
              }
              used += w;
              children.add(Container(
                width: w,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(999),
                  color: s.gradient == null ? s.color : null,
                  gradient: s.gradient,
                ),
              ));
            }
            return Row(children: children);
          },
        ),
      ),
    );
  }
}

@immutable
class NeonSegment {
  const NeonSegment(this.fraction, {this.color = BossColors.cyanBright, this.gradient});

  final double fraction;
  final Color color;
  final Gradient? gradient;
}
