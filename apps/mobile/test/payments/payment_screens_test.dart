import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:usekwu_grill/core/network/api_exception.dart';
import 'package:usekwu_grill/features/orders/domain/order.dart';
import 'package:usekwu_grill/features/payments/data/payments_repository.dart';
import 'package:usekwu_grill/features/payments/domain/payment.dart';
import 'package:usekwu_grill/features/payments/presentation/card_checkout_screen.dart';
import 'package:usekwu_grill/features/payments/presentation/pay_screen.dart';
import 'package:usekwu_grill/features/payments/presentation/payment_result_screen.dart';
import 'package:usekwu_grill/features/payments/presentation/transfer_screen.dart';

PaymentStatus _status(
  String state, {
  String method = 'CARD',
  bool verified = true,
}) => PaymentStatus.fromJson({
  'state': state,
  'verified': verified,
  'order': {'status': state == 'PAID' ? 'CONFIRMED' : 'PENDING_PAYMENT'},
  'payment': {'method': method},
});

const _instructions = TransferInstructions(
  account: TransferAccount(
    bankName: 'Moniepoint MFB',
    accountName: 'Usekwu Grill Test',
    accountNumber: '0123456789',
  ),
  amountKobo: 250000,
  narration: 'Order 12',
  payBy: null,
);

final _order = Order.fromJson({
  'id': 'order-12',
  'number': 12,
  'status': 'PENDING_PAYMENT',
  'deliveryZoneName': 'Woji',
  'deliveryAddress': '12 Woji Road',
  'deliveryLandmark': null,
  'contactPhone': '+2348030000000',
  'notes': null,
  'subtotalKobo': 100000,
  'deliveryFeeKobo': 150000,
  'totalKobo': 250000,
  'createdAt': '2026-12-22T12:00:00.000Z',
  'items': <Object>[],
});

/// Answers from a queue; when it runs out, repeats the last answer.
class _FakePayments extends PaymentsRepository {
  _FakePayments() : super(Dio());

  final List<Object> statuses = [];
  int statusCalls = 0;
  Object? startCardResult;
  Object? transferResult;

  Object _take() {
    statusCalls++;
    return statuses.length > 1 ? statuses.removeAt(0) : statuses.first;
  }

  @override
  Future<PaymentStatus> status(String orderId) async {
    final next = _take();
    if (next is Exception) throw next;
    return next as PaymentStatus;
  }

  @override
  Future<CardCheckout> startCard(String orderId) async {
    final result =
        startCardResult ??
        const CardCheckout(
          checkoutUrl: 'https://sandbox.sdk.monnify.com/checkout/MNFY|1|2',
          paymentReference: 'UG-12-abc',
        );
    if (result is Exception) throw result;
    return result as CardCheckout;
  }

  @override
  Future<TransferInstructions> chooseTransfer(String orderId) async {
    final result = transferResult ?? _instructions;
    if (result is Exception) throw result;
    return result as TransferInstructions;
  }
}

void main() {
  late _FakePayments payments;
  setUp(() => payments = _FakePayments());

  Future<void> show(
    WidgetTester tester,
    Widget screen, {
    OpenCheckout? openCheckout,
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          paymentsRepositoryProvider.overrideWithValue(payments),
          paymentPollDelaysProvider.overrideWithValue(
            List.filled(8, Duration.zero),
          ),
          if (openCheckout != null)
            openCheckoutProvider.overrideWithValue(openCheckout),
        ],
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => Navigator.of(context)
                      .push(MaterialPageRoute<void>(builder: (_) => screen)),
                  child: const Text('open'),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
  }

  const result = PaymentResultScreen(orderId: 'order-12', orderNumber: 12);

  group('PaymentResultScreen', () {
    testWidgets('shows "Payment confirmed" only once the server says PAID', (
      tester,
    ) async {
      payments.statuses.addAll([
        _status('PENDING'),
        _status('PENDING'),
        _status('PAID'),
      ]);
      await show(tester, result);
      expect(find.text('Payment confirmed'), findsOneWidget);
      expect(payments.statusCalls, 3);
    });

    testWidgets(
      'REL-04: coming back from the card page is not success on its own',
      (tester) async {
        payments.statuses.add(_status('PENDING'));
        await show(tester, result);
        expect(find.text('Payment confirmed'), findsNothing);
        expect(find.text("Payment pending, we'll update you"), findsOneWidget);
        expect(find.text('Try again'), findsOneWidget);
        expect(find.text('Check again'), findsOneWidget);
        expect(
          payments.statusCalls,
          8,
        ); // kept asking, about a minute in real time
      },
    );

    testWidgets('"Check again" asks the server again and can then confirm', (
      tester,
    ) async {
      payments.statuses.add(_status('PENDING'));
      await show(tester, result);
      payments.statuses
        ..clear()
        ..add(_status('PAID'));
      await tester.tap(find.text('Check again'));
      await tester.pumpAndSettle();
      expect(find.text('Payment confirmed'), findsOneWidget);
    });

    testWidgets('a declined card shows "Payment failed, try again"', (
      tester,
    ) async {
      payments.statuses.addAll([_status('PENDING'), _status('FAILED')]);
      await show(tester, result);
      expect(find.text('Payment failed, try again'), findsOneWidget);
      expect(payments.statusCalls, 2);
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(find.text('open'), findsOneWidget); // back to choose again
    });

    testWidgets('no connection is never success: it ends as pending', (
      tester,
    ) async {
      payments.statuses.add(const ApiException(ApiException.unreachable));
      await show(tester, result);
      expect(find.text('Payment confirmed'), findsNothing);
      expect(find.text("Payment pending, we'll update you"), findsOneWidget);
    });

    testWidgets(
      'Monnify unreachable on the server (unverified PENDING) is pending',
      (tester) async {
        payments.statuses.add(_status('PENDING', verified: false));
        await show(tester, result);
        expect(find.text("Payment pending, we'll update you"), findsOneWidget);
      },
    );

    testWidgets('closing the card page yourself checks only briefly', (
      tester,
    ) async {
      payments.statuses.add(_status('PENDING'));
      await show(
        tester,
        const PaymentResultScreen(
          orderId: 'order-12',
          orderNumber: 12,
          quickCheck: true,
        ),
      );
      expect(payments.statusCalls, 3);
      expect(find.text("Payment pending, we'll update you"), findsOneWidget);
    });

    testWidgets('a cancelled order says so', (tester) async {
      payments.statuses.add(_status('CANCELLED'));
      await show(tester, result);
      expect(find.text('This order was cancelled'), findsOneWidget);
    });

    testWidgets('a payment under review explains what happens next', (
      tester,
    ) async {
      payments.statuses.add(_status('REVIEW'));
      await show(tester, result);
      expect(find.text("We're checking your payment"), findsOneWidget);
      expect(find.text('Payment confirmed'), findsNothing);
    });

    testWidgets('shows a spinner while checking', (tester) async {
      payments.statuses.add(_status('PENDING'));
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            paymentsRepositoryProvider.overrideWithValue(payments),
            paymentPollDelaysProvider.overrideWithValue(const [
              Duration(seconds: 5),
            ]),
          ],
          child: const MaterialApp(home: result),
        ),
      );
      expect(find.text('Checking your payment…'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
      await tester.pumpAndSettle();
      expect(find.text("Payment pending, we'll update you"), findsOneWidget);
    });
  });

  group('PayScreen', () {
    testWidgets('card: opens the checkout, then checks with the server', (
      tester,
    ) async {
      Uri? opened;
      payments.statuses.add(_status('PAID'));
      await show(
        tester,
        PayScreen(order: _order, justPlaced: true),
        openCheckout: (context, uri) async {
          opened = uri;
          return CheckoutExit.returned;
        },
      );
      expect(find.text('Order #12 placed'), findsOneWidget);
      expect(find.text('How do you want to pay?'), findsOneWidget);

      await tester.tap(find.text('Pay with card'));
      await tester.pumpAndSettle();

      expect(
        opened.toString(),
        'https://sandbox.sdk.monnify.com/checkout/MNFY%7C1%7C2',
      );
      expect(find.text('Payment confirmed'), findsOneWidget);
    });

    testWidgets('transfer: shows where to send the money', (tester) async {
      await show(tester, PayScreen(order: _order));
      await tester.tap(find.text('Bank transfer'));
      await tester.pumpAndSettle();
      expect(find.byType(TransferScreen), findsOneWidget);
    });

    testWidgets('an order that can no longer be paid explains why', (
      tester,
    ) async {
      payments.startCardResult = const ApiException(
        'This order was cancelled. Please place a new order.',
        statusCode: 409,
        code: 'ORDER_NOT_PAYABLE',
      );
      await show(tester, PayScreen(order: _order));
      await tester.tap(find.text('Pay with card'));
      // The button spinner keeps animating behind the dialog, so pump by hand.
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(
        find.text('This order was cancelled. Please place a new order.'),
        findsOneWidget,
      );
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      expect(find.text('open'), findsOneWidget); // sent back to the start
    });

    testWidgets('transfer not set up: says so and stays on the screen', (
      tester,
    ) async {
      payments.transferResult = const ApiException(
        'Bank transfer is not available right now. Please pay by card.',
        statusCode: 503,
        code: 'TRANSFER_UNAVAILABLE',
      );
      await show(tester, PayScreen(order: _order));
      await tester.tap(find.text('Bank transfer'));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Bank transfer is not available right now. Please pay by card.',
        ),
        findsOneWidget,
      );
      expect(find.text('How do you want to pay?'), findsOneWidget);
    });
  });

  group('TransferScreen', () {
    testWidgets('bank details, exact amount, narration and the promise', (
      tester,
    ) async {
      await show(
        tester,
        const TransferScreen(orderNumber: 12, instructions: _instructions),
      );
      expect(find.text('Moniepoint MFB'), findsOneWidget);
      expect(find.text('0123456789'), findsOneWidget);
      expect(find.text('Usekwu Grill Test'), findsOneWidget);
      expect(find.text('Order 12'), findsOneWidget);
      expect(find.text('Send exactly ₦2,500 to:'), findsOneWidget);
      expect(
        find.text(
          "We'll confirm your order once the restaurant sees your transfer.",
        ),
        findsOneWidget,
      );
    });

    testWidgets('copy buttons put the value on the clipboard', (tester) async {
      final copied = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            copied.add((call.arguments as Map)['text'] as String);
          }
          return null;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        ),
      );

      await show(
        tester,
        const TransferScreen(orderNumber: 12, instructions: _instructions),
      );
      await tester.tap(find.byTooltip('Copy Account number'));
      await tester.pump();
      await tester.tap(find.byTooltip('Copy Amount'));
      await tester.pump();
      await tester.tap(find.byTooltip('Copy Description / narration'));
      await tester.pump();

      expect(copied, ['0123456789', '2500', 'Order 12']);
      expect(find.text('Description / narration copied'), findsOneWidget);
    });
  });

  group('models', () {
    test('order payment state and labels', () {
      final order = Order.fromJson({
        ..._orderJson,
        'paymentState': 'PENDING',
        'paymentMethod': 'TRANSFER',
      });
      expect(order.paymentState, PaymentState.pending);
      expect(order.paymentLabel, 'Waiting for your transfer');
      expect(
        _order.paymentState,
        PaymentState.unpaid,
      ); // older API answers have no field
      expect(paymentStateLabel(PaymentState.paid, 'CARD'), 'Paid by card');
    });

    test('recognises the Monnify return address', () {
      expect(
        isMonnifyReturn(
          'https://api.test/payments/monnify/return?paymentReference=x',
        ),
        isTrue,
      );
      expect(
        isMonnifyReturn('https://sandbox.sdk.monnify.com/checkout/x'),
        isFalse,
      );
    });
  });
}

const _orderJson = <String, Object?>{
  'id': 'order-12',
  'number': 12,
  'status': 'PENDING_PAYMENT',
  'deliveryZoneName': 'Woji',
  'deliveryAddress': '12 Woji Road',
  'deliveryLandmark': null,
  'contactPhone': '+2348030000000',
  'notes': null,
  'subtotalKobo': 100000,
  'deliveryFeeKobo': 150000,
  'totalKobo': 250000,
  'createdAt': '2026-12-22T12:00:00.000Z',
  'items': <Object>[],
};
