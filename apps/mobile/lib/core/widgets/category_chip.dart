import 'package:material_ui/material_ui.dart';

import '../theme/app_tokens.dart';
import 'motion.dart';

/// A menu category filter ("All", or a category name from the API). Deep green when selected.
class CategoryChip extends StatelessWidget {
  const CategoryChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon = Icons.restaurant_menu,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final foreground = selected ? Colors.white : AppColors.text;
    return Semantics(
      button: true,
      selected: selected,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Center(
          widthFactor: 1,
          child: AnimatedContainer(
            duration: reduceMotionOf(context) ? Duration.zero : AppMotion.fast,
            curve: AppMotion.curve,
            decoration: BoxDecoration(
              color: selected ? AppColors.deepGreen : AppColors.card,
              borderRadius: AppRadius.chipAll,
              border: Border.all(
                color: selected ? AppColors.deepGreen : AppColors.border,
              ),
            ),
            child: Material(
              type: MaterialType.transparency,
              child: InkWell(
                borderRadius: AppRadius.chipAll,
                onTap: onTap,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        icon,
                        size: 18,
                        color: selected ? AppColors.lime : AppColors.lightGreen,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        label,
                        style: theme.textTheme.labelLarge?.copyWith(
                          color: foreground,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
