import 'package:material_ui/material_ui.dart';

import '../theme/app_tokens.dart';

/// The green gradient header with a gently curved bottom edge. [child] is laid out inside it,
/// below the status bar; keep content clear of the bottom [AppRadius.headerCurve] pixels.
class CurvedHeader extends StatelessWidget {
  const CurvedHeader({super.key, required this.child, this.height});

  final Widget child;

  /// Total height, including the status bar. Null: as tall as [child] needs.
  final double? height;

  @override
  Widget build(BuildContext context) {
    return ClipPath(
      clipper: const CurvedBottomClipper(),
      child: Container(
        height: height,
        width: double.infinity,
        decoration: const BoxDecoration(gradient: AppGradients.header),
        child: SafeArea(bottom: false, child: child),
      ),
    );
  }
}

/// Straight sides, bottom edge dipping [curve] pixels lower in the middle than at the sides.
class CurvedBottomClipper extends CustomClipper<Path> {
  const CurvedBottomClipper({this.curve = AppRadius.headerCurve});

  final double curve;

  @override
  Path getClip(Size size) {
    final edge = size.height - curve;
    return Path()
      ..lineTo(0, edge)
      ..quadraticBezierTo(size.width / 2, size.height + curve, size.width, edge)
      ..lineTo(size.width, 0)
      ..close();
  }

  @override
  bool shouldReclip(CurvedBottomClipper oldClipper) =>
      oldClipper.curve != curve;
}
