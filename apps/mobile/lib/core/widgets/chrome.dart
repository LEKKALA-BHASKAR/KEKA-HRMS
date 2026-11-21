import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/boss_colors.dart';
import '../theme/boss_text.dart';
import '../theme/boss_theme.dart';
import 'avatar.dart';
import 'buttons.dart';
import 'chips.dart';
import 'glass.dart';

/// The page canvas: near-black, with three slow patches of violet and cyan
/// light drifting behind everything.
class AuroraBackground extends StatefulWidget {
  const AuroraBackground({super.key, required this.child});

  final Widget child;

  @override
  State<AuroraBackground> createState() => _AuroraBackgroundState();
}

class _AuroraBackgroundState extends State<AuroraBackground> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(seconds: 14));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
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
    return ColoredBox(
      color: BossColors.void_,
      child: Stack(
        fit: StackFit.expand,
        children: [
          RepaintBoundary(
            child: AnimatedBuilder(
              animation: _c,
              builder: (context, _) => CustomPaint(painter: _AuroraPainter(_c.value)),
            ),
          ),
          widget.child,
        ],
      ),
    );
  }
}

class _AuroraPainter extends CustomPainter {
  const _AuroraPainter(this.t);

  final double t;

  void _blob(Canvas canvas, Offset center, double radius, List<Color> colors) {
    final rect = Rect.fromCircle(center: center, radius: radius);
    canvas.drawCircle(
      center,
      radius,
      Paint()..shader = RadialGradient(colors: [...colors, colors.last.withValues(alpha: 0)]).createShader(rect),
    );
  }

  @override
  void paint(Canvas canvas, Size size) {
    final a = t * 2 * math.pi;
    // Top centre: the main violet-to-cyan mesh, wandering a few pixels.
    _blob(
      canvas,
      Offset(size.width / 2 + 22 * math.sin(a), 90 + 16 * math.cos(a)),
      300,
      [const Color(0x387C3AED), const Color(0x1A4F46E5)],
    );
    _blob(
      canvas,
      Offset(size.width * 0.72 + 14 * math.cos(a), 130 + 10 * math.sin(a)),
      210,
      [const Color(0x1F06B6D4)],
    );
    // Bottom right and mid left: fixed, fainter.
    _blob(canvas, Offset(size.width + 30, size.height - 190), 220, [const Color(0x1F0891B2)]);
    _blob(canvas, Offset(-50, size.height * 0.52), 240, [const Color(0x264C1D95)]);
  }

  @override
  bool shouldRepaint(_AuroraPainter old) => old.t != t;
}

/// Where the app's data is coming from right now, shown under the wordmark.
enum SyncState {
  /// Signed in and the last request succeeded.
  live,

  /// A request is in flight.
  syncing,

  /// The server cannot be reached; showing what was loaded before.
  offline,

  /// Sample data, no server.
  demo,
}

/// The fixed bar at the top of every tab: brand mark, sync state,
/// notifications and the signed-in person.
class BossHeader extends StatelessWidget {
  const BossHeader({
    super.key,
    required this.userName,
    this.photoUrl,
    this.sync = SyncState.live,
    this.version,
    this.unread = false,
    this.onNotifications,
    this.onProfile,
  });

  final String userName;
  final String? photoUrl;
  final SyncState sync;

  /// App version for the tag beside the wordmark ("v1.0").
  final String? version;
  final bool unread;
  final VoidCallback? onNotifications;
  final VoidCallback? onProfile;

  /// Total height including the status bar, for padding content below it.
  static double heightOf(BuildContext context) =>
      MediaQuery.paddingOf(context).top + BossSpace.header;

  @override
  Widget build(BuildContext context) {
    final (label, tone) = switch (sync) {
      SyncState.live => ('Live · synced', BossTone.mint),
      SyncState.syncing => ('Syncing', BossTone.cyan),
      SyncState.offline => ('Offline', BossTone.amber),
      SyncState.demo => ('Demo data', BossTone.violet),
    };
    return FrostedBar(
      border: const Border(bottom: BorderSide(color: Color(0x0FFFFFFF))),
      child: Padding(
        padding: EdgeInsets.only(top: MediaQuery.paddingOf(context).top),
        child: SizedBox(
          height: BossSpace.header,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: BossSpace.page),
            child: Row(
              children: [
                // The status line beside it already says live / offline.
                const BrandMark(live: false),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          GradientMask(
                            gradient: const LinearGradient(
                              colors: [Colors.white, Color(0xFFF1F5F9), Color(0xFF94A3B8)],
                            ),
                            child: Text('BOSS HRMS', style: BossText.sora(17, weight: FontWeight.w800)),
                          ),
                          if (version != null) ...[
                            const SizedBox(width: 6),
                            BossBadge(label: 'v$version'),
                          ],
                        ],
                      ),
                      const SizedBox(height: 2),
                      Row(
                        children: [
                          Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(color: tone.soft, shape: BoxShape.circle),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            label.toUpperCase(),
                            style: BossText.caps(10, color: tone.soft.withValues(alpha: 0.9), weight: FontWeight.w500),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                BossIconButton(
                  icon: Icons.notifications_active_outlined,
                  tooltip: 'Notifications',
                  showDot: unread,
                  onPressed: onNotifications,
                ),
                const SizedBox(width: 8),
                Pressable(
                  onTap: onProfile,
                  scale: 0.94,
                  semanticLabel: 'Profile',
                  child: BossAvatar(name: userName, photoUrl: photoUrl, size: 36, online: sync == SyncState.live),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The BOSS logo (assets/brand/logo.png): a rounded tile with a soft violet
/// glow and, where the app is live, a pulsing dot at its corner. Used in the
/// header, on sign-in and on the splash, so the logo changes in one place.
class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 40, this.live = true});

  static const asset = 'assets/brand/logo.png';

  final double size;
  final bool live;

  @override
  Widget build(BuildContext context) {
    final px = (size * MediaQuery.devicePixelRatioOf(context)).ceil();
    return Semantics(
      label: 'BOSS',
      image: true,
      child: SizedBox(
        width: size,
        height: size,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(size * 0.24),
                boxShadow: [BoxShadow(color: const Color(0x668B5CF6), blurRadius: size * 0.45, spreadRadius: -size * 0.08)],
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(size * 0.24),
                child: Image.asset(asset, width: size, height: size, fit: BoxFit.cover, cacheWidth: px, filterQuality: FilterQuality.medium),
              ),
            ),
            if (live)
              Positioned(
                right: -3,
                bottom: -3,
                child: PulseDot(color: BossColors.cyanBright, size: (size * 0.25).clamp(8, 14)),
              ),
          ],
        ),
      ),
    );
  }
}

/// One destination in the dock.
@immutable
class DockItem {
  const DockItem(this.icon, this.label, {this.activeIcon});

  final IconData icon;
  final IconData? activeIcon;
  final String label;
}

/// The floating navigation dock: four tabs around a raised AI orb.
class BossNavDock extends StatelessWidget {
  const BossNavDock({
    super.key,
    required this.index,
    required this.onSelect,
    this.inboxCount = 0,
  });

  /// 0 Home, 1 Shift, 2 AI BOSS, 3 Inbox, 4 Portal.
  final int index;
  final ValueChanged<int> onSelect;
  final int inboxCount;

  static const items = [
    DockItem(Icons.grid_view_outlined, 'Home', activeIcon: Icons.grid_view_rounded),
    DockItem(Icons.fingerprint, 'Shift'),
    DockItem(Icons.smart_toy_outlined, 'AI BOSS', activeIcon: Icons.smart_toy),
    DockItem(Icons.assignment_turned_in_outlined, 'Inbox', activeIcon: Icons.assignment_turned_in),
    DockItem(Icons.badge_outlined, 'Portal', activeIcon: Icons.badge),
  ];

  @override
  Widget build(BuildContext context) {
    final bottom = math.max(MediaQuery.paddingOf(context).bottom, 12.0);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SizedBox(
          height: 84,
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.bottomCenter,
            children: [
              FrostedBar(
                radius: BorderRadius.circular(999),
                color: const Color(0xD90B0F1C),
                border: Border.all(color: const Color(0x1AFFFFFF)),
                sigma: 28,
                shadows: const [BoxShadow(color: Color(0xCC000000), blurRadius: 40, offset: Offset(0, 12))],
                child: SizedBox(
                  height: 62,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    child: Row(
                      children: [
                        Expanded(child: _tab(0)),
                        Expanded(child: _tab(1)),
                        // The orb floats above this gap; its label sits in it.
                        Expanded(
                          child: Pressable(
                            onTap: () => onSelect(2),
                            semanticLabel: 'AI BOSS',
                            child: Align(
                              alignment: const Alignment(0, 0.72),
                              child: Text(
                                'AI BOSS',
                                style: BossText.caps(9,
                                    color: index == 2 ? BossColors.cyanSoft : BossColors.cyanSoft.withValues(alpha: 0.8),
                                    weight: FontWeight.w700),
                              ),
                            ),
                          ),
                        ),
                        Expanded(child: _tab(3)),
                        Expanded(child: _tab(4)),
                      ],
                    ),
                  ),
                ),
              ),
              Positioned(
                top: 0,
                child: Pressable(
                  onTap: () => onSelect(2),
                  scale: 0.93,
                  child: _Orb(active: index == 2),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tab(int i) {
    final item = items[i];
    final active = index == i;
    final color = active ? BossColors.cyanSoft : BossColors.textDim;
    return Pressable(
      onTap: () => onSelect(i),
      scale: 0.92,
      semanticLabel: item.label,
      child: SizedBox(
        height: 62,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Icon(
                  active ? (item.activeIcon ?? item.icon) : item.icon,
                  size: 22,
                  color: color,
                  shadows: active ? const [Shadow(color: Color(0x9906B6D4), blurRadius: 10)] : null,
                ),
                if (i == 3 && inboxCount > 0)
                  Positioned(
                    top: -5,
                    right: -9,
                    child: Container(
                      constraints: const BoxConstraints(minWidth: 16),
                      height: 16,
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: BossColors.rose,
                        borderRadius: BorderRadius.circular(8),
                        boxShadow: const [BoxShadow(color: BossColors.rose, blurRadius: 6)],
                      ),
                      child: Text(
                        inboxCount > 99 ? '99+' : '$inboxCount',
                        style: BossText.mono(9, color: Colors.white, weight: FontWeight.w700, height: 1),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              item.label,
              style: BossText.mono(9, color: color, weight: active ? FontWeight.w700 : FontWeight.w500),
            ),
            const SizedBox(height: 3),
            // The spotlight dot under the active tab.
            AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              width: 4,
              height: 4,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: active ? BossColors.cyanBright : Colors.transparent,
                boxShadow: active ? const [BoxShadow(color: BossColors.cyanNeon, blurRadius: 6)] : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Orb extends StatelessWidget {
  const _Orb({required this.active});

  final bool active;

  @override
  Widget build(BuildContext context) {
    return AnimatedScale(
      scale: active ? 1.06 : 1,
      duration: const Duration(milliseconds: 220),
      curve: Curves.easeOutBack,
      child: GradientRim(
        circle: true,
        thickness: 2,
        inner: const Color(0xFF0B0F1E),
        glow: Color(active ? 0xB3A855F7 : 0x80A855F7),
        child: SizedBox(
          width: 52,
          height: 52,
          child: DecoratedBox(
            decoration: const BoxDecoration(
              shape: BoxShape.circle,
              gradient: LinearGradient(
                begin: Alignment.bottomLeft,
                end: Alignment.topRight,
                colors: [Color(0x3306B6D4), Color(0x4DA855F7)],
              ),
            ),
            child: Center(
              child: GradientMask(
                gradient: const LinearGradient(colors: [BossColors.cyanSoft, Colors.white, Color(0xFFD8B4FE)]),
                child: Icon(active ? Icons.smart_toy : Icons.smart_toy_outlined, size: 26, color: Colors.white),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
