import 'package:flutter/material.dart';

import '../theme/boss_text.dart';
import 'buttons.dart';
import 'chrome.dart';
import 'feedback.dart';
import 'glass.dart';

/// A screen pushed on top of the tabs (leave, payslips, holidays...): the
/// same canvas and scroll behaviour, with a back button and a title in place
/// of the brand header and no dock.
class BossSubPage extends StatelessWidget {
  const BossSubPage({
    super.key,
    required this.title,
    required this.children,
    this.subtitle,
    this.onRefresh,
    this.action,
    this.gap = 16,
  });

  final String title;
  final String? subtitle;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;

  /// One control at the right of the bar (an add button, a filter).
  final Widget? action;
  final double gap;

  static const double _bar = 56;

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.paddingOf(context).top;
    return Scaffold(
      body: AuroraBackground(
        child: Stack(
          children: [
            Positioned.fill(
              child: BossPage(
                topInset: top + _bar,
                bottomInset: 24,
                gap: gap,
                onRefresh: onRefresh,
                children: children,
              ),
            ),
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: FrostedBar(
                border: const Border(bottom: BorderSide(color: Color(0x0FFFFFFF))),
                child: Padding(
                  padding: EdgeInsets.only(top: top),
                  child: SizedBox(
                    height: _bar,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Row(
                        children: [
                          BossIconButton(
                            icon: Icons.arrow_back_ios_new_rounded,
                            tooltip: 'Back',
                            size: 38,
                            onPressed: () => Navigator.of(context).maybePop(),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.sora(17, weight: FontWeight.w700)),
                                if (subtitle != null)
                                  Text(subtitle!.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.caps(10)),
                              ],
                            ),
                          ),
                          ?action,
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
