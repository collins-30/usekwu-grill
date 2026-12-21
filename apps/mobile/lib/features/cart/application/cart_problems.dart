import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../domain/cart_item.dart';
import 'cart_controller.dart';

/// Cart lines the server refused at checkout (CART_INVALID), keyed by cart line id,
/// with the message to show next to each one. Cleared for a line once it is changed
/// or removed.
final cartProblemsProvider =
    NotifierProvider<CartProblemsController, Map<String, String>>(
      CartProblemsController.new,
    );

class CartProblemsController extends Notifier<Map<String, String>> {
  @override
  Map<String, String> build() {
    // Drop problems for lines that were edited or removed.
    ref.listen(cartProvider, (previous, next) {
      if (state.isEmpty || previous == null) return;
      final unchanged = {
        for (final item in next)
          if (previous.any(
            (p) => p.id == item.id && p.quantity == item.quantity,
          ))
            item.id,
      };
      final kept = {
        for (final entry in state.entries)
          if (unchanged.contains(entry.key)) entry.key: entry.value,
      };
      if (kept.length != state.length) state = kept;
    });
    return const {};
  }

  /// Maps a CART_INVALID error onto the cart lines that were sent, in order.
  /// Returns how many lines were flagged.
  int setFromError(ApiException error, List<CartItem> sentItems) {
    final problems = cartProblemsFromError(error, sentItems);
    state = problems;
    return problems.length;
  }

  void clear() => state = const {};
}

/// The `details` of a CART_INVALID error list problem lines by their `index` in the
/// cart that was sent: `{ index, productName, message, problems: [...] }`.
Map<String, String> cartProblemsFromError(
  ApiException error,
  List<CartItem> sentItems,
) {
  final details = error.details;
  if (error.code != ApiException.cartInvalid || details is! List) {
    return const {};
  }
  final result = <String, String>{};
  for (final line in details) {
    if (line is! Map) continue;
    final index = line['index'];
    if (index is! int || index < 0 || index >= sentItems.length) continue;
    final message = line['message'];
    result[sentItems[index].id] = message is String
        ? message
        : 'This item is no longer available';
  }
  return result;
}
