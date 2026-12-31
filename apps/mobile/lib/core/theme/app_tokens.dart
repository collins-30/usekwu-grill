import 'package:material_ui/material_ui.dart';

/// Design tokens: the only place colours, sizes, radii and shadows are written down.
/// Widgets read these (or the ThemeData built from them in app_theme.dart), never raw values.
///
/// They are plain constants rather than a ThemeExtension, so a widget shown in a test's bare
/// MaterialApp (without our theme) still looks right and never needs a null check.
abstract final class AppColors {
  // Brand greens and cream, matching the admin dashboard.
  static const deepGreen = Color(0xFF14302B);
  static const midGreen = Color(0xFF1F4A3D);
  static const lightGreen = Color(0xFF2E6B4F);
  static const cream = Color(0xFFF8F0C8);

  // Surfaces
  static const background = Color(0xFFF6F7F5);
  static const card = Color(0xFFFFFFFF);

  // Text
  static const text = Color(0xFF10231F);
  static const textSecondary = Color(0xFF3F534D);
  static const textFaint = Color(0xFF5F716B);

  // Accents and states. Lime, success and warning are light colours: put deep green (never
  // white) text or icons on them.
  static const lime = Color(0xFFA6D64B);
  static const success = Color(0xFF3FAE7A);
  static const warning = Color(0xFFE8B04B);
  static const danger = Color(0xFFD9534F);
  static const dangerText = Color(0xFFA12F2B);

  // Soft tints of the colours above, for backgrounds behind text.
  static const greenTint = Color(0xFFE3EEE7);
  static const dangerTint = Color(0xFFFBE9E8);
  static const warningTint = Color(0xFFFBF1DC);
  static const border = Color(0xFFDDE3DF);
  static const skeleton = Color(0xFFE8ECE9);
  static const skeletonHighlight = Color(0xFFF4F6F4);
}

/// The 8px grid. Screens use [screen] as their side padding.
abstract final class AppSpacing {
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 16.0;
  static const lg = 24.0;
  static const xl = 32.0;
  static const screen = 20.0;
}

abstract final class AppRadius {
  static const card = 20.0;
  static const chip = 16.0;
  static const control = 14.0; // buttons and inputs

  /// How far the green header's bottom edge curves.
  static const headerCurve = 32.0;

  static final cardAll = BorderRadius.circular(card);
  static final chipAll = BorderRadius.circular(chip);
  static final controlAll = BorderRadius.circular(control);
}

/// Font sizes: 12 / 14 / 16 / 20 / 28.
abstract final class AppTextSizes {
  static const small = 12.0;
  static const body = 14.0;
  static const large = 16.0;
  static const title = 20.0;
  static const headline = 28.0;
}

abstract final class AppShadows {
  /// Soft card shadow: black 6%, blur 20, 8 down.
  static const card = [
    BoxShadow(color: Color(0x0F000000), blurRadius: 20, offset: Offset(0, 8)),
  ];
}

abstract final class AppGradients {
  /// The green header: deep green top-left to light green bottom-right.
  static const header = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [AppColors.deepGreen, AppColors.lightGreen],
  );

  /// Darkens the bottom of a photo so white text on it is readable.
  static const photoScrim = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    stops: [0.4, 1],
    colors: [Color(0x00000000), Color(0xB3000000)],
  );
}

/// The bundled font (assets/fonts, licence in OFL.txt).
const appFontFamily = 'PlusJakartaSans';
