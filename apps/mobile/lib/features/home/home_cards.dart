import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/hrms_repository.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import '../inbox/approval_actions.dart';
import '../shell/app_links.dart';

/// Turns "#8B5CF6" into a colour; null when it does not parse.
Color? parseHex(String? hex) {
  if (hex == null) return null;
  final h = hex.replaceFirst('#', '');
  if (h.length != 6) return null;
  final v = int.tryParse(h, radix: 16);
  return v == null ? null : Color(0xFF000000 | v);
}

/// Colours for leave balances that HR gave no colour.
const balanceTones = [BossTone.violet, BossTone.cyan, BossTone.pink, BossTone.mint, BossTone.amber];

// ---------------------------------------------------------------------------
//  Greeting
// ---------------------------------------------------------------------------

class GreetingBanner extends StatelessWidget {
  const GreetingBanner({super.key, required this.me, required this.data});

  final Me me;
  final HomeData data;

  @override
  Widget build(BuildContext context) {
    final t = data.attendance;
    final (String status, BossTone tone, bool pulse) = t.isClockedIn
        ? ('On shift', BossTone.mint, true)
        : t.hasPunchedToday
            ? ('Clocked out', BossTone.neutral, false)
            : ('Not started', BossTone.amber, false);
    final role = [me.employee?.title, me.employee?.department].whereType<String>().join(' · ');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            if (data.location != null)
              Flexible(child: BossChip(label: data.location!, icon: Icons.satellite_alt_outlined)),
            const Spacer(),
            BossChip(
              label: Fmt.dayShort(DateTime.now()),
              tone: BossTone.neutral,
              icon: Icons.calendar_month_outlined,
              caps: false,
            ),
          ],
        ),
        const SizedBox(height: 14),
        Text(me.tenant.name.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.caps(11, letterSpacing: 0.18)),
        const SizedBox(height: 2),
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(
              child: Text(
                '${Fmt.greeting(DateTime.now())}, ${me.firstName}',
                style: BossText.display,
              ),
            ),
            const SizedBox(width: 8),
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: BossChip(label: status, tone: tone, pulse: pulse, dot: !pulse),
            ),
          ],
        ),
        if (role.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(role, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(12, color: BossColors.textMuted, weight: FontWeight.w500)),
        ],
      ],
    );
  }
}

// ---------------------------------------------------------------------------
//  Quick actions
// ---------------------------------------------------------------------------

class QuickActions extends ConsumerWidget {
  const QuickActions({super.key, required this.data});

  final HomeData data;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final next = data.holidays.isEmpty ? null : data.holidays.first;
    final pods = <_Pod>[
      _Pod(Icons.event_available_outlined, 'Apply Leave', '${Fmt.days(data.totalLeave)}d left', BossTone.violet, AppDestination.applyLeave),
      if (!data.payHidden)
        _Pod(
          Icons.payments_outlined,
          'Payslip',
          data.lastPayout == null ? 'History' : '${_short(data.lastPayout!.label)} ready',
          BossTone.mint,
          AppDestination.payslips,
        ),
      const _Pod(Icons.edit_calendar_outlined, 'Fix a day', 'Regularize', BossTone.amber, AppDestination.regularize),
      const _Pod(Icons.home_work_outlined, 'Work from home', 'Request', BossTone.cyan, AppDestination.requestWfh),
      _Pod(Icons.celebration_outlined, 'Holidays', next?.inDays == null ? 'Calendar' : Fmt.inDays(next!.inDays!), BossTone.pink, AppDestination.holidays),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(title: 'Quick actions'),
        const SizedBox(height: 12),
        SizedBox(
          height: 126,
          child: OverflowBox(
            // Bleed to the screen edges so the row scrolls under them.
            maxWidth: MediaQuery.sizeOf(context).width,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: BossSpace.page),
              itemCount: pods.length,
              separatorBuilder: (context, i) => const SizedBox(width: 12),
              itemBuilder: (context, i) => _PodTile(pod: pods[i], onTap: () => AppLinks.open(context, ref, pods[i].to)),
            ),
          ),
        ),
      ],
    );
  }
}

String _short(String monthLabel) {
  final w = monthLabel.split(' ').first;
  return w.length > 3 ? w.substring(0, 3) : w;
}

class _Pod {
  const _Pod(this.icon, this.label, this.chip, this.tone, this.to);

  final IconData icon;
  final String label;
  final String chip;
  final BossTone tone;
  final AppDestination to;
}

class _PodTile extends StatelessWidget {
  const _PodTile({required this.pod, required this.onTap});

  final _Pod pod;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 108,
      child: GlassCard(
        onTap: onTap,
        padding: const EdgeInsets.fromLTRB(8, 14, 8, 12),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [pod.tone.base.withValues(alpha: 0.22), pod.tone.base.withValues(alpha: 0.08)],
                ),
                border: Border.all(color: pod.tone.border),
              ),
              child: Icon(pod.icon, size: 22, color: pod.tone.soft),
            ),
            Column(
              children: [
                Text(pod.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.sora(12, weight: FontWeight.w600)),
                const SizedBox(height: 4),
                BossChip(label: pod.chip, tone: pod.tone, caps: false, dense: true),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
//  This month
// ---------------------------------------------------------------------------

class MonthBento extends ConsumerWidget {
  const MonthBento({super.key, required this.data});

  final HomeData data;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    void go(AppDestination d) => AppLinks.open(context, ref, d);
    final showPay = !data.payHidden && data.lastPayout != null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(title: 'This month', caption: data.punctuality.monthLabel),
        const SizedBox(height: 12),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(child: _LeaveTile(data: data, onTap: () => go(AppDestination.leave))),
              const SizedBox(width: 12),
              Expanded(child: _PunctualityTile(p: data.punctuality, onTap: () => go(AppDestination.shift))),
            ],
          ),
        ),
        const SizedBox(height: 12),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(child: _QueueTile(queue: data.queue, onTap: () => go(AppDestination.inbox))),
              const SizedBox(width: 12),
              Expanded(
                child: showPay
                    ? _PayTile(payout: data.lastPayout!, onTap: () => go(AppDestination.payslips))
                    : _RequestsTile(requests: data.myRequests, onTap: () => go(AppDestination.leave)),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.label, required this.trailing, required this.children, this.onTap});

  final String label;
  final Widget trailing;
  final List<Widget> children;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.caps(10.5, letterSpacing: 0.06))),
              trailing,
            ],
          ),
          const SizedBox(height: 10),
          ...children,
        ],
      ),
    );
  }
}

class _LeaveTile extends StatelessWidget {
  const _LeaveTile({required this.data, required this.onTap});

  final HomeData data;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final b = data.balances;
    final grand = b.fold<double>(0, (s, x) => s + x.total);
    Color colorAt(int i) => parseHex(b[i].colorHex) ?? balanceTones[i % balanceTones.length].soft;
    return _Tile(
      label: 'Leave balance',
      onTap: onTap,
      trailing: const IconTile(icon: Icons.flight_takeoff, tone: BossTone.violet),
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Flexible(child: Text(Fmt.days(data.totalLeave), maxLines: 1, style: BossText.metric)),
            const SizedBox(width: 6),
            Text('DAYS', style: BossText.mono(12, color: BossColors.violetSoft)),
          ],
        ),
        const SizedBox(height: 10),
        NeonBar(segments: [
          for (var i = 0; i < b.length; i++)
            NeonSegment(
              grand <= 0 ? 0 : b[i].available / grand,
              color: colorAt(i),
              gradient: i == 0 ? const LinearGradient(colors: [BossColors.violet, BossColors.indigo]) : null,
            ),
        ]),
        const SizedBox(height: 8),
        Wrap(
          spacing: 10,
          runSpacing: 2,
          children: [
            for (var i = 0; i < b.length && i < 3; i++)
              Text('${b[i].code}: ${Fmt.days(b[i].available)}d', style: BossText.mono(10, color: colorAt(i))),
          ],
        ),
        if (b.isEmpty) Text('No leave types assigned yet', style: BossText.bodySm),
      ],
    );
  }
}

class _PunctualityTile extends StatelessWidget {
  const _PunctualityTile({required this.p, required this.onTap});

  final Punctuality p;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return _Tile(
      label: 'Punctuality',
      onTap: onTap,
      trailing: const IconTile(icon: Icons.verified_outlined, tone: BossTone.cyan),
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Flexible(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(p.onTimePct == null ? '—' : '${p.onTimePct!.toStringAsFixed(1)}%', style: BossText.metric),
              ),
            ),
          ],
        ),
        const SizedBox(height: 2),
        Text('ON TIME', style: BossText.caps(9.5, color: BossColors.cyanSoft)),
        const SizedBox(height: 4),
        Text('${p.present} present · ${p.late} late', maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.mono(11, color: BossColors.textMuted)),
        if (p.avgMinutes != null) ...[
          const SizedBox(height: 10),
          FactPill(label: 'Avg ${Fmt.hoursMinutes(p.avgMinutes!)}/day', tone: BossTone.mint, icon: Icons.timelapse),
        ],
      ],
    );
  }
}

class _QueueTile extends StatelessWidget {
  const _QueueTile({required this.queue, required this.onTap});

  final ActionQueue queue;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final n = queue.count;
    return _Tile(
      label: 'Waiting on you',
      onTap: onTap,
      trailing: n > 0 ? const PulseDot(color: BossColors.rose, size: 9) : const IconTile(icon: Icons.task_alt, tone: BossTone.mint),
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Text(n.toString().padLeft(2, '0'), style: BossText.metric),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                n > 0 ? 'TO REVIEW' : 'ALL CLEAR',
                maxLines: 1,
                style: BossText.caps(10, color: n > 0 ? BossColors.roseSoft : BossColors.mintBright, weight: FontWeight.w700),
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          n == 0 ? 'Nothing needs your decision' : queue.lines.map((l) => l.label).join(' & '),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: BossText.body(11, color: BossColors.textDim),
        ),
        if (queue.people.isNotEmpty) ...[
          const SizedBox(height: 10),
          AvatarStack(
            people: [for (final p in queue.people) (name: p.name, photoUrl: p.photoUrl)],
            total: n,
            max: 2,
          ),
        ],
      ],
    );
  }
}

class _PayTile extends StatelessWidget {
  const _PayTile({required this.payout, required this.onTap});

  final Payout payout;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return _Tile(
      label: 'Last payout',
      onTap: onTap,
      trailing: const IconTile(icon: Icons.account_balance_outlined, tone: BossTone.mint),
      children: [
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(Fmt.inr(payout.netPay), style: BossText.sora(22, weight: FontWeight.w800)),
        ),
        const SizedBox(height: 4),
        Text(
          [payout.label, if (payout.paidOn != null) 'Paid ${Fmt.dayMonth(payout.paidOn!)}'].join(' · '),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: BossText.mono(10.5, color: BossColors.textDim),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Text('View payslip', style: BossText.mono(11, color: BossColors.cyanBright)),
            const SizedBox(width: 2),
            const Icon(Icons.arrow_forward, size: 13, color: BossColors.cyanBright),
          ],
        ),
      ],
    );
  }
}

class _RequestsTile extends StatelessWidget {
  const _RequestsTile({required this.requests, required this.onTap});

  final List<MyRequest> requests;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return _Tile(
      label: 'My requests',
      onTap: onTap,
      trailing: const IconTile(icon: Icons.pending_actions_outlined, tone: BossTone.amber),
      children: [
        Text(requests.length.toString().padLeft(2, '0'), style: BossText.metric),
        const SizedBox(height: 4),
        Text(
          requests.isEmpty ? 'Nothing waiting on others' : requests.first.title,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: BossText.body(11, color: BossColors.textDim),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
//  Approvals
// ---------------------------------------------------------------------------

class ApprovalPreviewCard extends ConsumerStatefulWidget {
  const ApprovalPreviewCard({super.key, required this.item});

  final ApprovalItem item;

  @override
  ConsumerState<ApprovalPreviewCard> createState() => _ApprovalPreviewCardState();
}

class _ApprovalPreviewCardState extends ConsumerState<ApprovalPreviewCard> {
  bool _busy = false;

  Future<void> _approve() async {
    setState(() => _busy = true);
    try {
      await decideApprovals(context, ref, [widget.item], approve: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.item;
    final detail = item.details.isEmpty ? null : item.details.first;
    return GlassCard(
      borderColor: item.urgent ? BossColors.rose.withValues(alpha: 0.35) : null,
      glows: const [GlowSpot(Alignment.topRight, BossColors.violet, opacity: 0.14)],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              BossAvatar(name: item.employee.name, photoUrl: item.employee.photoUrl, size: 44),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(item.employee.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.sora(15, weight: FontWeight.w700)),
                        ),
                        if (item.urgent) ...[const SizedBox(width: 6), const BossBadge(label: 'URGENT', tone: BossTone.rose)],
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(item.employee.subtitle, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.bodySm),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 120),
                child: BossChip(label: item.title, tone: BossTone.violet, caps: false, dense: true),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: BossColors.well,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: BossColors.stroke),
            ),
            child: Row(
              children: [
                const Icon(Icons.calendar_month_outlined, size: 16, color: BossColors.cyanSoft),
                const SizedBox(width: 8),
                Expanded(child: Text(item.dates ?? item.categoryLabel, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.mono(12, color: BossColors.textSoft))),
                if (detail != null) ...[
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      '${detail.label}: ${detail.value}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.right,
                      style: BossText.mono(11, color: BossColors.textDim),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: BossButton(
                  label: 'Details',
                  icon: Icons.description_outlined,
                  style: BossButtonStyle.glass,
                  tone: BossTone.neutral,
                  height: 44,
                  onPressed: _busy ? null : () => AppLinks.open(context, ref, AppDestination.inbox),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: BossButton(
                  label: 'Approve',
                  icon: Icons.check_circle_outline,
                  style: BossButtonStyle.solid,
                  tone: BossTone.mint,
                  height: 44,
                  loading: _busy,
                  onPressed: item.canDecide && !_busy ? _approve : null,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
//  Announcements, holidays, requests
// ---------------------------------------------------------------------------

class AnnouncementFeature extends ConsumerStatefulWidget {
  const AnnouncementFeature({super.key, required this.item});

  final Announcement item;

  @override
  ConsumerState<AnnouncementFeature> createState() => _AnnouncementFeatureState();
}

class _AnnouncementFeatureState extends ConsumerState<AnnouncementFeature> {
  bool _busy = false;

  Future<void> _ack() async {
    setState(() => _busy = true);
    try {
      final r = await ref.read(repositoryProvider).acknowledgeAnnouncement(widget.item.id);
      if (!mounted) return;
      showBossToast(context, r.message, tone: r.ok ? ToastTone.success : ToastTone.error);
      if (r.ok) ref.invalidate(homeProvider);
    } on ApiException catch (e) {
      if (mounted) showBossToast(context, e.message, tone: ToastTone.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.item;
    return GlassCard(
      radius: 20,
      borderColor: BossColors.violet.withValues(alpha: 0.45),
      padding: const EdgeInsets.all(18),
      glows: const [
        GlowSpot(Alignment.topLeft, BossColors.violet, opacity: 0.22),
        GlowSpot(Alignment.bottomRight, BossColors.cyan, opacity: 0.14),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              BossChip(label: a.pinned ? 'Pinned' : 'Announcement', tone: BossTone.cyan),
              const Spacer(),
              const Icon(Icons.schedule, size: 13, color: BossColors.textDim),
              const SizedBox(width: 4),
              Text(a.dateLabel, style: BossText.mono(11)),
            ],
          ),
          const SizedBox(height: 12),
          Text(a.title, style: BossText.sora(16, weight: FontWeight.w700, height: 1.3)),
          const SizedBox(height: 6),
          Text(a.excerpt, maxLines: 4, overflow: TextOverflow.ellipsis, style: BossText.body(13, color: BossColors.textMuted, height: 1.45)),
          if (a.needsAck) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(child: Text('HR asked everyone to acknowledge this.', style: BossText.mono(10, color: BossColors.textDim))),
                const SizedBox(width: 8),
                Pressable(
                  onTap: _busy ? null : _ack,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(999),
                      boxShadow: const [BoxShadow(color: Color(0x40FFFFFF), blurRadius: 14, spreadRadius: -4)],
                    ),
                    child: _busy
                        ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: BossColors.obsidian))
                        : Text('Acknowledge', style: BossText.sora(12, weight: FontWeight.w700, color: BossColors.obsidian)),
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

class AnnouncementRow extends StatelessWidget {
  const AnnouncementRow({super.key, required this.item});

  final Announcement item;

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      padding: const EdgeInsets.all(14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const IconTile(icon: Icons.campaign_outlined, tone: BossTone.cobalt, size: 36, radius: 10, bordered: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.cardTitle),
                const SizedBox(height: 3),
                Text(item.excerpt, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.bodySm),
                const SizedBox(height: 4),
                Text(item.dateLabel, style: BossText.mono(10, color: BossColors.textFaint)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class HolidayStrip extends ConsumerWidget {
  const HolidayStrip({super.key, required this.holiday});

  final Holiday holiday;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final n = holiday.inDays ?? holiday.date.difference(DateTime.now()).inDays;
    final (String big, String small) = switch (n) {
      <= 0 => ('', 'TODAY'),
      1 => ('', 'TOMORROW'),
      _ => ('$n', 'DAYS'),
    };
    return GlassCard(
      onTap: () => AppLinks.open(context, ref, AppDestination.holidays),
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          const IconTile(icon: Icons.celebration_outlined, tone: BossTone.amber, size: 44, radius: 12, bordered: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(holiday.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.cardTitle),
                const SizedBox(height: 2),
                Text(
                  '${Fmt.dayLong(holiday.date)}${holiday.optional ? ' · Optional' : ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: BossText.mono(11),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              if (big.isNotEmpty) Text(big, style: BossText.sora(20, weight: FontWeight.w800, color: BossColors.amberSoft)),
              Text(small, style: BossText.caps(9, color: BossColors.amberSoft.withValues(alpha: big.isEmpty ? 1 : 0.7))),
            ],
          ),
        ],
      ),
    );
  }
}

class MyRequestRow extends StatelessWidget {
  const MyRequestRow({super.key, required this.request});

  final MyRequest request;

  @override
  Widget build(BuildContext context) {
    final tone = switch (request.kind) {
      'leave' => BossTone.violet,
      'attendance' => BossTone.cyan,
      'expense' => BossTone.mint,
      _ => BossTone.amber,
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        children: [
          SizedBox(width: 86, child: Align(alignment: Alignment.centerLeft, child: BossChip(label: request.kindLabel, tone: tone, dense: true))),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(request.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(13, weight: FontWeight.w600, color: BossColors.text)),
                Text('${request.meta} · ${request.status}', maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.mono(10.5)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
