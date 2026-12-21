/// A Port Harcourt delivery area with its fee, as set by the owner.
class DeliveryZone {
  const DeliveryZone({
    required this.id,
    required this.name,
    required this.feeKobo,
    this.isActive = true,
  });

  final String id;
  final String name;
  final int feeKobo;

  /// False when the owner has switched the area off since an address was saved.
  final bool isActive;

  factory DeliveryZone.fromJson(Map<String, dynamic> json) => DeliveryZone(
    id: json['id'] as String,
    name: json['name'] as String,
    feeKobo: (json['feeKobo'] as num).toInt(),
    isActive: json['isActive'] as bool? ?? true,
  );
}

/// A saved delivery address (`/me/addresses`).
class Address {
  const Address({
    required this.id,
    required this.label,
    required this.addressLine,
    required this.landmark,
    required this.isDefault,
    required this.zone,
  });

  final String id;

  /// e.g. "Home", "Office"
  final String label;
  final String addressLine;
  final String? landmark;
  final bool isDefault;
  final DeliveryZone zone;

  /// "12 Woji Road (Opposite the filling station)"
  String get fullAddress =>
      landmark == null ? addressLine : '$addressLine ($landmark)';

  factory Address.fromJson(Map<String, dynamic> json) => Address(
    id: json['id'] as String,
    label: json['label'] as String,
    addressLine: json['addressLine'] as String,
    landmark: json['landmark'] as String?,
    isDefault: json['isDefault'] as bool,
    zone: DeliveryZone.fromJson(json['deliveryZone'] as Map<String, dynamic>),
  );
}

/// What the address form sends.
class AddressInput {
  const AddressInput({
    required this.label,
    required this.addressLine,
    required this.landmark,
    required this.deliveryZoneId,
  });

  final String label;
  final String addressLine;
  final String landmark;
  final String deliveryZoneId;

  Map<String, dynamic> toJson() => {
    'label': label.trim(),
    'addressLine': addressLine.trim(),
    'landmark': landmark.trim().isEmpty ? null : landmark.trim(),
    'deliveryZoneId': deliveryZoneId,
  };
}
