import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/hrms_repository.dart';
import '../theme/boss_colors.dart';
import '../theme/boss_text.dart';
import 'feedback.dart';
import 'glass.dart';

/// A square tick box: quiet frame when off, violet with a glowing tick when on.
class BossCheckbox extends StatelessWidget {
  const BossCheckbox({super.key, required this.value, required this.onChanged, this.label});

  final bool value;
  final ValueChanged<bool>? onChanged;

  /// Read out by screen readers ("Select Priya Nair").
  final String? label;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      checked: value,
      label: label,
      child: Pressable(
        onTap: onChanged == null ? null : () => onChanged!(!value),
        scale: 0.9,
        // A 20px box is too small to hit; the padding makes it a 40px target.
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 140),
            width: 20,
            height: 20,
            decoration: BoxDecoration(
              color: value ? BossColors.violet : const Color(0x0DFFFFFF),
              borderRadius: BorderRadius.circular(5),
              border: Border.all(color: value ? BossColors.violetSoft : const Color(0x33FFFFFF), width: 1.2),
              boxShadow: value ? const [BoxShadow(color: Color(0x668B5CF6), blurRadius: 10)] : null,
            ),
            child: value ? const Icon(Icons.check_rounded, size: 15, color: Colors.white) : null,
          ),
        ),
      ),
    );
  }
}

/// A selectable capsule for filters and option pickers: "All (4)", "Leave".
class BossChoiceChip extends StatelessWidget {
  const BossChoiceChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon,
    this.count,
    this.tone = BossTone.violet,
  });

  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final IconData? icon;

  /// Shown after the label in brackets.
  final int? count;
  final BossTone tone;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? tone.soft : BossColors.textMuted;
    return Semantics(
      selected: selected,
      child: Pressable(
        onTap: onTap,
        scale: 0.95,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: selected ? tone.base.withValues(alpha: 0.20) : const Color(0x0AFFFFFF),
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: selected ? tone.base.withValues(alpha: 0.55) : BossColors.stroke),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (selected && icon == null) ...[
                Container(width: 6, height: 6, decoration: BoxDecoration(color: tone.soft, shape: BoxShape.circle)),
                const SizedBox(width: 6),
              ],
              if (icon != null) ...[Icon(icon, size: 14, color: fg), const SizedBox(width: 5)],
              Text(
                count == null ? label : '$label ($count)',
                style: BossText.body(13, color: fg, weight: selected ? FontWeight.w600 : FontWeight.w500),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A row with a title, a note and a switch, for settings.
class BossSwitchRow extends StatelessWidget {
  const BossSwitchRow({
    super.key,
    required this.title,
    required this.value,
    required this.onChanged,
    this.subtitle,
    this.icon,
    this.tone = BossTone.cyan,
  });

  final String title;
  final String? subtitle;
  final bool value;

  /// Null shows the switch disabled.
  final ValueChanged<bool>? onChanged;
  final IconData? icon;
  final BossTone tone;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        if (icon != null) ...[
          IconTile(icon: icon!, tone: tone, size: 36, radius: 10, bordered: true),
          const SizedBox(width: 12),
        ],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: BossText.cardTitle),
              if (subtitle != null) ...[const SizedBox(height: 2), Text(subtitle!, style: BossText.bodySm)],
            ],
          ),
        ),
        const SizedBox(width: 8),
        Switch.adaptive(
          value: value,
          onChanged: onChanged,
          activeThumbColor: Colors.white,
          activeTrackColor: BossColors.violet,
          inactiveThumbColor: BossColors.textDim,
          inactiveTrackColor: const Color(0x14FFFFFF),
        ),
      ],
    );
  }
}

/// A tappable row that leads somewhere: icon, title, note, chevron.
class BossNavRow extends StatelessWidget {
  const BossNavRow({
    super.key,
    required this.icon,
    required this.title,
    required this.onTap,
    this.subtitle,
    this.tone = BossTone.cyan,
    this.trailing,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback? onTap;
  final BossTone tone;

  /// Replaces the chevron (a count, a chip).
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      scale: 0.985,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          children: [
            IconTile(icon: icon, tone: tone, size: 40, radius: 12, bordered: true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.cardTitle),
                  if (subtitle != null) ...[
                    const SizedBox(height: 2),
                    Text(subtitle!, maxLines: 1, overflow: TextOverflow.ellipsis, style: BossText.bodySm),
                  ],
                ],
              ),
            ),
            const SizedBox(width: 8),
            trailing ?? const Icon(Icons.chevron_right_rounded, size: 22, color: BossColors.textFaint),
          ],
        ),
      ),
    );
  }
}

/// Draws a loaded value, a skeleton while it first loads, or an error with a
/// retry. A value that is already on screen stays there while it refreshes or
/// if a refresh fails, so pull-to-refresh never blanks the page.
class AsyncBody<T> extends StatelessWidget {
  const AsyncBody({
    super.key,
    required this.value,
    required this.builder,
    this.onRetry,
    this.loading,
  });

  final AsyncValue<T> value;
  final Widget Function(T data) builder;
  final VoidCallback? onRetry;

  /// Shown while loading for the first time; defaults to skeleton cards.
  final Widget? loading;

  @override
  Widget build(BuildContext context) {
    if (value.hasValue) return builder(value.requireValue);
    if (value.hasError) {
      final e = value.error;
      return ErrorState(
        title: e is ApiException && e.network ? 'You are offline' : 'Could not load this',
        message: e is ApiException ? e.message : 'Something went wrong. Try again.',
        onRetry: onRetry,
      );
    }
    return loading ?? const SkeletonList();
  }
}

/// The date picker, in the app's palette.
Future<DateTime?> pickBossDate(
  BuildContext context, {
  required DateTime initial,
  DateTime? first,
  DateTime? last,
  String? helpText,
}) {
  final now = DateTime.now();
  final lo = first ?? DateTime(now.year - 1, 1, 1);
  final hi = last ?? DateTime(now.year + 1, 12, 31);
  final start = initial.isBefore(lo) ? lo : (initial.isAfter(hi) ? hi : initial);
  return showDatePicker(
    context: context,
    initialDate: start,
    firstDate: lo,
    lastDate: hi,
    helpText: helpText,
  );
}

/// The time picker, returning "HH:mm" as the server takes it.
Future<String?> pickBossTime(BuildContext context, {String? initial, String? helpText}) async {
  var start = const TimeOfDay(hour: 9, minute: 30);
  if (initial != null && initial.length == 5) {
    final h = int.tryParse(initial.substring(0, 2));
    final m = int.tryParse(initial.substring(3, 5));
    if (h != null && m != null) start = TimeOfDay(hour: h, minute: m);
  }
  final picked = await showTimePicker(context: context, initialTime: start, helpText: helpText);
  if (picked == null) return null;
  return '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}';
}
