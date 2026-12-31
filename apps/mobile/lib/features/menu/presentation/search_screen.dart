import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/empty_state.dart';
import '../../../core/widgets/error_view.dart';
import '../../../core/widgets/shimmer.dart';
import '../../home/home_tab.dart';
import '../data/menu_repository.dart';
import '../domain/menu.dart';
import 'product_card.dart';

/// Products whose name, category or description contains every word of [query]
/// (case-insensitive), in menu order. Works on the menu already loaded on the phone.
List<MenuProduct> searchMenu(Menu menu, String query) {
  final words = query
      .toLowerCase()
      .split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty);
  if (words.isEmpty) return const [];
  return [
    for (final category in menu.categories)
      for (final product in category.products)
        if (words.every(
          (word) => [
            product.name,
            category.name,
            product.description ?? '',
          ].any((text) => text.toLowerCase().contains(word)),
        ))
          product,
  ];
}

/// The Search tab: filters the loaded menu as you type.
class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key});

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  final _query = TextEditingController();
  final _focus = FocusNode();

  @override
  void dispose() {
    _query.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // The search pill on Home asks for the field to be focused.
    ref.listen(searchFocusRequestProvider, (_, _) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _focus.requestFocus();
      });
    });
    final menu = ref.watch(menuProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Search')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.screen,
              AppSpacing.xs,
              AppSpacing.screen,
              AppSpacing.md,
            ),
            child: ValueListenableBuilder(
              valueListenable: _query,
              builder: (context, value, _) => TextField(
                controller: _query,
                focusNode: _focus,
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: 'Search dishes and categories',
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: value.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'Clear search',
                          icon: const Icon(Icons.close),
                          onPressed: _query.clear,
                        ),
                ),
              ),
            ),
          ),
          Expanded(
            child: menu.when(
              loading: () => const _Loading(),
              error: (error, _) => ErrorView(
                error: error,
                onRetry: () => ref.invalidate(menuProvider),
              ),
              data: (menu) => ValueListenableBuilder(
                valueListenable: _query,
                builder: (context, value, _) {
                  final query = value.text.trim();
                  if (query.isEmpty) {
                    return const EmptyState(
                      icon: Icons.search,
                      title: 'Find something tasty',
                      message: 'Search by dish, category or description.',
                    );
                  }
                  final results = searchMenu(menu, query);
                  if (results.isEmpty) {
                    return EmptyState(
                      icon: Icons.search_off,
                      title: 'Nothing found',
                      message: 'No dishes match "$query". Try another word.',
                    );
                  }
                  return RefreshIndicator(
                    color: AppColors.lightGreen,
                    onRefresh: () => ref.refresh(menuProvider.future),
                    child: CustomScrollView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      keyboardDismissBehavior:
                          ScrollViewKeyboardDismissBehavior.onDrag,
                      slivers: [
                        SliverToBoxAdapter(
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(
                              AppSpacing.screen,
                              0,
                              AppSpacing.screen,
                              AppSpacing.sm + 4,
                            ),
                            child: Semantics(
                              liveRegion: true,
                              child: Text(
                                results.length == 1
                                    ? '1 dish'
                                    : '${results.length} dishes',
                                style: theme.textTheme.bodyMedium,
                              ),
                            ),
                          ),
                        ),
                        SliverProductGrid(products: results, section: 'search'),
                        const SliverToBoxAdapter(
                          child: SizedBox(height: AppSpacing.lg),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Loading extends StatelessWidget {
  const _Loading();

  @override
  Widget build(BuildContext context) {
    return GridView.count(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screen),
      crossAxisCount: 2,
      mainAxisSpacing: 12,
      crossAxisSpacing: 12,
      childAspectRatio: 0.72,
      physics: const NeverScrollableScrollPhysics(),
      children: const [ShimmerCard(), ShimmerCard()],
    );
  }
}
