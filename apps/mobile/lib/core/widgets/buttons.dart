import 'package:flutter/material.dart';

import '../theme/boss_colors.dart';
import '../theme/boss_text.dart';
import 'glass.dart';

enum BossButtonStyle {
  /// Violet-to-cyan fill: the one primary action on a screen.
  primary,

  /// Gradient rim around a dark body: a strong action that sits beside
  /// another button without out-shouting it ("Check out").
  rim,

  /// Quiet translucent glass: secondary actions.
  glass,

  /// A flat accent fill with dark text: approve / authorise.
  solid,
}

/// The app's button. One widget, four looks, so heights, radii, type and the
/// loading and disabled states are identical everywhere.
class BossButton extends StatelessWidget {
  const BossButton({
    super.key,
    required this.label,
    this.onPressed,
    this.icon,
    this.style = BossButtonStyle.primary,
    this.tone = BossTone.cyan,
    this.loading = false,
    this.height = 48,
    this.expand = true,
    this.iconTile = false,
  });

  final String label;

  /// Null disables the button.
  final VoidCallback? onPressed;
  final IconData? icon;
  final BossButtonStyle style;

  /// Accent for [BossButtonStyle.solid] fills and for glass icon tiles.
  final BossTone tone;
  final bool loading;
  final double height;
  final bool expand;

  /// Glass style only: put the icon in a small tinted tile, as on "Break".
  final bool iconTile;

  bool get _enabled => onPressed != null && !loading;

  @override
  Widget build(BuildContext context) {
    final radius = height >= 44 ? 16.0 : 12.0;
    final Color fg = switch (style) {
      BossButtonStyle.primary => Colors.white,
      BossButtonStyle.rim => Colors.white,
      BossButtonStyle.glass => BossColors.textSoft,
      BossButtonStyle.solid => const Color(0xFF04141A),
    };
    final Color iconColor = switch (style) {
      BossButtonStyle.rim => BossColors.cyanSoft,
      BossButtonStyle.glass => tone.soft,
      _ => fg,
    };

    Widget content = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (loading)
          SizedBox(
            width: 16,
            height: 16,
            child: CircularProgressIndicator(strokeWidth: 2, color: fg),
          )
        else if (icon != null)
          iconTile && style == BossButtonStyle.glass
              ? IconTile(icon: icon!, tone: tone, size: 28, radius: 10, bordered: true)
              : Icon(icon, size: 18, color: iconColor),
        if (loading || icon != null) const SizedBox(width: 8),
        Flexible(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: BossText.button.copyWith(color: fg),
          ),
        ),
      ],
    );
    content = Padding(padding: const EdgeInsets.symmetric(horizontal: 14), child: content);

    final Widget body = switch (style) {
      BossButtonStyle.primary => DecoratedBox(
          decoration: BoxDecoration(
            gradient: BossColors.primaryGradient,
            borderRadius: BorderRadius.circular(radius),
            boxShadow: const [BoxShadow(color: Color(0x668B5CF6), blurRadius: 24, spreadRadius: -4)],
          ),
          child: content,
        ),
      BossButtonStyle.rim => GradientRim(
          gradient: BossColors.primaryGradient,
          radius: radius,
          thickness: 1,
          inner: const Color(0xE60E1526),
          glow: const Color(0x596366F1),
          child: content,
        ),
      BossButtonStyle.glass => DecoratedBox(
          decoration: BoxDecoration(
            color: const Color(0x0DFFFFFF),
            borderRadius: BorderRadius.circular(radius),
            border: Border.all(color: const Color(0x1AFFFFFF)),
          ),
          child: content,
        ),
      BossButtonStyle.solid => DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(colors: [tone.base, tone.soft]),
            borderRadius: BorderRadius.circular(radius),
            boxShadow: [BoxShadow(color: tone.base.withValues(alpha: 0.35), blurRadius: 18, spreadRadius: -4)],
          ),
          child: content,
        ),
    };

    return Opacity(
      opacity: onPressed == null ? 0.4 : 1,
      child: Pressable(
        onTap: _enabled ? onPressed : null,
        semanticLabel: label,
        child: SizedBox(height: height, width: expand ? double.infinity : null, child: body),
      ),
    );
  }
}

/// A square glass button holding one icon: header actions, small tools.
class BossIconButton extends StatelessWidget {
  const BossIconButton({
    super.key,
    required this.icon,
    required this.onPressed,
    this.tooltip,
    this.size = 40,
    this.showDot = false,
    this.color = BossColors.textMuted,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final String? tooltip;
  final double size;

  /// A rose dot in the corner: something unread.
  final bool showDot;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final button = Pressable(
      onTap: onPressed,
      scale: 0.94,
      semanticLabel: tooltip,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: const Color(0xA6111827),
          borderRadius: BorderRadius.circular(size * 0.3),
          border: Border.all(color: const Color(0x17FFFFFF)),
        ),
        child: Stack(
          alignment: Alignment.center,
          children: [
            Icon(icon, size: size * 0.5, color: color),
            if (showDot)
              Positioned(
                top: size * 0.2,
                right: size * 0.2,
                child: Container(
                  width: 8,
                  height: 8,
                  decoration: const BoxDecoration(
                    color: BossColors.rose,
                    shape: BoxShape.circle,
                    boxShadow: [BoxShadow(color: BossColors.rose, blurRadius: 8)],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
    return tooltip == null ? button : Tooltip(message: tooltip!, child: button);
  }
}
