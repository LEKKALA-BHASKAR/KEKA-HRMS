import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../state/providers.dart';
import '../shell/app_links.dart';
import 'home_cards.dart';
import 'session_card.dart';

/// The Home tab: the day at a glance and the few things most people open
/// the app for.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    try {
      await ref.read(repositoryProvider).syncOfflinePunches();
    } catch (_) {
      // Still offline; the punches stay queued.
    }
    ref.invalidate(pendingOfflinePunchesProvider);
    ref.invalidate(homeProvider);
    try {
      await ref.read(homeProvider.future);
    } catch (_) {
      // The page shows the error state.
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final home = ref.watch(homeProvider);
    final me = ref.watch(meProvider);
    return BossPage(
      onRefresh: () => _refresh(ref),
      children: [
        AsyncBody<HomeData>(
          value: home,
          onRetry: () => ref.invalidate(homeProvider),
          builder: (data) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              GreetingBanner(me: me, data: data),
              const SizedBox(height: 20),
              SessionCard(today: data.attendance),
              const SizedBox(height: 24),
              QuickActions(data: data),
              const SizedBox(height: 24),
              MonthBento(data: data),
              if (data.approvals.isNotEmpty) ...[
                const SizedBox(height: 24),
                SectionHeader(
                  title: 'Waiting on you',
                  trailing: LinkAction(
                    label: 'View all (${data.queue.count})',
                    onTap: () => AppLinks.open(context, ref, AppDestination.inbox),
                  ),
                ),
                const SizedBox(height: 12),
                for (final item in data.approvals.take(2)) ...[
                  ApprovalPreviewCard(item: item),
                  const SizedBox(height: 12),
                ],
              ],
              if (data.announcements.isNotEmpty) ...[
                const SizedBox(height: 12),
                const SectionHeader(title: 'Announcements'),
                const SizedBox(height: 12),
                AnnouncementFeature(item: data.announcements.first),
                for (final a in data.announcements.skip(1)) ...[
                  const SizedBox(height: 10),
                  AnnouncementRow(item: a),
                ],
              ],
              if (data.holidays.isNotEmpty) ...[
                const SizedBox(height: 16),
                HolidayStrip(holiday: data.holidays.first),
              ],
              if (data.myRequests.isNotEmpty) ...[
                const SizedBox(height: 24),
                const SectionHeader(title: 'Your open requests'),
                const SizedBox(height: 12),
                GlassCard(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  child: Column(
                    children: [
                      for (var i = 0; i < data.myRequests.length; i++) ...[
                        if (i > 0) const Divider(),
                        MyRequestRow(request: data.myRequests[i]),
                      ],
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
