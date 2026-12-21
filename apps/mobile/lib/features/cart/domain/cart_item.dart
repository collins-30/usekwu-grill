/// An add-on chosen for a cart line, e.g. Extra Chips.
class CartAddOn {
  const CartAddOn({
    required this.id,
    required this.name,
    required this.priceKobo,
  });

  final String id;
  final String name;

  /// Price when it was added: for display only, the server re-prices at checkout.
  final int priceKobo;

  factory CartAddOn.fromJson(Map<String, dynamic> json) => CartAddOn(
    id: json['id'] as String,
    name: json['name'] as String,
    priceKobo: (json['priceKobo'] as num).toInt(),
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'priceKobo': priceKobo,
  };
}

/// One line in the cart. Prices are what the menu showed when it was added and are
/// for DISPLAY only: the server's checkout quote is the only price that counts.
class CartItem {
  const CartItem({
    required this.id,
    required this.productId,
    required this.productName,
    required this.variantId,
    required this.variantName,
    required this.unitPriceKobo,
    required this.addOns,
    required this.quantity,
  });

  /// Local id of this cart line (not a server id).
  final String id;
  final String productId;
  final String productName;
  final String variantId;
  final String variantName;
  final int unitPriceKobo;
  final List<CartAddOn> addOns;
  final int quantity;

  int get unitTotalKobo =>
      unitPriceKobo +
      addOns.fold<int>(0, (sum, addOn) => sum + addOn.priceKobo);
  int get lineTotalKobo => unitTotalKobo * quantity;

  /// Lines with the same product, size and add-ons are merged when added.
  String get mergeKey {
    final addOnIds = addOns.map((a) => a.id).toList()..sort();
    return '$productId|$variantId|${addOnIds.join(',')}';
  }

  /// The body the API expects for this line (no prices: the server sets them).
  Map<String, dynamic> toApiJson() => {
    'productId': productId,
    'variantId': variantId,
    'addOnIds': addOns.map((a) => a.id).toList(),
    'quantity': quantity,
  };

  CartItem copyWith({int? quantity}) => CartItem(
    id: id,
    productId: productId,
    productName: productName,
    variantId: variantId,
    variantName: variantName,
    unitPriceKobo: unitPriceKobo,
    addOns: addOns,
    quantity: quantity ?? this.quantity,
  );

  factory CartItem.fromJson(Map<String, dynamic> json) => CartItem(
    id: json['id'] as String,
    productId: json['productId'] as String,
    productName: json['productName'] as String,
    variantId: json['variantId'] as String,
    variantName: json['variantName'] as String,
    unitPriceKobo: (json['unitPriceKobo'] as num).toInt(),
    addOns: (json['addOns'] as List<dynamic>)
        .map((a) => CartAddOn.fromJson(a as Map<String, dynamic>))
        .toList(growable: false),
    quantity: (json['quantity'] as num).toInt(),
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'productId': productId,
    'productName': productName,
    'variantId': variantId,
    'variantName': variantName,
    'unitPriceKobo': unitPriceKobo,
    'addOns': addOns.map((a) => a.toJson()).toList(),
    'quantity': quantity,
  };
}
