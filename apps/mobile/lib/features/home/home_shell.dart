import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_tokens.dart';
import '../../core/widgets/motion.dart';
import '../cart/application/cart_controller.dart';
import '../cart/presentation/cart_bar.dart';
import '../cart/presentation/cart_screen.dart';
import '../menu/presentation/menu_screen.dart';
import '../menu/presentation/search_screen.dart';
import '../orders/presentation/my_orders_screen.dart';
import '../profile/presentation/profile_screen.dart';
import 'fly_to_cart.dart';
import 'home_tab.dart';

/// Signed-in shell: Home, Search, Cart, Orders and Profile in a bottom bar.
///
/// The tabs stay alive in an IndexedStack. Hidden tabs have their animations paused
/// (TickerMode) and their Hero animations off (HeroMode): the same dish can be on several
/// tabs at once, and two Heroes with one tag on screen would crash.
class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key});

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  /// The Cart tab's icon: where a dish flies to when "+" is tapped.
  final _cartIconKey = GlobalKey(debugLabel: 'cart-tab-icon');

  static const _tabs = [
    MenuScreen(),
    SearchScreen(),
    CartScreen(),
    MyOrdersScreen(),
    ProfileScreen(),
  ];

  @override
  Widget build(BuildContext context) {
    final tab = ref.watch(homeTabProvider);
    final showCartBar =
        (tab == HomeTab.menu || tab == HomeTab.search) &&
        ref.watch(cartCountProvider) > 0;

    return Scaffold(
      body: CartTarget(
        iconKey: _cartIconKey,
        child: IndexedStack(
          index: tab.index,
          children: [
            for (var i = 0; i < _tabs.length; i++)
              TickerMode(
                enabled: i == tab.index,
                child: HeroMode(enabled: i == tab.index, child: _tabs[i]),
              ),
          ],
        ),
      ),
      bottomNavigationBar: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _SlideUp(
            visible: showCartBar,
            child: CartBar(
              onOpen: () =>
                  ref.read(homeTabProvider.notifier).select(HomeTab.cart),
            ),
          ),
          _BottomBar(
            cartIconKey: _cartIconKey,
            selected: tab,
            onSelected: (t) => ref.read(homeTabProvider.notifier).select(t),
          ),
        ],
      ),
    );
  }
}

/// Slides [child] up into view (and the content above makes room for it).
class _SlideUp extends StatelessWidget {
  const _SlideUp({required this.visible, required this.child});

  final bool visible;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    // Less motion: just show or hide it. (AnimatedSize with a zero duration trips a
    // layout assertion, so it is skipped altogether.)
    if (reduceMotionOf(context)) {
      return visible ? child : const SizedBox.shrink();
    }
    const duration = AppMotion.medium;
    return AnimatedSize(
      duration: duration,
      curve: AppMotion.curve,
      alignment: Alignment.topCenter,
      child: AnimatedSlide(
        duration: duration,
        curve: AppMotion.curve,
        offset: visible ? Offset.zero : const Offset(0, 1),
        child: visible ? child : const SizedBox(width: double.infinity),
      ),
    );
  }
}

class _Destination {
  const _Destination(this.tab, this.label, this.icon, this.selectedIcon);

  final HomeTab tab;
  final String label;
  final IconData icon;
  final IconData selectedIcon;
}

// Same order as HomeTab.
const _destinations = [
  _Destination(HomeTab.menu, 'Home', Icons.home_outlined, Icons.home_rounded),
  _Destination(HomeTab.search, 'Search', Icons.search, Icons.search),
  _Destination(
    HomeTab.cart,
    'Cart',
    Icons.shopping_bag_outlined,
    Icons.shopping_bag,
  ),
  _Destination(
    HomeTab.orders,
    'Orders',
    Icons.receipt_long_outlined,
    Icons.receipt_long,
  ),
  _Destination(HomeTab.profile, 'Profile', Icons.person_outline, Icons.person),
];

/// White bottom bar; a soft green pill slides behind the active icon.
class _BottomBar extends ConsumerWidget {
  const _BottomBar({
    required this.cartIconKey,
    required this.selected,
    required this.onSelected,
  });

  final GlobalKey cartIconKey;
  final HomeTab selected;
  final ValueChanged<HomeTab> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count = ref.watch(cartCountProvider);
    final theme = Theme.of(context);
    final duration = reduceMotionOf(context) ? Duration.zero : AppMotion.medium;
    final n = _destinations.length;

    return DecoratedBox(
      decoration: const BoxDecoration(
        color: AppColors.card,
        boxShadow: AppShadows.card,
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs + 2),
          child: Stack(
            children: [
              // The pill, behind the icons.
              Positioned.fill(
                child: AnimatedAlign(
                  duration: duration,
                  curve: AppMotion.curve,
                  alignment: Alignment(-1 + 2 * selected.index / (n - 1), -1),
                  child: FractionallySizedBox(
                    widthFactor: 1 / n,
                    child: Center(
                      heightFactor: 1,
                      child: Container(
                        width: 56,
                        height: 32,
                        decoration: BoxDecoration(
                          color: AppColors.greenTint,
                          borderRadius: AppRadius.chipAll,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              Row(
                children: [
                  for (final d in _destinations)
                    Expanded(
                      child: _BarItem(
                        destination: d,
                        selected: d.tab == selected,
                        badge: d.tab == HomeTab.cart ? count : 0,
                        iconKey: d.tab == HomeTab.cart ? cartIconKey : null,
                        textStyle: theme.textTheme.labelSmall,
                        onTap: () => onSelected(d.tab),
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// One tab. When the cart count goes up, the badge does a small bump.
class _BarItem extends StatefulWidget {
  const _BarItem({
    required this.destination,
    required this.selected,
    required this.badge,
    required this.textStyle,
    required this.onTap,
    this.iconKey,
  });

  final _Destination destination;
  final bool selected;
  final int badge;
  final TextStyle? textStyle;
  final VoidCallback onTap;
  final GlobalKey? iconKey;

  @override
  State<_BarItem> createState() => _BarItemState();
}

class _BarItemState extends State<_BarItem>
    with SingleTickerProviderStateMixin {
  late final AnimationController _bump = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1000),
  );

  // Waits for the flying dish to land (about 650ms), then pops 1 -> 1.3 -> 1.
  late final Animation<double> _scale = TweenSequence<double>([
    TweenSequenceItem(tween: ConstantTween(1), weight: 40),
    TweenSequenceItem(
      tween: Tween(
        begin: 1.0,
        end: 1.3,
      ).chain(CurveTween(curve: Curves.easeOut)),
      weight: 25,
    ),
    TweenSequenceItem(
      tween: Tween(
        begin: 1.3,
        end: 1.0,
      ).chain(CurveTween(curve: Curves.easeIn)),
      weight: 35,
    ),
  ]).animate(_bump);

  @override
  void didUpdateWidget(_BarItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.badge > oldWidget.badge && !reduceMotionOf(context)) {
      _bump.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _bump.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final destination = widget.destination;
    final selected = widget.selected;
    final badge = widget.badge;
    final color = selected ? AppColors.deepGreen : AppColors.textFaint;
    final label = badge > 0
        ? '${destination.label}, $badge ${badge == 1 ? 'item' : 'items'}'
        : destination.label;
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      excludeSemantics: true,
      child: InkResponse(
        onTap: widget.onTap,
        containedInkWell: true,
        highlightShape: BoxShape.rectangle,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                height: 32,
                child: Center(
                  child: ScaleTransition(
                    key: widget.iconKey,
                    scale: _scale,
                    child: Badge(
                      isLabelVisible: badge > 0,
                      label: Text('$badge'),
                      child: Icon(
                        selected ? destination.selectedIcon : destination.icon,
                        color: color,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 2),
              Text(
                destination.label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: widget.textStyle?.copyWith(
                  color: color,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
