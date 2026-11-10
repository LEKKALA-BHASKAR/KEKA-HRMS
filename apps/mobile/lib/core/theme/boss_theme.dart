import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'boss_colors.dart';
import 'boss_text.dart';

/// Material theme for the app. Most surfaces are drawn by the widgets in
/// `core/widgets`, so this mainly makes the stock Material pieces (date
/// pickers, dialogs, text selection) sit in the same dark palette.
abstract final class BossTheme {
  static const overlayStyle = SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    statusBarBrightness: Brightness.dark,
    systemNavigationBarColor: BossColors.void_,
    systemNavigationBarIconBrightness: Brightness.light,
  );

  static ThemeData get dark {
    const scheme = ColorScheme.dark(
      primary: BossColors.violet,
      onPrimary: Colors.white,
      primaryContainer: Color(0xFFA078FF),
      secondary: BossColors.cyan,
      onSecondary: Color(0xFF003640),
      tertiary: BossColors.cobalt,
      surface: BossColors.obsidian,
      onSurface: BossColors.text,
      onSurfaceVariant: BossColors.textDim,
      surfaceContainerLowest: BossColors.surfaceLowest,
      surfaceContainerLow: BossColors.surfaceLow,
      surfaceContainer: BossColors.surface,
      surfaceContainerHigh: BossColors.surfaceHigh,
      surfaceContainerHighest: BossColors.surfaceHighest,
      error: BossColors.rose,
      onError: Colors.white,
      outline: Color(0xFF958EA0),
      outlineVariant: Color(0xFF494454),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: scheme,
      scaffoldBackgroundColor: BossColors.void_,
      fontFamily: 'HankenGrotesk',
      splashFactory: InkSparkle.splashFactory,
      textTheme: TextTheme(
        headlineMedium: BossText.display,
        titleLarge: BossText.title,
        titleMedium: BossText.cardTitle,
        bodyLarge: BossText.body(16, height: 1.5),
        bodyMedium: BossText.bodyMd,
        bodySmall: BossText.bodySm,
        labelLarge: BossText.button,
        labelSmall: BossText.label,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        systemOverlayStyle: overlayStyle,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: BossColors.surfaceLow,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: BossColors.strokeStrong),
        ),
        titleTextStyle: BossText.title,
        contentTextStyle: BossText.bodyMd,
      ),
      datePickerTheme: DatePickerThemeData(
        backgroundColor: BossColors.surfaceLow,
        surfaceTintColor: Colors.transparent,
        headerBackgroundColor: BossColors.surface,
        headerForegroundColor: BossColors.text,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
      timePickerTheme: TimePickerThemeData(
        backgroundColor: BossColors.surfaceLow,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: BossColors.cyanBright,
        selectionColor: BossColors.violet.withValues(alpha: 0.35),
        selectionHandleColor: BossColors.cyanBright,
      ),
      dividerTheme: const DividerThemeData(color: BossColors.stroke, thickness: 1, space: 1),
      progressIndicatorTheme: const ProgressIndicatorThemeData(color: BossColors.cyanBright),
    );
  }
}

/// Layout constants on the 8pt grid.
abstract final class BossSpace {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 28;

  /// Outer page margin on a phone.
  static const double page = 16;

  /// Space the floating nav dock needs at the bottom of every scroll view.
  static const double dockClearance = 124;

  /// Height of the fixed header below the status bar.
  static const double header = 64;
}
