import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/api/api_client.dart';
import '../../data/models.dart';
import '../../data/session_store.dart';
import '../../state/providers.dart';
import '../shell/app_links.dart';

/// The Portal tab: who you are, your workspace, security and sign-out.
class PortalScreen extends ConsumerWidget {
  const PortalScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    final session = ref.watch(sessionProvider);
    final demo = session is SessionActive && session.session.demo;
    return BossPage(
      onRefresh: () async {
        ref.invalidate(homeProvider);
        ref.invalidate(settingsProvider);
        try {
          await ref.read(homeProvider.future);
        } catch (_) {
          // The rows fall back to plain labels.
        }
      },
      children: [
        _ProfileCard(me: me),
        const _Workspace(),
        _Security(demo: demo),
        _About(session: session is SessionActive ? session.session : null, me: me),
        if (demo)
          GlassCard(
            fill: BossColors.violet.withValues(alpha: 0.10),
            borderColor: BossTone.violet.border,
            child: Row(
              children: [
                const Icon(Icons.auto_awesome_outlined, size: 18, color: BossColors.violetSoft),
                const SizedBox(width: 10),
                Expanded(
                  child: Text('You are exploring demo data. Nothing you do here is saved.', style: BossText.body(13, color: BossColors.violetSoft, height: 1.4)),
                ),
              ],
            ),
          ),
        BossButton(
          label: demo ? 'Leave demo' : 'Sign out',
          icon: Icons.logout,
          style: BossButtonStyle.glass,
          tone: BossTone.rose,
          onPressed: () async {
            if (!demo) {
              final ok = await confirmBoss(
                context,
                title: 'Sign out?',
                message: 'You will need your password to sign in again. Punches saved offline stay on this phone until you do.',
                confirmLabel: 'Sign out',
                destructive: true,
              );
              if (!ok) return;
            }
            await ref.read(sessionProvider.notifier).signOut();
          },
        ),
      ],
    );
  }
}

class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.me});

  final Me me;

  @override
  Widget build(BuildContext context) {
    final e = me.employee;
    return GlassCard(
      radius: 28,
      padding: const EdgeInsets.all(20),
      glows: const [
        GlowSpot(Alignment.topRight, BossColors.violet, opacity: 0.26),
        GlowSpot(Alignment.bottomLeft, BossColors.cyan, opacity: 0.16),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              BossAvatar(name: me.displayName, photoUrl: e?.photoUrl, size: 72),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(me.displayName, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.sora(20, weight: FontWeight.w700)),
                    if (e?.title != null) ...[
                      const SizedBox(height: 4),
                      Text(e!.title!, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.body(14, color: BossColors.textSoft, weight: FontWeight.w500)),
                    ],
                    if (e?.department != null)
                      Text(e!.department!, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.bodySm),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (e == null)
            Text('This login is not linked to an employee record.', style: BossText.bodySm)
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                BossChip(label: e.number, icon: Icons.badge_outlined, tone: BossTone.cyan),
                if (e.location != null) BossChip(label: e.location!, icon: Icons.place_outlined, tone: BossTone.neutral, caps: false),
                for (final r in me.roles) BossChip(label: r, tone: BossTone.violet, caps: false),
              ],
            ),
          const SizedBox(height: 16),
          const Divider(),
          const SizedBox(height: 12),
          _Line(icon: Icons.alternate_email, text: me.email),
          const SizedBox(height: 8),
          _Line(icon: Icons.apartment_outlined, text: me.tenant.name),
        ],
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 16, color: BossColors.textDim),
        const SizedBox(width: 10),
        Expanded(child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.mono(12, color: BossColors.textMuted))),
      ],
    );
  }
}

class _Workspace extends ConsumerWidget {
  const _Workspace();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    final home = ref.watch(homeProvider).valueOrNull;
    final waiting = ref.watch(inboxCountProvider);
    final unread = home?.unreadNotifications ?? 0;
    final next = (home?.holidays.isEmpty ?? true) ? null : home!.holidays.first;
    void go(AppDestination d) => AppLinks.open(context, ref, d);

    final rows = <Widget>[
      BossNavRow(
        icon: Icons.beach_access_outlined,
        title: 'Leave',
        subtitle: home == null ? 'Balances and requests' : '${Fmt.days(home.totalLeave)} days available',
        tone: BossTone.violet,
        onTap: () => go(AppDestination.leave),
      ),
      if (me.can.viewPay && !(home?.payHidden ?? false))
        BossNavRow(
          icon: Icons.payments_outlined,
          title: 'Payslips',
          subtitle: home?.lastPayout == null ? 'Your monthly pay' : 'Latest: ${home!.lastPayout!.label}',
          tone: BossTone.mint,
          onTap: () => go(AppDestination.payslips),
        ),
      BossNavRow(
        icon: Icons.fingerprint,
        title: 'Attendance',
        subtitle: 'Calendar, punches and corrections',
        tone: BossTone.cyan,
        onTap: () => go(AppDestination.shift),
      ),
      BossNavRow(
        icon: Icons.celebration_outlined,
        title: 'Holidays',
        subtitle: next == null ? 'This year\'s calendar' : '${next.name}, ${Fmt.inDays(next.inDays ?? 0)}',
        tone: BossTone.amber,
        onTap: () => go(AppDestination.holidays),
      ),
      BossNavRow(
        icon: Icons.notifications_none,
        title: 'Notifications',
        subtitle: unread == 0 ? 'Nothing new' : '$unread unread',
        tone: BossTone.pink,
        trailing: unread == 0 ? null : BossChip(label: '$unread', tone: BossTone.rose, dense: true),
        onTap: () => go(AppDestination.notifications),
      ),
      if (me.can.approvesAnything)
        BossNavRow(
          icon: Icons.assignment_turned_in_outlined,
          title: 'Approvals',
          subtitle: waiting == 0 ? 'Nothing waiting' : '$waiting waiting',
          tone: BossTone.cobalt,
          onTap: () => go(AppDestination.inbox),
        ),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(title: 'My workspace'),
        const SizedBox(height: 12),
        GlassCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          child: Column(
            children: [
              for (var i = 0; i < rows.length; i++) ...[if (i > 0) const Divider(), rows[i]],
            ],
          ),
        ),
      ],
    );
  }
}

class _Security extends ConsumerWidget {
  const _Security({required this.demo});

  final bool demo;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(settingsProvider).valueOrNull ?? const AppSettings();
    final usable = s.biometricsAvailable && !demo;
    final store = defaultTargetPlatform == TargetPlatform.iOS ? 'iOS Keychain' : 'Android Keystore';

    Future<void> toggle(Future<bool> Function(bool) set, bool on) async {
      final ok = await set(on);
      if (!ok && on && context.mounted) showBossToast(context, 'Not confirmed, so this stays off.', tone: ToastTone.warning);
    }

    final notifier = ref.read(settingsProvider.notifier);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(title: 'Security'),
        const SizedBox(height: 12),
        GlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BossSwitchRow(
                icon: Icons.lock_outline,
                tone: BossTone.violet,
                title: 'App lock',
                subtitle: 'Ask for ${s.biometricLabel} when the app opens',
                value: s.appLock,
                onChanged: usable ? (v) => toggle(notifier.setAppLock, v) : null,
              ),
              const SizedBox(height: 12),
              const Divider(),
              const SizedBox(height: 12),
              BossSwitchRow(
                icon: Icons.fingerprint,
                tone: BossTone.cyan,
                title: 'Confirm punches and bulk approvals',
                subtitle: 'Ask for ${s.biometricLabel} before they are sent',
                value: s.biometricConfirm,
                onChanged: usable ? (v) => toggle(notifier.setBiometricConfirm, v) : null,
              ),
              if (!usable) ...[
                const SizedBox(height: 12),
                Text(
                  demo ? 'Not available with demo data.' : 'This phone has no screen lock or biometrics set up.',
                  style: BossText.body(12, color: BossColors.amberSoft),
                ),
              ],
              const SizedBox(height: 14),
              Text(
                'Your password is never stored on this phone. The sign-in token is kept in the $store.',
                style: BossText.body(12, color: BossColors.textDim, height: 1.4),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _About extends StatelessWidget {
  const _About({required this.session, required this.me});

  final Session? session;
  final Me me;

  @override
  Widget build(BuildContext context) {
    final s = session;
    final demo = s == null || s.demo;
    final server = demo ? 'Demo data, no server' : s.baseUrl.replaceFirst('https://', '').replaceFirst('http://', '');
    final rows = [
      ('Company code', demo ? 'demo' : s.company),
      ('Server', server),
      ('Signed in as', me.email),
      ('App version', ApiClient.appVersion),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(title: 'About'),
        const SizedBox(height: 12),
        GlassCard(
          child: Column(
            children: [
              for (var i = 0; i < rows.length; i++) ...[
                if (i > 0) const SizedBox(height: 10),
                Row(
                  children: [
                    Text(rows[i].$1.toUpperCase(), style: BossText.caps(10)),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Text(rows[i].$2, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.right, style: BossText.mono(12, color: BossColors.textSoft)),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
