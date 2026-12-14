/// The public menu, as returned by `GET /menu`. Only available items are
/// included; prices are in kobo.
class Menu {
  const Menu(this.categories);

  final List<MenuCategory> categories;

  bool get isEmpty => categories.isEmpty;

  factory Menu.fromJson(Map<String, dynamic> json) =>
      Menu(_list(json['categories'], MenuCategory.fromJson));
}

class MenuCategory {
  const MenuCategory({
    required this.id,
    required this.name,
    required this.description,
    required this.products,
  });

  final String id;
  final String name;
  final String? description;
  final List<MenuProduct> products;

  factory MenuCategory.fromJson(Map<String, dynamic> json) => MenuCategory(
    id: json['id'] as String,
    name: json['name'] as String,
    description: json['description'] as String?,
    products: _list(json['products'], MenuProduct.fromJson),
  );
}

class MenuProduct {
  const MenuProduct({
    required this.id,
    required this.name,
    required this.description,
    required this.imageUrl,
    required this.variants,
    required this.addOns,
  });

  final String id;
  final String name;
  final String? description;
  final String? imageUrl;

  /// Sizes such as "Small" / "Large" or "50cl" / "1L", each with its own price.
  /// The API only lists products that have at least one.
  final List<MenuOption> variants;
  final List<MenuOption> addOns;

  /// The cheapest size, for "from ₦…" labels.
  int get fromPriceKobo =>
      variants.map((v) => v.priceKobo).reduce((a, b) => a < b ? a : b);

  bool get hasChoices => variants.length > 1;

  factory MenuProduct.fromJson(Map<String, dynamic> json) => MenuProduct(
    id: json['id'] as String,
    name: json['name'] as String,
    description: json['description'] as String?,
    imageUrl: json['imageUrl'] as String?,
    variants: _list(json['variants'], MenuOption.fromJson),
    addOns: _list(json['addOns'], MenuOption.fromJson),
  );
}

/// A variant (size) or an add-on.
class MenuOption {
  const MenuOption({
    required this.id,
    required this.name,
    required this.priceKobo,
  });

  final String id;
  final String name;
  final int priceKobo;

  factory MenuOption.fromJson(Map<String, dynamic> json) => MenuOption(
    id: json['id'] as String,
    name: json['name'] as String,
    priceKobo: (json['priceKobo'] as num).toInt(),
  );
}

List<T> _list<T>(Object? raw, T Function(Map<String, dynamic>) fromJson) =>
    (raw as List<dynamic>? ?? const [])
        .map((item) => fromJson(item as Map<String, dynamic>))
        .toList(growable: false);
