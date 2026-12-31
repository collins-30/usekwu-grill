import 'package:material_ui/material_ui.dart';

import 'app_tokens.dart';
import 'page_transitions.dart';

/// The app's only theme (light). Built from app_tokens.dart.
ThemeData buildAppTheme() {
  const scheme = ColorScheme(
    brightness: Brightness.light,
    primary: AppColors.deepGreen,
    onPrimary: Colors.white,
    primaryContainer: AppColors.greenTint,
    onPrimaryContainer: AppColors.deepGreen,
    secondary: AppColors.lightGreen,
    onSecondary: Colors.white,
    secondaryContainer: AppColors.greenTint,
    onSecondaryContainer: AppColors.deepGreen,
    tertiary: AppColors.lime,
    onTertiary: AppColors.deepGreen,
    // Errors are shown as text, so "error" is the readable dark red.
    error: AppColors.dangerText,
    onError: Colors.white,
    errorContainer: AppColors.dangerTint,
    onErrorContainer: AppColors.dangerText,
    surface: AppColors.card,
    onSurface: AppColors.text,
    onSurfaceVariant: AppColors.textSecondary,
    surfaceContainerLowest: AppColors.card,
    surfaceContainerLow: AppColors.background,
    surfaceContainer: AppColors.background,
    surfaceContainerHigh: AppColors.greenTint,
    surfaceContainerHighest: AppColors.greenTint,
    outline: AppColors.textFaint,
    outlineVariant: AppColors.border,
    shadow: Colors.black,
    inverseSurface: AppColors.text,
    onInverseSurface: Colors.white,
    inversePrimary: AppColors.cream,
  );

  final textTheme = _textTheme();
  final controlShape = RoundedRectangleBorder(
    borderRadius: AppRadius.controlAll,
  );
  const controlSize = Size(48, 48);
  final buttonText = textTheme.labelLarge!.copyWith(
    fontSize: AppTextSizes.large,
    fontWeight: FontWeight.w700,
  );

  final inputBorder = OutlineInputBorder(
    borderRadius: AppRadius.controlAll,
    borderSide: const BorderSide(color: AppColors.border),
  );

  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: scheme,
    fontFamily: appFontFamily,
    textTheme: textTheme,
    scaffoldBackgroundColor: AppColors.background,
    canvasColor: AppColors.background,
    dividerColor: AppColors.border,
    visualDensity: VisualDensity.standard,
    materialTapTargetSize: MaterialTapTargetSize.padded,
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: AppPageTransitionsBuilder(),
        // iOS is left out on purpose: Flutter then uses the native slide, which keeps
        // swipe-back working.
      },
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: AppColors.background,
      foregroundColor: AppColors.text,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: textTheme.titleLarge,
    ),
    cardTheme: CardThemeData(
      color: AppColors.card,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: AppRadius.cardAll),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: controlSize,
        shape: controlShape,
        textStyle: buttonText,
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        minimumSize: controlSize,
        shape: controlShape,
        textStyle: buttonText,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: controlSize,
        shape: controlShape,
        foregroundColor: AppColors.deepGreen,
        side: const BorderSide(color: AppColors.border),
        textStyle: buttonText,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: controlSize,
        shape: controlShape,
        foregroundColor: AppColors.lightGreen,
        textStyle: textTheme.labelLarge,
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(minimumSize: controlSize),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: AppColors.card,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: inputBorder,
      enabledBorder: inputBorder,
      focusedBorder: inputBorder.copyWith(
        borderSide: const BorderSide(color: AppColors.lightGreen, width: 2),
      ),
      errorBorder: inputBorder.copyWith(
        borderSide: const BorderSide(color: AppColors.dangerText),
      ),
      focusedErrorBorder: inputBorder.copyWith(
        borderSide: const BorderSide(color: AppColors.dangerText, width: 2),
      ),
      prefixIconColor: AppColors.textFaint,
      suffixIconColor: AppColors.textFaint,
      labelStyle: textTheme.bodyMedium?.copyWith(
        color: AppColors.textSecondary,
      ),
      hintStyle: textTheme.bodyMedium?.copyWith(color: AppColors.textFaint),
      errorStyle: textTheme.bodySmall?.copyWith(color: AppColors.dangerText),
    ),
    chipTheme: ChipThemeData(
      shape: RoundedRectangleBorder(borderRadius: AppRadius.chipAll),
      side: const BorderSide(color: AppColors.border),
      backgroundColor: AppColors.card,
      selectedColor: AppColors.deepGreen,
      labelStyle: textTheme.labelLarge,
      secondaryLabelStyle: textTheme.labelLarge?.copyWith(color: Colors.white),
      checkmarkColor: Colors.white,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    ),
    listTileTheme: const ListTileThemeData(
      iconColor: AppColors.textSecondary,
      contentPadding: EdgeInsets.symmetric(horizontal: AppSpacing.screen),
    ),
    dividerTheme: const DividerThemeData(
      color: AppColors.border,
      thickness: 1,
      space: 1,
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: AppColors.text,
      contentTextStyle: textTheme.bodyMedium?.copyWith(color: Colors.white),
      actionTextColor: AppColors.lime,
      shape: RoundedRectangleBorder(borderRadius: AppRadius.controlAll),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: AppColors.card,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: AppRadius.cardAll),
      titleTextStyle: textTheme.titleLarge,
      contentTextStyle: textTheme.bodyLarge?.copyWith(
        color: AppColors.textSecondary,
      ),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: AppColors.card,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppRadius.card),
        ),
      ),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(
      color: AppColors.lightGreen,
    ),
    radioTheme: RadioThemeData(
      fillColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? AppColors.lightGreen
            : AppColors.textFaint,
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      fillColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? AppColors.lightGreen
            : Colors.transparent,
      ),
      checkColor: const WidgetStatePropertyAll(Colors.white),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
    ),
    badgeTheme: const BadgeThemeData(
      backgroundColor: AppColors.lime,
      textColor: AppColors.deepGreen,
    ),
  );
}

/// Sizes 12 / 14 / 16 / 20 / 28. Figures are tabular everywhere, so prices and counts line up
/// and don't jiggle as they change.
TextTheme _textTheme() {
  const tabular = [FontFeature.tabularFigures()];
  TextStyle style(double size, FontWeight weight, Color color, double height) =>
      TextStyle(
        fontFamily: appFontFamily,
        fontSize: size,
        fontWeight: weight,
        color: color,
        height: height,
        fontFeatures: tabular,
      );

  return TextTheme(
    displayLarge: style(
      AppTextSizes.headline,
      FontWeight.w800,
      AppColors.text,
      1.2,
    ),
    displayMedium: style(
      AppTextSizes.headline,
      FontWeight.w800,
      AppColors.text,
      1.2,
    ),
    displaySmall: style(
      AppTextSizes.headline,
      FontWeight.w700,
      AppColors.text,
      1.2,
    ),
    headlineLarge: style(
      AppTextSizes.headline,
      FontWeight.w800,
      AppColors.text,
      1.2,
    ),
    headlineMedium: style(
      AppTextSizes.headline,
      FontWeight.w700,
      AppColors.text,
      1.2,
    ),
    headlineSmall: style(
      AppTextSizes.title,
      FontWeight.w700,
      AppColors.text,
      1.3,
    ),
    titleLarge: style(AppTextSizes.title, FontWeight.w700, AppColors.text, 1.3),
    titleMedium: style(
      AppTextSizes.large,
      FontWeight.w600,
      AppColors.text,
      1.4,
    ),
    titleSmall: style(AppTextSizes.body, FontWeight.w600, AppColors.text, 1.4),
    bodyLarge: style(AppTextSizes.large, FontWeight.w400, AppColors.text, 1.5),
    bodyMedium: style(
      AppTextSizes.body,
      FontWeight.w400,
      AppColors.textSecondary,
      1.5,
    ),
    bodySmall: style(
      AppTextSizes.small,
      FontWeight.w400,
      AppColors.textFaint,
      1.4,
    ),
    labelLarge: style(AppTextSizes.body, FontWeight.w600, AppColors.text, 1.3),
    labelMedium: style(
      AppTextSizes.small,
      FontWeight.w600,
      AppColors.text,
      1.3,
    ),
    labelSmall: style(
      AppTextSizes.small,
      FontWeight.w500,
      AppColors.textSecondary,
      1.3,
    ),
  );
}
