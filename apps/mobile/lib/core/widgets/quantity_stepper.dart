import 'package:material_ui/material_ui.dart';

import '../../features/cart/application/cart_controller.dart' show maxQuantity;
import '../theme/app_tokens.dart';
import 'motion.dart';

/// − 2 + buttons. With [allowZero], going below 1 calls onChanged(0) (remove).
class QuantityStepper extends StatelessWidget {
  const QuantityStepper({
    super.key,
    required this.quantity,
    required this.onChanged,
    this.max = maxQuantity,
    this.allowZero = false,
  });

  final int quantity;
  final int max;
  final bool allowZero;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    final reduce = reduceMotionOf(context);
    return Container(
      decoration: BoxDecoration(
        color: AppColors.greenTint,
        borderRadius: BorderRadius.circular(AppRadius.control),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            tooltip: 'Less',
            color: AppColors.deepGreen,
            icon: const Icon(Icons.remove),
            onPressed: quantity > 1 || allowZero
                ? () => onChanged(quantity - 1)
                : null,
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 24),
            child: AnimatedSwitcher(
              duration: reduce ? Duration.zero : AppMotion.fast,
              transitionBuilder: (child, animation) => ScaleTransition(
                scale: Tween(begin: 0.7, end: 1.0).animate(animation),
                child: FadeTransition(opacity: animation, child: child),
              ),
              child: Text(
                '$quantity',
                key: ValueKey(quantity),
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.titleMedium
                    ?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
          ),
          IconButton(
            tooltip: 'More',
            color: AppColors.deepGreen,
            icon: const Icon(Icons.add),
            onPressed: quantity < max ? () => onChanged(quantity + 1) : null,
          ),
        ],
      ),
    );
  }
}
