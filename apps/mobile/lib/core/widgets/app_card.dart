import 'package:material_ui/material_ui.dart';

import '../theme/app_tokens.dart';

/// The app's white card: 20 radius and the soft shadow. Takes the same basic arguments as
/// Material's Card, and is a Material itself, so ListTiles and InkWells inside it show their
/// ripples.
class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.child,
    this.color,
    this.margin = EdgeInsets.zero,
    this.shadow = true,
  });

  final Widget child;

  /// Defaults to white. Tinted cards (warnings, errors) usually go without the shadow.
  final Color? color;
  final EdgeInsetsGeometry margin;
  final bool shadow;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: margin,
      decoration: BoxDecoration(
        borderRadius: AppRadius.cardAll,
        boxShadow: shadow ? AppShadows.card : null,
      ),
      child: Material(
        color: color ?? AppColors.card,
        shape: RoundedRectangleBorder(borderRadius: AppRadius.cardAll),
        clipBehavior: Clip.antiAlias,
        child: child,
      ),
    );
  }
}

/// A coloured note with an icon, for warnings and problems inside a screen (not a SnackBar).
class NoticeCard extends StatelessWidget {
  const NoticeCard({
    super.key,
    required this.icon,
    required this.child,
    this.tone = NoticeTone.warning,
  });

  final IconData icon;
  final Widget child;
  final NoticeTone tone;

  @override
  Widget build(BuildContext context) {
    final (background, foreground) = switch (tone) {
      NoticeTone.warning => (AppColors.warningTint, AppColors.text),
      NoticeTone.danger => (AppColors.dangerTint, AppColors.dangerText),
      NoticeTone.info => (AppColors.greenTint, AppColors.deepGreen),
    };
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: background,
        borderRadius: AppRadius.controlAll,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: foreground, size: 20),
          const SizedBox(width: AppSpacing.sm + 4),
          Expanded(
            child: DefaultTextStyle.merge(
              style: TextStyle(color: foreground),
              child: child,
            ),
          ),
        ],
      ),
    );
  }
}

enum NoticeTone { warning, danger, info }
