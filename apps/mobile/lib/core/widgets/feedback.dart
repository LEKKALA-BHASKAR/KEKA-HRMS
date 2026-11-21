import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/boss_colors.dart';
import '../theme/boss_text.dart';
import '../theme/boss_theme.dart';
import 'buttons.dart';
import 'glass.dart';

/// Opens a bottom sheet in the app's glass style: rounded top, drag handle,
/// an optional title, and content that moves up with the keyboard.
Future<T?> showBossSheet<T>(
  BuildContext context, {
  required WidgetBuilder builder,
  String? title,
  String? subtitle,
  bool dismissible = true,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    isDismissible: dismissible,
    enableDrag: dismissible,
    backgroundColor: Colors.transparent,
    barrierColor: const Color(0xB3000000),
    builder: (context) {
      final media = MediaQuery.of(context);
      return Padding(
        padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: media.size.height * 0.9),
          child: DecoratedBox(
            decoration: const BoxDecoration(
              color: Color(0xFA0B0F1C),
              borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
              // Rounded corners need a uniform border; its bottom edge is off-screen.
              border: Border.fromBorderSide(BorderSide(color: Color(0x24FFFFFF))),
            ),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      margin: const EdgeInsets.only(top: 10, bottom: 6),
                      decoration: BoxDecoration(
                        color: const Color(0x33FFFFFF),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  if (title != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 4),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(title, style: BossText.title),
                          if (subtitle != null) ...[
                            const SizedBox(height: 2),
                            Text(subtitle, style: BossText.bodySm),
                          ],
                        ],
                      ),
                    ),
                  Flexible(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
                      child: builder(context),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}

enum ToastTone { success, info, warning, error }

/// A short message that floats above the dock and goes away by itself.
void showBossToast(BuildContext context, String message, {ToastTone tone = ToastTone.info}) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (messenger == null) return;
  final (BossTone accent, IconData icon) = switch (tone) {
    ToastTone.success => (BossTone.mint, Icons.check_circle_outline),
    ToastTone.info => (BossTone.cyan, Icons.info_outline),
    ToastTone.warning => (BossTone.amber, Icons.warning_amber_rounded),
    ToastTone.error => (BossTone.rose, Icons.error_outline),
  };
  if (tone == ToastTone.error || tone == ToastTone.warning) {
    HapticFeedback.mediumImpact();
  }
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        backgroundColor: Colors.transparent,
        elevation: 0,
        padding: EdgeInsets.zero,
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 104),
        duration: Duration(milliseconds: tone == ToastTone.error ? 5000 : 3200),
        content: DecoratedBox(
          decoration: BoxDecoration(
            color: const Color(0xF2111827),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: accent.border),
            boxShadow: [BoxShadow(color: accent.base.withValues(alpha: 0.25), blurRadius: 24, spreadRadius: -6)],
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                Icon(icon, size: 20, color: accent.soft),
                const SizedBox(width: 10),
                Expanded(child: Text(message, style: BossText.body(13, color: BossColors.text, height: 1.35))),
              ],
            ),
          ),
        ),
      ),
    );
}

/// Asks before something that cannot be undone. Resolves true on confirm.
Future<bool> confirmBoss(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Confirm',
  String cancelLabel = 'Cancel',
  bool destructive = false,
}) async {
  final result = await showBossSheet<bool>(
    context,
    title: title,
    builder: (context) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(message, style: BossText.bodyMd.copyWith(color: BossColors.textMuted)),
        const SizedBox(height: 20),
        Row(
          children: [
            Expanded(
              child: BossButton(
                label: cancelLabel,
                style: BossButtonStyle.glass,
                onPressed: () => Navigator.of(context).pop(false),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: BossButton(
                label: confirmLabel,
                style: destructive ? BossButtonStyle.solid : BossButtonStyle.primary,
                tone: BossTone.rose,
                onPressed: () => Navigator.of(context).pop(true),
              ),
            ),
          ],
        ),
      ],
    ),
  );
  return result ?? false;
}

/// A placeholder block that breathes while content loads.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.height = 16, this.width, this.radius = 12});

  final double height;
  final double? width;
  final double radius;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: Tween<double>(begin: 0.45, end: 1).animate(CurvedAnimation(parent: _c, curve: Curves.easeInOut)),
      child: Container(
        height: widget.height,
        width: widget.width,
        decoration: BoxDecoration(
          color: const Color(0x12FFFFFF),
          borderRadius: BorderRadius.circular(widget.radius),
        ),
      ),
    );
  }
}

/// A column of skeleton cards, the standard loading state for a tab.
class SkeletonList extends StatelessWidget {
  const SkeletonList({super.key, this.heights = const [120, 220, 96, 150]});

  final List<double> heights;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (final h in heights) ...[Skeleton(height: h, radius: 20), const SizedBox(height: 16)],
      ],
    );
  }
}

/// Shown when a screen has nothing to list.
class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.tone = BossTone.cyan,
    this.action,
  });

  final IconData icon;
  final String title;
  final String? message;
  final BossTone tone;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      radius: 20,
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
      child: Column(
        children: [
          IconTile(icon: icon, tone: tone, size: 48, radius: 16, bordered: true),
          const SizedBox(height: 14),
          Text(title, textAlign: TextAlign.center, style: BossText.cardTitle),
          if (message != null) ...[
            const SizedBox(height: 6),
            Text(message!, textAlign: TextAlign.center, style: BossText.bodySm),
          ],
          if (action != null) ...[const SizedBox(height: 16), action!],
        ],
      ),
    );
  }
}

/// Shown when a screen could not load, with a way to try again.
class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.message, this.onRetry, this.title = 'Could not load this'});

  final String title;
  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return EmptyState(
      icon: Icons.cloud_off_outlined,
      tone: BossTone.amber,
      title: title,
      message: message,
      action: onRetry == null
          ? null
          : BossButton(
              label: 'Try again',
              icon: Icons.refresh,
              style: BossButtonStyle.glass,
              expand: false,
              height: 40,
              onPressed: onRetry,
            ),
    );
  }
}

/// A labelled text input recessed into its panel, with the cyan focus rim.
class BossField extends StatelessWidget {
  const BossField({
    super.key,
    required this.label,
    this.controller,
    this.hint,
    this.icon,
    this.obscure = false,
    this.keyboardType,
    this.textInputAction,
    this.onSubmitted,
    this.onChanged,
    this.maxLines = 1,
    this.maxLength,
    this.autofillHints,
    this.suffix,
    this.error,
    this.enabled = true,
    this.capitalization = TextCapitalization.none,
    this.inputFormatters,
    this.autofocus = false,
    this.focusNode,
  });

  final String label;
  final TextEditingController? controller;
  final String? hint;
  final IconData? icon;
  final bool obscure;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final ValueChanged<String>? onSubmitted;
  final ValueChanged<String>? onChanged;
  final int maxLines;
  final int? maxLength;
  final Iterable<String>? autofillHints;
  final Widget? suffix;
  final String? error;
  final bool enabled;
  final TextCapitalization capitalization;
  final List<TextInputFormatter>? inputFormatters;
  final bool autofocus;
  final FocusNode? focusNode;

  @override
  Widget build(BuildContext context) {
    OutlineInputBorder border(Color c, [double w = 1]) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: c, width: w),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 6),
          child: Text(label.toUpperCase(), style: BossText.caps(10)),
        ),
        TextField(
          controller: controller,
          focusNode: focusNode,
          enabled: enabled,
          autofocus: autofocus,
          obscureText: obscure,
          keyboardType: keyboardType,
          textInputAction: textInputAction,
          onSubmitted: onSubmitted,
          onChanged: onChanged,
          maxLines: obscure ? 1 : maxLines,
          maxLength: maxLength,
          autofillHints: autofillHints,
          textCapitalization: capitalization,
          inputFormatters: inputFormatters,
          autocorrect: false,
          enableSuggestions: !obscure,
          style: BossText.body(15, color: BossColors.text),
          cursorColor: BossColors.cyanBright,
          decoration: InputDecoration(
            isDense: true,
            hintText: hint,
            hintStyle: BossText.body(15, color: BossColors.textFaint),
            counterText: '',
            filled: true,
            fillColor: BossColors.well,
            prefixIcon: icon == null ? null : Icon(icon, size: 18, color: BossColors.textDim),
            prefixIconConstraints: const BoxConstraints(minWidth: 44, minHeight: 44),
            suffixIcon: suffix,
            contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
            enabledBorder: border(error == null ? BossColors.stroke : BossColors.rose.withValues(alpha: 0.6)),
            disabledBorder: border(BossColors.stroke),
            focusedBorder: border(error == null ? BossColors.cyan : BossColors.rose, 1.4),
          ),
        ),
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(left: 4, top: 6),
            child: Text(error!, style: BossText.body(12, color: BossColors.roseSoft)),
          ),
      ],
    );
  }
}

/// A row that looks like a field but opens a picker (date, type, portion).
class BossPickerField extends StatelessWidget {
  const BossPickerField({
    super.key,
    required this.label,
    required this.value,
    required this.onTap,
    this.icon,
    this.placeholder = 'Select',
    this.error,
  });

  final String label;
  final String? value;
  final VoidCallback? onTap;
  final IconData? icon;
  final String placeholder;
  final String? error;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 6),
          child: Text(label.toUpperCase(), style: BossText.caps(10)),
        ),
        Pressable(
          onTap: onTap,
          scale: 0.985,
          child: Container(
            constraints: const BoxConstraints(minHeight: 48),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              color: BossColors.well,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: error == null ? BossColors.stroke : BossColors.rose.withValues(alpha: 0.6)),
            ),
            child: Row(
              children: [
                if (icon != null) ...[Icon(icon, size: 18, color: BossColors.textDim), const SizedBox(width: 10)],
                Expanded(
                  child: Text(
                    value ?? placeholder,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: BossText.body(15, color: value == null ? BossColors.textFaint : BossColors.text),
                  ),
                ),
                const Icon(Icons.expand_more, size: 20, color: BossColors.textDim),
              ],
            ),
          ),
        ),
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(left: 4, top: 6),
            child: Text(error!, style: BossText.body(12, color: BossColors.roseSoft)),
          ),
      ],
    );
  }
}

/// The scroll view every tab uses: padded to clear the fixed header and the
/// floating dock, with pull-to-refresh.
class BossPage extends StatelessWidget {
  const BossPage({
    super.key,
    required this.children,
    this.onRefresh,
    this.controller,
    this.gap = 20,
    this.topInset,
    this.bottomInset = BossSpace.dockClearance,
  });

  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final ScrollController? controller;

  /// Vertical space between the blocks.
  final double gap;

  /// Space to leave at the top; defaults to the fixed header's height.
  final double? topInset;
  final double bottomInset;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final top = topInset ?? media.padding.top + BossSpace.header;
    final list = ListView.separated(
      controller: controller,
      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
      padding: EdgeInsets.fromLTRB(BossSpace.page, top + 16, BossSpace.page, bottomInset + media.padding.bottom),
      itemCount: children.length,
      separatorBuilder: (context, index) => SizedBox(height: gap),
      // Each block fills the column, which is capped so a tablet does not
      // stretch a phone layout edge to edge.
      itemBuilder: (context, i) => Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 440),
          child: SizedBox(width: double.infinity, child: children[i]),
        ),
      ),
    );
    if (onRefresh == null) return list;
    return RefreshIndicator(
      onRefresh: onRefresh!,
      edgeOffset: top,
      color: BossColors.cyanBright,
      backgroundColor: BossColors.surfaceLow,
      child: list,
    );
  }
}
