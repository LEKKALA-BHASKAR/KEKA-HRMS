import 'package:flutter/material.dart';

import '../theme/boss_colors.dart';
import '../theme/boss_text.dart';

/// Turns a photo path from the server into something that can be loaded.
///
/// Employee photos live behind the same sign-in as everything else, so a bare
/// `Image.network` would be refused. Whoever owns the session installs one of
/// these above the app and attaches the credentials.
class BossImageScope extends InheritedWidget {
  const BossImageScope({super.key, required this.resolve, required super.child});

  /// Returns null when the photo cannot be shown (signed out, demo data).
  final ImageProvider? Function(String url) resolve;

  static ImageProvider? resolveIn(BuildContext context, String? url) {
    if (url == null || url.isEmpty) return null;
    final scope = context.dependOnInheritedWidgetOfExactType<BossImageScope>();
    return scope?.resolve(url);
  }

  @override
  bool updateShouldNotify(BossImageScope oldWidget) => oldWidget.resolve != resolve;
}

/// A person: their photo, or their initials on a colour derived from their
/// name so the same colleague always gets the same colour.
class BossAvatar extends StatelessWidget {
  const BossAvatar({
    super.key,
    required this.name,
    this.photoUrl,
    this.size = 40,
    this.ring = true,
    this.online = false,
  });

  final String name;
  final String? photoUrl;
  final double size;

  /// The gradient halo around the picture.
  final bool ring;

  /// A mint presence dot at the bottom right.
  final bool online;

  static const _palettes = [
    [Color(0xFF7C3AED), Color(0xFF22D3EE)],
    [Color(0xFF0891B2), Color(0xFF6366F1)],
    [Color(0xFFDB2777), Color(0xFF8B5CF6)],
    [Color(0xFF059669), Color(0xFF06B6D4)],
    [Color(0xFFD97706), Color(0xFFEC4899)],
    [Color(0xFF2563EB), Color(0xFFA855F7)],
  ];

  static String initialsOf(String name) {
    final parts = name.split(' ').map((p) => p.trim()).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first.characters.first.toUpperCase();
    return (parts.first.characters.first + parts.last.characters.first).toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final image = BossImageScope.resolveIn(context, photoUrl);
    final palette = _palettes[name.hashCode.abs() % _palettes.length];
    final pad = ring ? (size >= 36 ? 1.5 : 1.0) : 0.0;
    final inner = size - pad * 2;

    final Widget initials = Container(
      width: inner,
      height: inner,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [palette[0].withValues(alpha: 0.55), palette[1].withValues(alpha: 0.35)],
        ),
        color: BossColors.obsidian,
      ),
      child: Text(
        initialsOf(name),
        style: BossText.sora(inner * 0.36, weight: FontWeight.w700, letterSpacing: 0),
      ),
    );

    final Widget face = image == null
        ? initials
        : ClipOval(
            child: Image(
              image: image,
              width: inner,
              height: inner,
              fit: BoxFit.cover,
              errorBuilder: (context, error, stack) => initials,
              frameBuilder: (context, child, frame, sync) => frame == null && !sync ? initials : child,
            ),
          );

    return Semantics(
      label: name,
      image: true,
      child: SizedBox(
        width: size,
        height: size,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Container(
              width: size,
              height: size,
              padding: EdgeInsets.all(pad),
              decoration: ring
                  ? const BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: BossColors.haloGradient,
                      boxShadow: [BoxShadow(color: Color(0x5506B6D4), blurRadius: 12, spreadRadius: -2)],
                    )
                  : null,
              child: DecoratedBox(
                decoration: const BoxDecoration(shape: BoxShape.circle, color: BossColors.obsidian),
                child: face,
              ),
            ),
            if (online)
              Positioned(
                right: -1,
                bottom: -1,
                child: Container(
                  width: size * 0.3,
                  height: size * 0.3,
                  padding: const EdgeInsets.all(2),
                  decoration: const BoxDecoration(color: BossColors.obsidian, shape: BoxShape.circle),
                  child: const DecoratedBox(
                    decoration: BoxDecoration(color: BossColors.mintBright, shape: BoxShape.circle),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// A short overlapping row of faces with a "+N" for the rest.
class AvatarStack extends StatelessWidget {
  const AvatarStack({super.key, required this.people, this.size = 24, this.max = 3, this.total});

  /// (name, photoUrl) pairs.
  final List<({String name, String? photoUrl})> people;
  final double size;
  final int max;

  /// How many people there are in all, when [people] is only the first few.
  final int? total;

  @override
  Widget build(BuildContext context) {
    final shown = people.take(max).toList();
    final extra = (total ?? people.length) - shown.length;
    final step = size * 0.68;
    final count = shown.length + (extra > 0 ? 1 : 0);
    if (count == 0) return SizedBox(height: size);
    return SizedBox(
      height: size,
      width: step * (count - 1) + size,
      child: Stack(
        children: [
          for (var i = 0; i < shown.length; i++)
            Positioned(
              left: step * i,
              child: BossAvatar(name: shown[i].name, photoUrl: shown[i].photoUrl, size: size),
            ),
          if (extra > 0)
            Positioned(
              left: step * shown.length,
              child: Container(
                width: size,
                height: size,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: const Color(0xFF1E293B),
                  shape: BoxShape.circle,
                  border: Border.all(color: const Color(0x33FFFFFF)),
                ),
                child: Text('+$extra', style: BossText.mono(size * 0.36, color: BossColors.cyanSoft, weight: FontWeight.w700)),
              ),
            ),
        ],
      ),
    );
  }
}
