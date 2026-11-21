import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/boss_colors.dart';

/// How the orb is behaving.
enum OrbMood {
  /// Present and calm: slow breathing.
  idle,

  /// Hearing the person: reacts to their voice.
  listening,

  /// Working something out.
  thinking,

  /// Talking: pulses with its own voice.
  speaking,

  /// Something was just done.
  success,

  /// Something needs attention (a refusal, no signal).
  alert,
}

/// The assistant's presence: a living orb drawn in code.
///
/// The same widget is used at three sizes: in the dock (about 52), in the
/// header of the chat layout (about 40) and as the centrepiece of the voice
/// layout (about 132). It runs its own animation; the parent only says what
/// mood it is in.
///
/// PLACEHOLDER: a still gradient disc. The orb work package replaces the
/// drawing; the constructor is the contract and stays.
class AssistantOrb extends StatelessWidget {
  const AssistantOrb({
    super.key,
    required this.size,
    this.mood = OrbMood.idle,
    this.level,
    this.power,
    this.onTap,
    this.semanticLabel,
  });

  /// Diameter of the orb's body. Its glow may paint up to 0.5 × [size]
  /// beyond that on every side without affecting layout.
  final double size;

  final OrbMood mood;

  /// 0..1, the loudness to react to while listening or speaking.
  final ValueListenable<double>? level;

  /// 0 is switched off (a dark point), 1 fully alive. Driven by the overlay's
  /// summon and dismiss so the orb powers up and powers down with them.
  /// Null means fully alive.
  final Animation<double>? power;

  final VoidCallback? onTap;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: onTap != null,
      label: semanticLabel,
      child: GestureDetector(
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: SizedBox(
          width: size,
          height: size,
          child: const DecoratedBox(
            decoration: BoxDecoration(shape: BoxShape.circle, gradient: BossColors.haloGradient),
          ),
        ),
      ),
    );
  }
}
