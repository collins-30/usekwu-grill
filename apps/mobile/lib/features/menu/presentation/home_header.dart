import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/curved_header.dart';
import '../../addresses/application/addresses_controller.dart';
import '../../addresses/domain/address.dart';
import '../../addresses/presentation/address_form_screen.dart';
import '../../addresses/presentation/addresses_screen.dart';
import '../../home/home_tab.dart';
import '../../profile/application/profile_controller.dart';

/// The green curved header on Home: "Deliver to" with the default address, the avatar, and a
/// search pill. It collapses to a compact bar (address and avatar) as the menu scrolls.
class SliverHomeHeader extends StatelessWidget {
  const SliverHomeHeader({super.key});

  @override
  Widget build(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    // Room for the two lines of "Deliver to" at the current text size.
    final rowHeight = math.max(
      64.0,
      scaler.scale(AppTextSizes.small) * 1.4 +
          scaler.scale(AppTextSizes.body) * 1.4 +
          20,
    );
    final searchHeight = math.max(
      52.0,
      scaler.scale(AppTextSizes.body) * 1.4 + 24,
    );
    return SliverPersistentHeader(
      pinned: true,
      delegate: _HeaderDelegate(
        topInset: MediaQuery.paddingOf(context).top,
        rowHeight: rowHeight,
        searchHeight: searchHeight,
      ),
    );
  }
}

class _HeaderDelegate extends SliverPersistentHeaderDelegate {
  _HeaderDelegate({
    required this.topInset,
    required this.rowHeight,
    required this.searchHeight,
  });

  final double topInset;
  final double rowHeight;
  final double searchHeight;

  static const _collapsedCurve = 12.0;

  @override
  double get minExtent => topInset + rowHeight + _collapsedCurve;

  @override
  double get maxExtent =>
      topInset +
      rowHeight +
      AppSpacing.sm +
      searchHeight +
      AppSpacing.md +
      AppRadius.headerCurve;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlaps) {
    final range = maxExtent - minExtent;
    final t = range <= 0 ? 1.0 : (shrinkOffset / range).clamp(0.0, 1.0);
    final curve =
        AppRadius.headerCurve + (_collapsedCurve - AppRadius.headerCurve) * t;
    final searchTop = topInset + rowHeight + AppSpacing.sm;

    return ClipPath(
      clipper: CurvedBottomClipper(curve: curve),
      child: DecoratedBox(
        decoration: const BoxDecoration(gradient: AppGradients.header),
        child: Stack(
          children: [
            Positioned(
              left: AppSpacing.screen,
              right: AppSpacing.screen,
              top: searchTop - shrinkOffset,
              height: searchHeight,
              child: Opacity(
                opacity: (1 - t * 1.6).clamp(0.0, 1.0),
                child: const _SearchPill(),
              ),
            ),
            Positioned(
              left: AppSpacing.sm,
              right: AppSpacing.sm,
              top: topInset,
              height: rowHeight,
              child: const _DeliverToRow(),
            ),
          ],
        ),
      ),
    );
  }

  @override
  bool shouldRebuild(_HeaderDelegate old) =>
      old.topInset != topInset ||
      old.rowHeight != rowHeight ||
      old.searchHeight != searchHeight;
}

class _DeliverToRow extends ConsumerWidget {
  const _DeliverToRow();

  /// The default address (checkout starts from it), or the first one.
  static Address? _current(List<Address> addresses) {
    if (addresses.isEmpty) return null;
    return addresses.firstWhere(
      (a) => a.isDefault,
      orElse: () => addresses.first,
    );
  }

  Future<void> _choose(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final addresses = ref.read(addressesProvider).value ?? const <Address>[];
    final current = _current(addresses);
    final chosen = await Navigator.of(context).push<Address>(
      MaterialPageRoute(
        builder: (_) => addresses.isEmpty
            ? const AddressFormScreen()
            : AddressesScreen(selectMode: true, selectedId: current?.id),
      ),
    );
    if (chosen == null) return;
    try {
      // Checkout starts from the default address, so the choice becomes the default.
      if (!chosen.isDefault) {
        await ref.read(addressesProvider.notifier).setDefault(chosen.id);
      }
      if (!chosen.zone.isActive) {
        messenger.showSnackBar(
          SnackBar(
            content: Text(
              "We don't deliver to ${chosen.zone.name} at the moment. "
              'Edit the address or choose another.',
            ),
          ),
        );
      }
    } catch (error) {
      messenger.showSnackBar(
        SnackBar(content: Text(ApiException.from(error).message)),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final addresses = ref.watch(addressesProvider);
    final address = _current(addresses.value ?? const []);
    final name = ref.watch(profileProvider).value?.name?.trim();
    final initial = (name == null || name.isEmpty)
        ? null
        : name.characters.first.toUpperCase();

    final String line;
    var unavailable = false;
    if (address != null) {
      unavailable = !address.zone.isActive;
      line = unavailable
          ? "We don't deliver to ${address.zone.name} at the moment"
          : '${address.label} · ${address.addressLine}, ${address.zone.name}';
    } else if (addresses.isLoading) {
      line = 'Loading your address…';
    } else {
      line = 'Add your delivery address';
    }

    final small = theme.textTheme.bodySmall?.copyWith(
      color: AppColors.cream.withValues(alpha: 0.8),
    );
    final strong = theme.textTheme.titleSmall?.copyWith(
      color: unavailable ? AppColors.warning : Colors.white,
      fontWeight: FontWeight.w700,
    );

    return Row(
      children: [
        Expanded(
          child: Semantics(
            button: true,
            label: 'Deliver to: $line. Change delivery address',
            excludeSemantics: true,
            child: InkWell(
              borderRadius: AppRadius.controlAll,
              onTap: () => _choose(context, ref),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.sm + 4,
                  vertical: AppSpacing.sm,
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Deliver to', style: small),
                    Row(
                      children: [
                        if (unavailable) ...[
                          const Icon(
                            Icons.warning_amber_rounded,
                            size: 16,
                            color: AppColors.warning,
                          ),
                          const SizedBox(width: 4),
                        ],
                        Flexible(
                          child: Text(
                            line,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: strong,
                          ),
                        ),
                        const Icon(
                          Icons.keyboard_arrow_down_rounded,
                          color: AppColors.cream,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        IconButton(
          tooltip: 'Profile',
          onPressed: () =>
              ref.read(homeTabProvider.notifier).select(HomeTab.profile),
          icon: CircleAvatar(
            radius: 20,
            backgroundColor: AppColors.cream,
            foregroundColor: AppColors.deepGreen,
            child: initial == null
                ? const Icon(Icons.person, size: 22)
                : Text(
                    initial,
                    style: theme.textTheme.titleMedium?.copyWith(
                      color: AppColors.deepGreen,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
          ),
        ),
      ],
    );
  }
}

/// Looks like a search field; tapping it opens the Search tab.
class _SearchPill extends ConsumerWidget {
  const _SearchPill();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return Semantics(
      button: true,
      label: 'Search the menu',
      excludeSemantics: true,
      child: Material(
        color: AppColors.card,
        borderRadius: AppRadius.controlAll,
        child: InkWell(
          borderRadius: AppRadius.controlAll,
          onTap: () => openSearchTab(ref),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
            child: Row(
              children: [
                const Icon(Icons.search, color: AppColors.textFaint),
                const SizedBox(width: AppSpacing.sm + 4),
                Expanded(
                  child: Text(
                    'Search dishes and categories',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: AppColors.textFaint,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
