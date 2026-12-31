import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

/// Tabs of the signed-in shell, in the same order as the bottom bar (HomeShell uses the index).
/// `menu` is the Home tab.
enum HomeTab { menu, search, cart, orders, profile }

/// The selected bottom-navigation tab (so other screens can switch it, e.g. "View my orders").
final homeTabProvider = NotifierProvider<HomeTabController, HomeTab>(
  HomeTabController.new,
);

class HomeTabController extends Notifier<HomeTab> {
  @override
  HomeTab build() => HomeTab.menu;

  void select(HomeTab tab) => state = tab;
}

/// Bumped when something asks for the search field to be focused (the search pill on Home).
final searchFocusRequestProvider = NotifierProvider<SearchFocusRequest, int>(
  SearchFocusRequest.new,
);

class SearchFocusRequest extends Notifier<int> {
  @override
  int build() => 0;

  void request() => state++;
}

/// Goes back to the shell and shows the Cart tab: there is only ever one cart screen.
/// Used by "View cart" and the cart bar from anywhere in the app.
void openCartTab(BuildContext context) => cartTabOpener(context)();

/// Same as [openCartTab], but reads what it needs now and returns the action, for buttons that
/// may be pressed after [context] is gone (e.g. a snackbar's "View cart").
VoidCallback cartTabOpener(BuildContext context) {
  final container = ProviderScope.containerOf(context, listen: false);
  final navigator = Navigator.of(context);
  return () {
    navigator.popUntil((route) => route.isFirst);
    container.read(homeTabProvider.notifier).select(HomeTab.cart);
  };
}

/// Shows the Search tab with its field focused.
void openSearchTab(WidgetRef ref) {
  ref.read(homeTabProvider.notifier).select(HomeTab.search);
  ref.read(searchFocusRequestProvider.notifier).request();
}
