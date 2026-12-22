/// What the app shows about an order's payment. Always decided by the API (which
/// asks Monnify or a manager confirms the transfer), never by the app itself.
enum PaymentState {
  unpaid,
  pending,
  failed,
  paid,
  cancelled,
  review,
  refunded;

  static PaymentState parse(String? value) => switch (value) {
    'PENDING' => pending,
    'FAILED' => failed,
    'PAID' => paid,
    'CANCELLED' => cancelled,
    'REVIEW' => review,
    'REFUNDED' => refunded,
    _ => unpaid,
  };

  /// No point asking again: the answer won't change by itself.
  bool get isFinal =>
      this == paid || this == cancelled || this == review || this == refunded;
}

/// Customer-facing words for a payment state. [method] is `CARD` or `TRANSFER`.
String paymentStateLabel(PaymentState state, String? method) => switch (state) {
  PaymentState.unpaid => 'Not paid yet',
  PaymentState.pending =>
    method == 'TRANSFER' ? 'Waiting for your transfer' : 'Payment pending',
  PaymentState.failed => 'Payment failed',
  PaymentState.paid =>
    method == 'TRANSFER' ? 'Paid by transfer' : 'Paid by card',
  PaymentState.cancelled => 'Not paid in time',
  PaymentState.review => 'Payment being checked',
  PaymentState.refunded => 'Refunded',
};

/// Answer of `GET /orders/:id/payment-status`.
class PaymentStatus {
  const PaymentStatus({
    required this.state,
    required this.verified,
    required this.orderStatus,
    required this.method,
  });

  final PaymentState state;

  /// False when the server couldn't reach Monnify: the state may be out of date.
  final bool verified;
  final String orderStatus;
  final String? method;

  factory PaymentStatus.fromJson(Map<String, dynamic> json) {
    final payment = json['payment'] as Map<String, dynamic>?;
    return PaymentStatus(
      state: PaymentState.parse(json['state'] as String?),
      verified: json['verified'] as bool? ?? true,
      orderStatus: (json['order'] as Map<String, dynamic>)['status'] as String,
      method: payment?['method'] as String?,
    );
  }
}

/// Answer of `POST /orders/:id/payments/card`.
class CardCheckout {
  const CardCheckout({
    required this.checkoutUrl,
    required this.paymentReference,
  });

  final String checkoutUrl;
  final String paymentReference;

  /// Monnify links contain "|", which is not allowed in a URL as-is.
  Uri get uri => Uri.parse(checkoutUrl.replaceAll('|', '%7C'));

  factory CardCheckout.fromJson(Map<String, dynamic> json) => CardCheckout(
    checkoutUrl: json['checkoutUrl'] as String,
    paymentReference: json['paymentReference'] as String,
  );
}

/// The restaurant's POS account, from the API (set by a manager, never in the app).
class TransferAccount {
  const TransferAccount({
    required this.bankName,
    required this.accountName,
    required this.accountNumber,
  });

  final String bankName;
  final String accountName;
  final String accountNumber;

  factory TransferAccount.fromJson(Map<String, dynamic> json) =>
      TransferAccount(
        bankName: json['bankName'] as String,
        accountName: json['accountName'] as String,
        accountNumber: json['accountNumber'] as String,
      );
}

/// Answer of `POST /orders/:id/payments/transfer`.
class TransferInstructions {
  const TransferInstructions({
    required this.account,
    required this.amountKobo,
    required this.narration,
    required this.payBy,
  });

  final TransferAccount account;
  final int amountKobo;

  /// What to type as the transfer description, e.g. "Order 12"
  final String narration;
  final DateTime? payBy;

  factory TransferInstructions.fromJson(Map<String, dynamic> json) =>
      TransferInstructions(
        account: TransferAccount.fromJson(
          json['account'] as Map<String, dynamic>,
        ),
        amountKobo: (json['amountKobo'] as num).toInt(),
        narration: json['narration'] as String,
        payBy: json['paymentDueAt'] == null
            ? null
            : DateTime.parse(json['paymentDueAt'] as String).toLocal(),
      );
}
