import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';

/// Your notifications. Opening the screen marks them read after a moment,
/// which clears the dot in the header.
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  Timer? _markTimer;

  /// Rows unread when the screen opened keep their highlight until it closes,
  /// so marking them read does not make the list jump.
  final Set<String> _seenUnread = {};

  @override
  void dispose() {
    _markTimer?.cancel();
    super.dispose();
  }

  Future<void> _markRead() async {
    try {
      await ref.read(repositoryProvider).markNotificationsRead();
      ref.invalidate(homeProvider);
    } catch (_) {
      // They stay unread; nothing to tell the person.
    }
  }

  static (BossTone, IconData) _kind(String kind) => switch (kind) {
        'LEAVE' => (BossTone.violet, Icons.event_available_outlined),
        'ATTENDANCE' => (BossTone.cyan, Icons.schedule),
        'PAYROLL' => (BossTone.mint, Icons.payments_outlined),
        'HELPDESK' => (BossTone.amber, Icons.support_agent),
        _ => (BossTone.neutral, Icons.notifications_none),
      };

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(notificationsProvider);
    final list = async.valueOrNull;
    if (list != null && list.unread > 0 && _markTimer == null) {
      _seenUnread.addAll(list.items.where((n) => !n.read).map((n) => n.id));
      _markTimer = Timer(const Duration(milliseconds: 1500), _markRead);
    }
    return BossSubPage(
      title: 'Notifications',
      action: (list?.unread ?? 0) > 0
          ? LinkAction(
              label: 'Mark all read',
              onTap: () async {
                _markTimer?.cancel();
                await _markRead();
                ref.invalidate(notificationsProvider);
              },
            )
          : null,
      onRefresh: () async {
        ref.invalidate(notificationsProvider);
        try {
          await ref.read(notificationsProvider.future);
        } catch (_) {
          // Shown as the error state.
        }
      },
      children: [
        AsyncBody<NotificationList>(
          value: async,
          onRetry: () => ref.invalidate(notificationsProvider),
          builder: (data) {
            if (data.items.isEmpty) {
              return const EmptyState(icon: Icons.notifications_none, tone: BossTone.pink, title: 'Nothing new', message: 'Approvals, payslips and replies to your requests show up here.');
            }
            return Column(
              children: [
                for (final n in data.items) ...[
                  _Row(item: n, unread: !n.read || _seenUnread.contains(n.id), kind: _kind(n.kind)),
                  const SizedBox(height: 10),
                ],
              ],
            );
          },
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.item, required this.unread, required this.kind});

  final NotificationItem item;
  final bool unread;
  final (BossTone, IconData) kind;

  @override
  Widget build(BuildContext context) {
    final (tone, icon) = kind;
    return GlassCard(
      padding: const EdgeInsets.all(14),
      borderColor: unread ? tone.base.withValues(alpha: 0.35) : null,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon: icon, tone: tone, size: 38, radius: 11, bordered: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        item.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: BossText.body(14, color: BossColors.text, weight: unread ? FontWeight.w700 : FontWeight.w500),
                      ),
                    ),
                    if (unread) ...[
                      const SizedBox(width: 8),
                      Container(width: 7, height: 7, decoration: const BoxDecoration(color: BossColors.cyanBright, shape: BoxShape.circle)),
                    ],
                  ],
                ),
                if (item.body != null) ...[
                  const SizedBox(height: 3),
                  Text(item.body!, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.bodySm),
                ],
                const SizedBox(height: 6),
                Text(Fmt.ago(item.at), style: BossText.mono(10, color: BossColors.textFaint)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
