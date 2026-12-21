import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/utils/money.dart';
import '../../../core/widgets/error_view.dart';
import '../../cart/application/cart_controller.dart';
import '../../cart/presentation/cart_screen.dart';
import '../data/menu_repository.dart';
import '../domain/menu.dart';
import 'product_sheet.dart';

class MenuScreen extends ConsumerWidget {
  const MenuScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final menu = ref.watch(menuProvider);
    Future<void> refresh() => ref.refresh(menuProvider.future);

    return Scaffold(
      appBar: AppBar(title: const Text('Menu'), actions: const [CartButton()]),
      body: menu.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => ErrorView(
          error: error,
          onRetry: () => ref.invalidate(menuProvider),
        ),
        data: (menu) => RefreshIndicator(
          onRefresh: refresh,
          child: menu.isEmpty
              ? ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: const [
                    SizedBox(height: 120),
                    Center(
                      child: Text(
                        'Nothing on the menu right now. Check back soon!',
                      ),
                    ),
                  ],
                )
              : _MenuList(menu: menu),
        ),
      ),
    );
  }
}

class _MenuList extends StatelessWidget {
  const _MenuList({required this.menu});

  final Menu menu;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final children = <Widget>[];
    for (final category in menu.categories) {
      children.add(
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                category.name,
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              if (category.description != null)
                Text(category.description!, style: theme.textTheme.bodyMedium),
            ],
          ),
        ),
      );
      for (final product in category.products) {
        children.add(_ProductTile(product: product));
      }
    }
    children.add(const SizedBox(height: 24));

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      children: children,
    );
  }
}

class _ProductTile extends StatelessWidget {
  const _ProductTile({required this.product});

  final MenuProduct product;

  @override
  Widget build(BuildContext context) {
    final price = formatNaira(product.fromPriceKobo);
    return ListTile(
      leading: ProductImage(url: product.imageUrl, size: 56),
      title: Text(product.name),
      subtitle: product.description == null
          ? null
          : Text(
              product.description!,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
      trailing: Text(
        product.hasChoices ? 'from $price' : price,
        style: Theme.of(context).textTheme.titleSmall,
      ),
      onTap: () => showProductSheet(context, product),
    );
  }
}

/// Product photo, or a placeholder when there is none or it fails to load.
class ProductImage extends StatelessWidget {
  const ProductImage({super.key, required this.url, required this.size});

  final String? url;
  final double size;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final placeholder = Container(
      width: size,
      height: size,
      color: scheme.primaryContainer,
      child: Icon(Icons.restaurant, color: scheme.onPrimaryContainer),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: url == null
          ? placeholder
          : Image.network(
              url!,
              width: size,
              height: size,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => placeholder,
            ),
    );
  }
}

/// Cart icon with a badge showing how many portions are in the cart.
class CartButton extends ConsumerWidget {
  const CartButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count = ref.watch(cartCountProvider);
    return IconButton(
      tooltip: count == 0 ? 'Cart' : 'Cart, $count items',
      onPressed: () =>
          Navigator.of(context)
              .push(MaterialPageRoute(builder: (_) => const CartScreen())),
      icon: Badge(
        isLabelVisible: count > 0,
        label: Text('$count'),
        child: const Icon(Icons.shopping_bag_outlined),
      ),
    );
  }
}
