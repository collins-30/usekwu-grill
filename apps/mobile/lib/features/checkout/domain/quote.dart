/// The server's price for a cart (`POST /checkout/quote`, or `details.quote` of a
/// PRICE_CHANGED error). The ONLY prices that count: amounts in the cart are display-only.
class Quote {
  const Quote({
    required this.lines,
    required this.subtotalKobo,
    required this.deliveryFeeKobo,
    required this.totalKobo,
    required this.zoneName,
  });

  final List<QuoteLine> lines;
  final int subtotalKobo;
  final int deliveryFeeKobo;
  final int totalKobo;
  final String zoneName;

  factory Quote.fromJson(Map<String, dynamic> json) => Quote(
    lines: (json['lines'] as List<dynamic>)
        .map((l) => QuoteLine.fromJson(l as Map<String, dynamic>))
        .toList(growable: false),
    subtotalKobo: (json['subtotalKobo'] as num).toInt(),
    deliveryFeeKobo: (json['deliveryFeeKobo'] as num).toInt(),
    totalKobo: (json['totalKobo'] as num).toInt(),
    zoneName: (json['deliveryZone'] as Map<String, dynamic>)['name'] as String,
  );
}

class QuoteLine {
  const QuoteLine({
    required this.productName,
    required this.variantName,
    required this.addOnNames,
    required this.quantity,
    required this.lineTotalKobo,
  });

  final String productName;
  final String variantName;
  final List<String> addOnNames;
  final int quantity;
  final int lineTotalKobo;

  factory QuoteLine.fromJson(Map<String, dynamic> json) => QuoteLine(
    productName: json['productName'] as String,
    variantName: json['variantName'] as String,
    addOnNames: (json['addOns'] as List<dynamic>)
        .map((a) => (a as Map<String, dynamic>)['name'] as String)
        .toList(growable: false),
    quantity: (json['quantity'] as num).toInt(),
    lineTotalKobo: (json['lineTotalKobo'] as num).toInt(),
  );
}
