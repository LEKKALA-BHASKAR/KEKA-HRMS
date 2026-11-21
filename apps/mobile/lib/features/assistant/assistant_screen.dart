import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../state/providers.dart';
import 'chat_bubbles.dart';
import 'chat_state.dart';

/// The AI BOSS tab: questions about your own leave, pay, attendance and
/// holidays, answered from your records.
class AssistantScreen extends ConsumerStatefulWidget {
  const AssistantScreen({super.key});

  @override
  ConsumerState<AssistantScreen> createState() => _AssistantScreenState();
}

enum _Topic {
  pay('Pay', Icons.payments_outlined),
  leave('Leave', Icons.beach_access_outlined),
  attendance('Attendance', Icons.schedule),
  holidays('Holidays', Icons.celebration_outlined),
  approvals('Approvals', Icons.task_alt);

  const _Topic(this.label, this.icon);
  final String label;
  final IconData icon;
}

const _suggestions = <_Topic, List<(IconData, String, Color)>>{
  _Topic.pay: [
    (Icons.query_stats, 'Break down my last salary', BossColors.cyanSoft),
    (Icons.receipt_long_outlined, 'How much tax was deducted?', BossColors.cobaltSoft),
  ],
  _Topic.leave: [
    (Icons.beach_access_outlined, 'What is my leave balance?', BossColors.violetSoft),
    (Icons.event_available_outlined, 'Can I apply for leave next Friday?', BossColors.cyanSoft),
    (Icons.home_work_outlined, 'Can I work from home on Monday?', BossColors.mintBright),
  ],
  _Topic.attendance: [
    (Icons.timelapse, 'How many hours did I work today?', BossColors.cyanSoft),
    (Icons.schedule, 'What is my shift?', BossColors.violetSoft),
  ],
  _Topic.holidays: [
    (Icons.celebration_outlined, 'When is the next holiday?', BossColors.amberSoft),
  ],
  _Topic.approvals: [
    (Icons.task_alt, 'What is waiting on me?', BossColors.roseSoft),
  ],
};

class _AssistantScreenState extends ConsumerState<AssistantScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final _focus = FocusNode();
  _Topic _topic = _Topic.pay;

  @override
  void initState() {
    super.initState();
    _input.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _toEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scroll.hasClients) return;
      _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 320), curve: Curves.easeOut);
    });
  }

  void _send([String? text]) {
    final q = (text ?? _input.text).trim();
    if (q.isEmpty || ref.read(chatProvider).any((e) => e.pending)) return;
    HapticFeedback.lightImpact();
    _input.clear();
    ref.read(chatProvider.notifier).ask(q);
  }

  Future<void> _clear() async {
    if (ref.read(chatProvider).isEmpty) return;
    final ok = await confirmBoss(context, title: 'Clear the chat?', message: 'This removes the questions and answers from this screen.', confirmLabel: 'Clear');
    if (ok) ref.read(chatProvider.notifier).clear();
  }

  @override
  Widget build(BuildContext context) {
    final chat = ref.watch(chatProvider);
    final me = ref.watch(meProvider);
    ref.listen(chatProvider, (prev, next) {
      // New question, or an answer arrived: keep the latest in view.
      final changed = prev == null || prev.length != next.length || prev.where((e) => e.pending).length != next.where((e) => e.pending).length;
      if (changed) _toEnd();
    });

    final media = MediaQuery.of(context);
    final keyboard = media.viewInsets.bottom;
    final composerBottom = keyboard > 0 ? keyboard + 8 : BossSpace.dockClearance - 22 + media.padding.bottom;
    final waiting = chat.any((e) => e.pending);

    return Stack(
      children: [
        Positioned.fill(
          child: GestureDetector(
            onTap: () => _focus.unfocus(),
            behavior: HitTestBehavior.translucent,
            child: ListView(
              controller: _scroll,
              physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
              padding: EdgeInsets.fromLTRB(BossSpace.page, BossHeader.heightOf(context) + 14, BossSpace.page, composerBottom + 96),
              children: [
                for (final w in [
                  _Hud(topic: _topic, onTopic: (t) => setState(() => _topic = t), onClear: chat.isEmpty ? null : _clear),
                  const SizedBox(height: 12),
                  _Prompts(items: _suggestions[_topic]!, onTap: waiting ? null : _send),
                  const SizedBox(height: 16),
                  if (chat.isEmpty) Greeting(firstName: me.firstName),
                  for (final e in chat) ...[
                    UserBubble(entry: e),
                    const SizedBox(height: 14),
                    AnswerBubble(entry: e, onRetry: () => ref.read(chatProvider.notifier).retry(e.id)),
                    const SizedBox(height: 18),
                  ],
                ])
                  Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 440), child: SizedBox(width: double.infinity, child: w))),
              ],
            ),
          ),
        ),
        Positioned(
          left: BossSpace.page,
          right: BossSpace.page,
          bottom: composerBottom,
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  FrostedBar(
                    radius: BorderRadius.circular(26),
                    color: const Color(0xE6111827),
                    border: Border.all(color: _focus.hasFocus ? BossColors.cyan.withValues(alpha: 0.5) : const Color(0x1AFFFFFF)),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 4, 6, 4),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Expanded(
                            child: Focus(
                              onFocusChange: (_) => setState(() {}),
                              child: TextField(
                                controller: _input,
                                focusNode: _focus,
                                minLines: 1,
                                maxLines: 4,
                                maxLength: ChatController.maxLength,
                                textInputAction: TextInputAction.send,
                                textCapitalization: TextCapitalization.sentences,
                                onSubmitted: (_) => _send(),
                                style: BossText.body(14, color: BossColors.text),
                                cursorColor: BossColors.cyanBright,
                                decoration: InputDecoration(
                                  isDense: true,
                                  counterText: '',
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(vertical: 12),
                                  hintText: 'Ask about leave, pay, attendance…',
                                  hintStyle: BossText.body(14, color: BossColors.textFaint),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 6),
                          _SendButton(enabled: _input.text.trim().isNotEmpty && !waiting, onTap: _send),
                        ],
                      ),
                    ),
                  ),
                  if (keyboard == 0) ...[
                    const SizedBox(height: 6),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(Icons.lock_outline, size: 11, color: BossColors.textFaint),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            'Answers come only from your own records in BOSS HRMS.',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: BossText.mono(9.5, color: BossColors.textFaint),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _SendButton extends StatelessWidget {
  const _SendButton({required this.enabled, required this.onTap});

  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Pressable(
        onTap: enabled ? onTap : null,
        scale: 0.9,
        semanticLabel: 'Send',
        child: AnimatedOpacity(
          duration: const Duration(milliseconds: 160),
          opacity: enabled ? 1 : 0.4,
          child: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: const LinearGradient(colors: [BossColors.violet, BossColors.cyan]),
              boxShadow: enabled ? const [BoxShadow(color: Color(0x668B5CF6), blurRadius: 14)] : null,
            ),
            child: const Icon(Icons.arrow_upward_rounded, size: 20, color: Colors.white),
          ),
        ),
      ),
    );
  }
}

class _Hud extends StatelessWidget {
  const _Hud({required this.topic, required this.onTopic, required this.onClear});

  final _Topic topic;
  final ValueChanged<_Topic> onTopic;
  final VoidCallback? onClear;

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      fill: const Color(0xE61C1F2A),
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
      glows: const [GlowSpot(Alignment.topRight, BossColors.violet, opacity: 0.25, size: 150)],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const PulseDot(color: BossColors.cyanBright, size: 9),
              const SizedBox(width: 10),
              Text('ASK BOSS', style: BossText.sora(17, weight: FontWeight.w700)),
              const SizedBox(width: 8),
              const BossBadge(label: 'YOUR RECORDS', tone: BossTone.violet),
              const Spacer(),
              BossIconButton(icon: Icons.restart_alt, size: 34, tooltip: 'Clear chat', onPressed: onClear),
            ],
          ),
          const SizedBox(height: 8),
          Text('Leave · Pay · Attendance · Holidays · Approvals', maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.mono(11, color: BossColors.cyanSoft)),
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            clipBehavior: Clip.none,
            child: Row(
              children: [
                for (final t in _Topic.values) ...[
                  BossChoiceChip(label: t.label, icon: t.icon, selected: t == topic, onTap: () => onTopic(t)),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Prompts extends StatelessWidget {
  const _Prompts({required this.items, required this.onTap});

  final List<(IconData, String, Color)> items;
  final ValueChanged<String>? onTap;

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      clipBehavior: Clip.none,
      child: Row(
        children: [
          for (final (icon, text, color) in items) ...[
            Pressable(
              onTap: onTap == null ? null : () => onTap!(text),
              scale: 0.95,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: BossColors.surfaceHigh.withValues(alpha: 0.8),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: BossColors.stroke),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(icon, size: 14, color: color),
                    const SizedBox(width: 6),
                    Text(text, style: BossText.mono(11.5, color: color)),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 8),
          ],
        ],
      ),
    );
  }
}
