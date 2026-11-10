import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import '../shift/punch_flow.dart';

/// The hero card: today's work session on the dial, with check in / out.
class SessionCard extends ConsumerStatefulWidget {
  const SessionCard({super.key, required this.today});

  final AttendanceToday today;

  @override
  ConsumerState<SessionCard> createState() => _SessionCardState();
}

enum _Busy { none, primary, breakOut }

class _SessionCardState extends ConsumerState<SessionCard> {
  _Busy _busy = _Busy.none;

  Future<void> _punch({required bool isIn, String? comment, required _Busy which}) async {
    if (_busy != _Busy.none) return;
    setState(() => _busy = which);
    try {
      await PunchFlow.run(context, ref, isIn: isIn, comment: comment);
    } finally {
      if (mounted) setState(() => _busy = _Busy.none);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.today;
    final shift = t.shift;
    final clockedIn = t.isClockedIn;
    final offline = ref.watch(pendingOfflinePunchesProvider).valueOrNull ?? 0;
    final busy = _busy != _Busy.none;

    return GlassCard(
      radius: 28,
      padding: const EdgeInsets.all(20),
      glows: const [
        GlowSpot(Alignment.topRight, BossColors.cyan, opacity: 0.22),
        GlowSpot(Alignment.bottomLeft, BossColors.violet, opacity: 0.22),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              PulseDot(color: BossColors.cyanBright, size: 8, animate: clockedIn),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  t.policy.requireLocation ? 'GEO-FENCED SESSION' : 'WORK SESSION',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: BossText.caps(11, color: BossColors.cyanSoft),
                ),
              ),
              if (shift != null)
                Flexible(
                  child: FactPill(label: shift.name, icon: Icons.schedule),
                ),
            ],
          ),
          const SizedBox(height: 12),
          const Divider(),
          const SizedBox(height: 8),
          Center(
            child: EverySecond(
              builder: (context, now) => SessionDial(
                progress: t.progressAt(now),
                active: clockedIn,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 6,
                          height: 6,
                          decoration: const BoxDecoration(color: BossColors.cyanBright, shape: BoxShape.circle),
                        ),
                        const SizedBox(width: 5),
                        Text('LIVE WORK LOG', style: BossText.caps(9)),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      Fmt.clock(t.workedAt(now)),
                      style: BossText.mono(30, weight: FontWeight.w800, color: Colors.white).copyWith(
                        shadows: const [Shadow(color: Color(0x4DFFFFFF), blurRadius: 20)],
                      ),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          t.firstIn != null
                              ? 'IN ${Fmt.time(t.firstIn!)}'
                              : shift != null
                                  ? '${Fmt.minuteOfDay(shift.startMinute)} – ${Fmt.minuteOfDay(shift.endMinute)}'
                                  : 'NOT STARTED',
                          style: BossText.mono(10),
                        ),
                        if (t.firstIn != null) ...[
                          const SizedBox(width: 6),
                          EqualizerBars(active: clockedIn),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 8),
          if (clockedIn)
            Row(
              children: [
                Expanded(
                  child: BossButton(
                    label: 'Break',
                    icon: Icons.coffee_outlined,
                    style: BossButtonStyle.glass,
                    tone: BossTone.amber,
                    iconTile: true,
                    loading: _busy == _Busy.breakOut,
                    onPressed: busy ? null : () => _punch(isIn: false, comment: 'Break', which: _Busy.breakOut),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: BossButton(
                    label: 'Check out',
                    icon: Icons.logout,
                    style: BossButtonStyle.rim,
                    loading: _busy == _Busy.primary,
                    onPressed: busy ? null : () => _punch(isIn: false, which: _Busy.primary),
                  ),
                ),
              ],
            )
          else
            BossButton(
              label: t.hasPunchedToday ? 'Resume' : 'Check in',
              icon: Icons.login,
              loading: _busy == _Busy.primary,
              onPressed: busy ? null : () => _punch(isIn: true, which: _Busy.primary),
            ),
          if (offline > 0) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                const Icon(Icons.cloud_off_outlined, size: 15, color: BossColors.amberSoft),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    '$offline ${offline == 1 ? 'punch' : 'punches'} saved offline, will send when online',
                    style: BossText.body(12, color: BossColors.amberSoft),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
