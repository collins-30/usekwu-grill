import '../../payments/domain/payment.dart';

/// Customer-facing labels for order statuses.
String orderStatusLabel(String status) => switch (status) {
  'PENDING_PAYMENT' => 'Awaiting payment',
  'CONFIRMED' => 'Confirmed',
  'PREPARING' => 'Being prepared',
  'READY' => 'Ready',
  'OUT_FOR_DELIVERY' => 'Out for delivery',
  'DELIVERED' => 'Delivered',
  'CANCELLED' => 'Cancelled',
  _ => status,
};

class OrderAddOn {
  const OrderAddOn({required this.name, required this.priceKobo, this.id});

  final String name;
  final int priceKobo;

  /// The add-on's id, for "Order again" (matched against the current menu).
  final String? id;

  factory OrderAddOn.fromJson(Map<String, dynamic> json) => OrderAddOn(
    name: json['name'] as String,
    priceKobo: (json['priceKobo'] as num).toInt(),
    id: json['id'] as String?,
  );
}

/// A line of a placed order: names and prices as they were when it was placed.
class OrderLine {
  const OrderLine({
    required this.productName,
    required this.variantName,
    required this.unitPriceKobo,
    required this.addOns,
    required this.quantity,
    required this.lineTotalKobo,
    this.productId,
    this.variantId,
  });

  /// Ids of the product and size, for "Order again" (matched against the current menu).
  final String? productId;
  final String? variantId;

  final String productName;
  final String variantName;
  final int unitPriceKobo;
  final List<OrderAddOn> addOns;
  final int quantity;
  final int lineTotalKobo;

  factory OrderLine.fromJson(Map<String, dynamic> json) => OrderLine(
    productName: json['productName'] as String,
    variantName: json['variantName'] as String,
    unitPriceKobo: (json['unitPriceKobo'] as num).toInt(),
    addOns: (json['addOns'] as List<dynamic>? ?? const [])
        .map((a) => OrderAddOn.fromJson(a as Map<String, dynamic>))
        .toList(growable: false),
    quantity: (json['quantity'] as num).toInt(),
    lineTotalKobo: (json['lineTotalKobo'] as num).toInt(),
    productId: json['productId'] as String?,
    variantId: json['variantId'] as String?,
  );
}

class Order {
  const Order({
    required this.id,
    required this.number,
    required this.status,
    required this.deliveryZoneName,
    required this.deliveryAddress,
    required this.deliveryLandmark,
    required this.contactPhone,
    required this.notes,
    required this.subtotalKobo,
    required this.deliveryFeeKobo,
    required this.totalKobo,
    required this.createdAt,
    required this.items,
    this.paymentState = PaymentState.unpaid,
    this.paymentMethod,
  });

  final String id;

  /// Human-friendly order number, e.g. 123
  final int number;
  final String status;
  final String? deliveryZoneName;
  final String? deliveryAddress;
  final String? deliveryLandmark;
  final String contactPhone;
  final String? notes;
  final int subtotalKobo;
  final int deliveryFeeKobo;
  final int totalKobo;
  final DateTime createdAt;
  final List<OrderLine> items;

  /// What to show about the payment (decided by the server).
  final PaymentState paymentState;

  /// `CARD` or `TRANSFER` for the latest payment attempt, if any.
  final String? paymentMethod;

  String get paymentLabel => paymentStateLabel(paymentState, paymentMethod);

  String get statusLabel => orderStatusLabel(status);
  int get itemCount => items.fold<int>(0, (sum, line) => sum + line.quantity);

  factory Order.fromJson(Map<String, dynamic> json) => Order(
    id: json['id'] as String,
    number: (json['number'] as num).toInt(),
    status: json['status'] as String,
    deliveryZoneName: json['deliveryZoneName'] as String?,
    deliveryAddress: json['deliveryAddress'] as String?,
    deliveryLandmark: json['deliveryLandmark'] as String?,
    contactPhone: json['contactPhone'] as String,
    notes: json['notes'] as String?,
    subtotalKobo: (json['subtotalKobo'] as num).toInt(),
    deliveryFeeKobo: (json['deliveryFeeKobo'] as num).toInt(),
    totalKobo: (json['totalKobo'] as num).toInt(),
    createdAt: DateTime.parse(json['createdAt'] as String),
    items: (json['items'] as List<dynamic>)
        .map((i) => OrderLine.fromJson(i as Map<String, dynamic>))
        .toList(growable: false),
    paymentState: PaymentState.parse(json['paymentState'] as String?),
    paymentMethod: json['paymentMethod'] as String?,
  );
}
