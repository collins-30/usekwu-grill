import 'package:material_ui/material_ui.dart';

import '../config/brand.dart';
import '../theme/app_tokens.dart';

/// The round logo (its artwork already contains the name). On the green header it gets a thin
/// cream ring so the dark green circle doesn't disappear into the background.
class BrandLogo extends StatelessWidget {
  const BrandLogo({super.key, this.size = 88, this.ring = false});

  final double size;
  final bool ring;

  @override
  Widget build(BuildContext context) {
    final dpr = MediaQuery.devicePixelRatioOf(context);
    final logo = Image.asset(
      'assets/images/logo.png',
      width: size,
      height: size,
      cacheWidth: (size * dpr).round(),
      semanticLabel: Brand.name,
    );
    if (!ring) return logo;
    return Container(
      padding: const EdgeInsets.all(3),
      decoration: const BoxDecoration(
        color: AppColors.cream,
        shape: BoxShape.circle,
      ),
      child: ClipOval(child: logo),
    );
  }
}
