import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/money.dart';
import '../../../core/utils/phone.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/pressable_scale.dart';
import '../../../core/widgets/shimmer.dart';
import '../../../core/widgets/empty_state.dart';
import '../../addresses/application/addresses_controller.dart';
import '../../addresses/domain/address.dart';
import '../../addresses/presentation/address_form_screen.dart';
import '../../addresses/presentation/addresses_screen.dart';
import '../../cart/application/cart_controller.dart';
import '../../orders/presentation/order_detail_screen.dart';
import '../../payments/presentation/pay_screen.dart';
import '../../profile/application/profile_controller.dart';
import '../application/checkout_controller.dart';
import '../domain/quote.dart';

/// Checkout: delivery address, the server's quote, phone confirmation, notes and
/// "Place order". Totals shown here come from the server, never from the cart.
class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key});

  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends ConsumerState<CheckoutScreen> {
  CheckoutController get _controller =>
      ref.read(checkoutControllerProvider.notifier);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _start());
  }

  /// Picks the default address and the profile phone, then fetches the quote.
  Future<void> _start() async {
    final profile = ref.read(profileProvider).value;
    if (profile?.phone != null) _controller.setPhone(profile!.phone!);
    try {
      final addresses = await ref.read(addressesProvider.future);
      final usable = addresses.where((a) => a.zone.isActive).toList();
      if (!mounted || usable.isEmpty) return;
      final preferred = usable.firstWhere(
        (a) => a.isDefault,
        orElse: () => usable.first,
      );
      await _controller.selectAddress(preferred);
    } catch (_) {
      // The address card offers to choose or add one.
    }
  }

  Future<void> _chooseAddress() async {
    final current = ref.read(checkoutControllerProvider).address;
    final hasAddresses =
        (ref.read(addressesProvider).value ?? const []).isNotEmpty;
    final chosen = await Navigator.of(context).push<Address>(
      MaterialPageRoute(
        builder: (_) => hasAddresses
            ? AddressesScreen(selectMode: true, selectedId: current?.id)
            : const AddressFormScreen(),
      ),
    );
    if (chosen != null && mounted) await _controller.selectAddress(chosen);
  }

  Future<void> _editPhone() async {
    final current = ref.read(checkoutControllerProvider).phone;
    final phone = await showDialog<String>(
      context: context,
      builder: (_) => _PhoneDialog(
        initial: current == null ? '' : formatPhoneForDisplay(current),
      ),
    );
    if (phone != null) _controller.setPhone(phone);
  }

  Future<void> _placeOrder() async {
    final outcome = await _controller.placeOrder();
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    switch (outcome) {
      case OrderPlaced(:final order):
        await Navigator.of(context).pushReplacement(
          MaterialPageRoute(
            builder: (_) => PayScreen(order: order, justPlaced: true),
          ),
        );
      case PriceChangedOutcome(:final oldTotalKobo, :final newQuote):
        final confirmed = await showDialog<bool>(
          context: context,
          barrierDismissible: false,
          builder: (_) => PriceChangedDialog(
            oldTotalKobo: oldTotalKobo,
            newQuote: newQuote,
          ),
        );
        if (confirmed == true && mounted) await _placeOrder();
      case CartInvalidOutcome(:final message):
        await showDialog<void>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Some items need attention'),
            content: Text(
              '$message. They are marked in your cart: change or remove them.',
            ),
            actions: [
              FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Back to cart'),
              ),
            ],
          ),
        );
        if (mounted) {
          Navigator.of(context)
              .pop(); // back to the cart, which highlights them
        }
      case ZoneUnavailableOutcome(:final message):
        ref.invalidate(addressesProvider);
        messenger.showSnackBar(SnackBar(content: Text(message)));
        await _chooseAddress();
      case OrderFailed(:final message, :final phoneRequired):
        if (phoneRequired) {
          await _editPhone();
        } else {
          messenger.showSnackBar(SnackBar(content: Text(message)));
        }
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(checkoutControllerProvider);
    final cartIsEmpty = ref.watch(cartProvider).isEmpty;
    final theme = Theme.of(context);

    if (cartIsEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Checkout')),
        body: const EmptyState(
          icon: Icons.shopping_bag_outlined,
          title: 'Your cart is empty.',
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.screen),
        children: [
          Text('Deliver to', style: theme.textTheme.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          AppCard(
            child: ListTile(
              contentPadding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
              leading: const _IconBadge(Icons.place_outlined),
              title: Text(state.address?.label ?? 'Choose a delivery address'),
              subtitle: state.address == null
                  ? const Text('Where should we deliver?')
                  : Text(
                      '${state.address!.fullAddress}\n${state.address!.zone.name}',
                    ),
              isThreeLine: state.address != null,
              trailing: TextButton(
                onPressed: state.placing ? null : _chooseAddress,
                child: Text(state.address == null ? 'Choose' : 'Change'),
              ),
              onTap: state.placing ? null : _chooseAddress,
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          _QuoteSection(
            quote: state.quote,
            onRetry: _controller.refreshQuote,
            onBackToCart: () => Navigator.of(context).pop(),
            onChangeAddress: _chooseAddress,
          ),
          const SizedBox(height: AppSpacing.lg),
          Text('Contact phone', style: theme.textTheme.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          AppCard(
            child: ListTile(
              contentPadding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
              leading: const _IconBadge(Icons.phone_outlined),
              title: Text(
                state.phone == null || state.phone!.isEmpty
                    ? 'Add a phone number for your rider'
                    : 'Your rider will call ${formatPhoneForDisplay(state.phone!)}. Is this correct?',
              ),
              trailing: TextButton(
                onPressed: state.placing ? null : _editPhone,
                child: Text(
                  state.phone == null || state.phone!.isEmpty ? 'Add' : 'Edit',
                ),
              ),
              onTap: state.placing ? null : _editPhone,
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            decoration: const InputDecoration(
              labelText: 'Notes for the kitchen or rider (optional)',
              hintText: 'e.g. Extra pepper, call when you arrive',
              prefixIcon: Icon(Icons.edit_note),
            ),
            maxLength: 500,
            maxLines: 2,
            enabled: !state.placing,
            onChanged: _controller.setNotes,
          ),
          const SizedBox(height: 8),
          Text(
            'Payment comes next: your order is saved as awaiting payment.',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(
          color: AppColors.card,
          boxShadow: AppShadows.card,
        ),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.screen,
              AppSpacing.sm + 4,
              AppSpacing.screen,
              AppSpacing.sm + 4,
            ),
            child: PressableScale(
              enabled: state.canPlaceOrder,
              child: FilledButton(
                onPressed: state.canPlaceOrder ? _placeOrder : null,
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                child: state.placing
                    ? const SizedBox.square(
                        dimension: 22,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : Text(
                        state.currentQuote == null
                            ? 'Place order'
                            : 'Place order · ${formatNaira(state.currentQuote!.totalKobo)}',
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _QuoteSection extends StatelessWidget {
  const _QuoteSection({
    required this.quote,
    required this.onRetry,
    required this.onBackToCart,
    required this.onChangeAddress,
  });

  final AsyncValue<Quote>? quote;
  final VoidCallback onRetry;
  final VoidCallback onBackToCart;
  final VoidCallback onChangeAddress;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final quote = this.quote;
    if (quote == null) {
      return Text(
        'Choose an address to see the delivery fee and total.',
        style: theme.textTheme.bodyMedium,
      );
    }
    return quote.when(
      skipLoadingOnRefresh: false,
      // Skeleton price lines (subtotal, delivery, total) while the server works out the
      // real price.
      loading: () => Semantics(
        label: 'Working out your total',
        child: const ExcludeSemantics(
          child: Shimmer(
            child: Column(
              children: [
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      ShimmerBox(width: 110),
                      Spacer(),
                      ShimmerBox(width: 72),
                    ],
                  ),
                ),
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      ShimmerBox(width: 110),
                      Spacer(),
                      ShimmerBox(width: 96),
                    ],
                  ),
                ),
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      ShimmerBox(width: 110),
                      Spacer(),
                      ShimmerBox(width: 56),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      error: (error, _) {
        final apiError = ApiException.from(error);
        final (String action, VoidCallback onPressed) = switch (apiError.code) {
          ApiException.cartInvalid => ('Back to cart', onBackToCart),
          ApiException.zoneUnavailable => (
            'Choose another address',
            onChangeAddress,
          ),
          _ => ('Try again', onRetry),
        };
        return NoticeCard(
          icon: Icons.error_outline,
          tone: NoticeTone.danger,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                apiError.message,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: AppColors.dangerText,
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              FilledButton.tonal(onPressed: onPressed, child: Text(action)),
            ],
          ),
        );
      },
      data: (quote) => AppCard(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: QuoteSummary(quote: quote),
        ),
      ),
    );
  }
}

/// Lines and totals of a server quote.
class QuoteSummary extends StatelessWidget {
  const QuoteSummary({super.key, required this.quote});

  final Quote quote;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Your order', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: AppSpacing.xs),
        for (final line in quote.lines)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: Text(
              '${line.quantity} × ${line.productName} (${line.variantName})',
            ),
            subtitle: line.addOnNames.isEmpty
                ? null
                : Text(line.addOnNames.map((n) => '+ $n').join(', ')),
            trailing: Text(formatNaira(line.lineTotalKobo)),
          ),
        const Divider(height: AppSpacing.lg),
        TotalRow(label: 'Subtotal', kobo: quote.subtotalKobo),
        TotalRow(
          label: 'Delivery (${quote.zoneName})',
          kobo: quote.deliveryFeeKobo,
        ),
        TotalRow(label: 'Total', kobo: quote.totalKobo, bold: true),
      ],
    );
  }
}

/// SHOP-03: the total changed since the customer last saw it.
class PriceChangedDialog extends StatelessWidget {
  const PriceChangedDialog({
    super.key,
    required this.oldTotalKobo,
    required this.newQuote,
  });

  final int oldTotalKobo;
  final Quote newQuote;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Prices have changed'),
      content: Text(
        'Your total is now ${formatNaira(newQuote.totalKobo)} '
        '(it was ${formatNaira(oldTotalKobo)}). Do you want to place the order at the new total?',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: const Text('Review order'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, true),
          child: Text('Place order at ${formatNaira(newQuote.totalKobo)}'),
        ),
      ],
    );
  }
}

class _PhoneDialog extends StatefulWidget {
  const _PhoneDialog({required this.initial});

  final String initial;

  @override
  State<_PhoneDialog> createState() => _PhoneDialogState();
}

class _PhoneDialogState extends State<_PhoneDialog> {
  final _formKey = GlobalKey<FormState>();
  late final _phone = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  void _submit() {
    if (_formKey.currentState!.validate()) {
      Navigator.pop(context, _phone.text.trim());
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Phone number for your rider'),
      content: Form(
        key: _formKey,
        child: TextFormField(
          controller: _phone,
          autofocus: true,
          keyboardType: TextInputType.phone,
          decoration: const InputDecoration(hintText: '0803 123 4567'),
          onFieldSubmitted: (_) => _submit(),
          validator: (value) {
            if ((value ?? '').trim().isEmpty) return 'Enter a phone number';
            return validateOptionalPhone(value);
          },
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(onPressed: _submit, child: const Text('Use this number')),
      ],
    );
  }
}

/// A soft green square behind a list icon.
class _IconBadge extends StatelessWidget {
  const _IconBadge(this.icon);

  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 44,
      height: 44,
      decoration: BoxDecoration(
        color: AppColors.greenTint,
        borderRadius: AppRadius.controlAll,
      ),
      child: Icon(icon, color: AppColors.lightGreen),
    );
  }
}
