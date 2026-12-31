import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/category_chip.dart';
import '../../../core/widgets/empty_state.dart';
import '../../../core/widgets/error_view.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/motion.dart';
import '../../../core/widgets/section_header.dart';
import '../../../core/widgets/shimmer.dart';
import '../../orders/presentation/order_again_section.dart';
import '../data/menu_repository.dart';
import '../domain/menu.dart';
import 'banner_carousel.dart';
import 'home_header.dart';
import 'product_card.dart';

/// The Home tab: green header with the delivery address, photo banners, category chips and
/// the menu as a grid. Everything comes from GET /menu (and the customer's addresses).
class MenuScreen extends ConsumerStatefulWidget {
  const MenuScreen({super.key});

  @override
  ConsumerState<MenuScreen> createState() => _MenuScreenState();
}

class _MenuScreenState extends ConsumerState<MenuScreen>
    with SingleTickerProviderStateMixin {
  /// Selected category chip; null is "All".
  String? _categoryId;

  /// The first time the menu shows, its content fades in; never again after that.
  var _introPlayed = false;

  late final AnimationController _filterFade = AnimationController(
    vsync: this,
    duration: AppMotion.medium,
    value: 1,
  );

  @override
  void dispose() {
    _filterFade.dispose();
    super.dispose();
  }

  void _selectCategory(String? id) {
    if (id == _categoryId) return;
    setState(() => _categoryId = id);
    if (!reduceMotionOf(context)) _filterFade.forward(from: 0);
  }

  Future<void> _refresh() => ref.refresh(menuProvider.future);

  @override
  Widget build(BuildContext context) {
    final menu = ref.watch(menuProvider);

    final List<Widget> body = menu.when(
      loading: () => const [_LoadingSlivers()],
      error: (error, _) => [
        SliverFillRemaining(
          hasScrollBody: false,
          child: ErrorView(
            error: error,
            onRetry: () => ref.invalidate(menuProvider),
          ),
        ),
      ],
      data: (menu) => _content(menu),
    );

    // Light status bar icons on the green header.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        body: RefreshIndicator(
          color: AppColors.lightGreen,
          edgeOffset: MediaQuery.paddingOf(context).top,
          onRefresh: _refresh,
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [const SliverHomeHeader(), ...body],
          ),
        ),
      ),
    );
  }

  List<Widget> _content(Menu menu) {
    if (menu.isEmpty) {
      return const [
        SliverFillRemaining(
          hasScrollBody: false,
          child: EmptyState(
            icon: Icons.restaurant_menu,
            title: 'Nothing on the menu right now. Check back soon!',
          ),
        ),
      ];
    }

    final animate = !_introPlayed;
    if (animate) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _introPlayed = true);
    }

    // A category can disappear when the menu is refreshed: fall back to "All".
    final categoryId = menu.categories.any((c) => c.id == _categoryId)
        ? _categoryId
        : null;
    final banners = BannerCarousel.productsWithPhotos(menu);
    final shown = [
      for (final category in menu.categories)
        if ((categoryId == null || category.id == categoryId) &&
            category.products.isNotEmpty)
          category,
    ];

    var index = 0;
    final menuSlivers = <Widget>[];
    for (final category in shown) {
      menuSlivers
        ..add(
          SliverToBoxAdapter(
            child: FadeSlideIn(
              index: index++,
              animate: animate,
              child: SectionHeader(
                title: category.name,
                subtitle: category.description,
              ),
            ),
          ),
        )
        ..add(
          SliverProductGrid(
            products: category.products,
            section: 'grid',
            animate: animate,
            firstIndex: index,
          ),
        );
      index += category.products.length;
    }

    return [
      if (banners.length >= 2)
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.only(top: AppSpacing.md),
            child: FadeSlideIn(
              animate: animate,
              child: BannerCarousel(products: banners),
            ),
          ),
        ),
      SliverToBoxAdapter(
        child: FadeSlideIn(
          index: 1,
          animate: animate,
          child: _CategoryChips(
            categories: menu.categories,
            selectedId: categoryId,
            onSelected: _selectCategory,
          ),
        ),
      ),
      SliverToBoxAdapter(
        child: FadeSlideIn(
          index: 2,
          animate: animate,
          child: OrderAgainSection(menu: menu),
        ),
      ),
      SliverFadeTransition(
        opacity: CurvedAnimation(parent: _filterFade, curve: AppMotion.curve),
        sliver: SliverMainAxisGroup(slivers: menuSlivers),
      ),
      const SliverToBoxAdapter(child: SizedBox(height: AppSpacing.lg)),
    ];
  }
}

class _CategoryChips extends StatelessWidget {
  const _CategoryChips({
    required this.categories,
    required this.selectedId,
    required this.onSelected,
  });

  final List<MenuCategory> categories;
  final String? selectedId;
  final ValueChanged<String?> onSelected;

  @override
  Widget build(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    return SizedBox(
      height: scaler.scale(AppTextSizes.body) * 1.3 + 44,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.screen,
          AppSpacing.sm,
          AppSpacing.screen,
          0,
        ),
        children: [
          CategoryChip(
            label: 'All',
            selected: selectedId == null,
            onTap: () => onSelected(null),
          ),
          // In the API's order, with the API's names: never hard-coded.
          for (final category in categories) ...[
            const SizedBox(width: AppSpacing.sm),
            CategoryChip(
              label: category.name,
              selected: category.id == selectedId,
              onTap: () => onSelected(category.id),
            ),
          ],
        ],
      ),
    );
  }
}

/// Skeletons shaped like the chips and cards while the menu loads.
class _LoadingSlivers extends StatelessWidget {
  const _LoadingSlivers();

  @override
  Widget build(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    final columns = scaler.scale(1) > 1.5 ? 1 : 2;
    return SliverMainAxisGroup(
      slivers: [
        const SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              AppSpacing.screen,
              AppSpacing.md,
              AppSpacing.screen,
              AppSpacing.lg,
            ),
            child: Shimmer(
              child: Row(
                children: [
                  ShimmerBox(width: 64, height: 40, radius: AppRadius.chip),
                  SizedBox(width: AppSpacing.sm),
                  ShimmerBox(width: 96, height: 40, radius: AppRadius.chip),
                  SizedBox(width: AppSpacing.sm),
                  ShimmerBox(width: 80, height: 40, radius: AppRadius.chip),
                ],
              ),
            ),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screen),
          sliver: SliverGrid(
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: columns,
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              childAspectRatio: columns == 1 ? 1.05 : 0.72,
            ),
            delegate: SliverChildBuilderDelegate(
              (context, _) => const ShimmerCard(),
              childCount: 4,
            ),
          ),
        ),
      ],
    );
  }
}
