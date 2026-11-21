import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../shell/app_links.dart';
import 'chat_state.dart';

/// The assistant's emblem beside each answer.
class Orb extends StatelessWidget {
  const Orb({super.key, this.size = 32});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(color: BossColors.surfaceLowest, borderRadius: BorderRadius.circular(size * 0.34)),
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(size * 0.3),
          gradient: const LinearGradient(begin: Alignment.bottomLeft, end: Alignment.topRight, colors: [BossColors.cyanBright, Color(0xFFA078FF)]),
        ),
        child: Icon(Icons.smart_toy, size: size * 0.5, color: BossColors.surfaceLowest),
      ),
    );
  }
}

class Greeting extends StatelessWidget {
  const Greeting({super.key, required this.firstName});

  final String firstName;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 28),
      child: Column(
        children: [
          const Orb(size: 56),
          const SizedBox(height: 16),
          Text('Hi $firstName', style: BossText.title),
          const SizedBox(height: 6),
          Text(
            'Ask me anything about your leave, pay, attendance and holidays.',
            textAlign: TextAlign.center,
            style: BossText.body(14, color: BossColors.textDim, height: 1.45),
          ),
        ],
      ),
    );
  }
}

class UserBubble extends StatelessWidget {
  const UserBubble({super.key, required this.entry});

  final ChatEntry entry;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 40),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: const BoxDecoration(
              color: Color(0x33A078FF),
              borderRadius: BorderRadius.only(
                topLeft: Radius.circular(18),
                topRight: Radius.circular(4),
                bottomLeft: Radius.circular(18),
                bottomRight: Radius.circular(18),
              ),
            ),
            child: Text(entry.question, style: BossText.body(14, color: BossColors.text, height: 1.4)),
          ),
          const SizedBox(height: 5),
          Text(Fmt.time(entry.askedAt), style: BossText.caps(9.5)),
        ],
      ),
    );
  }
}

class AnswerBubble extends ConsumerWidget {
  const AnswerBubble({super.key, required this.entry, required this.onRetry});

  final ChatEntry entry;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final a = entry.answer;
    Widget body;
    if (entry.pending) {
      body = const _Typing();
    } else if (a == null) {
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.cloud_off_outlined, size: 16, color: BossColors.amberSoft),
              const SizedBox(width: 8),
              Expanded(child: Text(entry.error ?? 'No answer.', style: BossText.body(13, color: BossColors.amberSoft, height: 1.4))),
            ],
          ),
          const SizedBox(height: 6),
          LinkAction(label: 'Try again', icon: Icons.refresh, onTap: onRetry),
        ],
      );
    } else {
      final links = [
        for (final l in a.links)
          if (AppLinks.fromWebPath(l.href) case final d?) (l.label, d),
      ];
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(a.text, style: BossText.body(14, color: BossColors.textSoft, height: 1.45)),
          if (a.facts.isNotEmpty) ...[
            const SizedBox(height: 12),
            _Facts(facts: a.facts),
          ],
          if (links.isNotEmpty) ...[
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final (label, dest) in links)
                  Pressable(
                    onTap: () => AppLinks.open(context, ref, dest),
                    scale: 0.95,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(colors: [BossColors.cyan.withValues(alpha: 0.9), BossColors.cyan.withValues(alpha: 0.65)]),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(label, style: BossText.sora(12, weight: FontWeight.w600, color: const Color(0xFF04141A))),
                          const SizedBox(width: 4),
                          const Icon(Icons.arrow_forward, size: 14, color: Color(0xFF04141A)),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ],
          const SizedBox(height: 12),
          Row(
            children: [
              BossChip(
                label: switch (a.mode) { 'ai' => 'AI-phrased', 'guide' => 'Guide', _ => 'From your records' },
                tone: a.mode == 'ai' ? BossTone.violet : BossTone.cyan,
                icon: a.mode == 'guide' ? Icons.explore_outlined : Icons.verified_outlined,
                dense: true,
              ),
              const Spacer(),
              if (entry.elapsedMs != null) Text('${entry.elapsedMs} ms', style: BossText.mono(10, color: BossColors.textFaint)),
            ],
          ),
        ],
      );
    }
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Padding(padding: EdgeInsets.only(top: 4), child: Orb()),
          const SizedBox(width: 10),
          Expanded(
            child: GlassCard(
              fill: entry.error != null ? const Color(0x1AF59E0B) : BossColors.surface,
              borderColor: entry.error != null ? BossTone.amber.border : const Color(0x0FFFFFFF),
              glows: const [GlowSpot(Alignment.topRight, BossColors.cyan, opacity: 0.10, size: 170)],
              child: AnimatedSize(duration: const Duration(milliseconds: 220), alignment: Alignment.topCenter, child: body),
            ),
          ),
        ],
      ),
    );
  }
}

class _Facts extends StatelessWidget {
  const _Facts({required this.facts});

  final List<LabelValue> facts;

  @override
  Widget build(BuildContext context) {
    Widget tile(LabelValue f) => Container(
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: BossColors.surfaceLow, borderRadius: BorderRadius.circular(12)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(f.label.toUpperCase(), maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.caps(9.5)),
              const SizedBox(height: 4),
              Text(f.value, maxLines: 2, overflow: TextOverflow.ellipsis, style: BossText.sora(14, weight: FontWeight.w600)),
            ],
          ),
        );
    final rows = <Widget>[];
    for (var i = 0; i < facts.length; i += 2) {
      if (rows.isNotEmpty) rows.add(const SizedBox(height: 8));
      rows.add(i + 1 < facts.length
          ? IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [Expanded(child: tile(facts[i])), const SizedBox(width: 8), Expanded(child: tile(facts[i + 1]))],
              ),
            )
          : tile(facts[i]));
    }
    return Column(children: rows);
  }
}

class _Typing extends StatefulWidget {
  const _Typing();

  @override
  State<_Typing> createState() => _TypingState();
}

class _TypingState extends State<_Typing> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 22,
      child: AnimatedBuilder(
        animation: _c,
        builder: (context, _) => Row(
          children: [
            for (var i = 0; i < 3; i++) ...[
              Opacity(
                opacity: 0.3 + 0.7 * (1 - ((_c.value - i * 0.2) % 1.0 - 0.3).abs().clamp(0.0, 1.0)),
                child: Container(width: 7, height: 7, decoration: const BoxDecoration(color: BossColors.cyanSoft, shape: BoxShape.circle)),
              ),
              const SizedBox(width: 5),
            ],
            const SizedBox(width: 4),
            Text('Looking at your records…', style: BossText.mono(11)),
          ],
        ),
      ),
    );
  }
}
