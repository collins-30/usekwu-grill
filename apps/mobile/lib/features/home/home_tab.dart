import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Tabs of the signed-in shell.
enum HomeTab { menu, orders, profile }

/// The selected bottom-navigation tab (so other screens can switch it, e.g. "View my orders").
final homeTabProvider = NotifierProvider<HomeTabController, HomeTab>(
  HomeTabController.new,
);

class HomeTabController extends Notifier<HomeTab> {
  @override
  HomeTab build() => HomeTab.menu;

  void select(HomeTab tab) => state = tab;
}
