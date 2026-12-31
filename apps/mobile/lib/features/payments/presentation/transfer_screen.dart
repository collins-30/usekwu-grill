import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/app_card.dart';
import '../../home/home_tab.dart';
import '../../orders/data/orders_repository.dart';
import '../domain/payment.dart';

/// Where to send a bank transfer. A manager confirms it from the POS receipt.
class TransferScreen extends ConsumerWidget {
  const TransferScreen({
    super.key,
    required this.orderNumber,
    required this.instructions,
  });

  final int orderNumber;
  final TransferInstructions instructions;

  void _done(BuildContext context, WidgetRef ref) {
    ref.invalidate(myOrdersProvider);
    ref.read(homeTabProvider.notifier).select(HomeTab.orders);
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final account = instructions.account;
    // Plain naira without the sign, ready to paste into a banking app.
    final amount = (instructions.amountKobo / 100).toStringAsFixed(
      instructions.amountKobo % 100 == 0 ? 0 : 2,
    );
    return Scaffold(
      appBar: AppBar(title: const Text('Pay by bank transfer')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.screen),
        children: [
          Text(
            'Send exactly ${formatNaira(instructions.amountKobo)} to:',
            style: theme.textTheme.titleMedium,
          ),
          const SizedBox(height: AppSpacing.sm + 4),
          AppCard(
            child: Column(
              children: [
                _CopyRow(label: 'Bank', value: account.bankName),
                _CopyRow(label: 'Account number', value: account.accountNumber),
                _CopyRow(label: 'Account name', value: account.accountName),
                _CopyRow(
                  label: 'Amount',
                  value: amount,
                  display: formatNaira(instructions.amountKobo),
                ),
                _CopyRow(
                  label: 'Description / narration',
                  value: instructions.narration,
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          NoticeCard(
            icon: Icons.schedule,
            tone: NoticeTone.info,
            child: Text(
              "We'll confirm your order once the restaurant sees your transfer.",
              style: theme.textTheme.bodyLarge?.copyWith(
                color: AppColors.deepGreen,
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            'Use "${instructions.narration}" as the description so we can match your payment'
            '${instructions.payBy == null ? '.' : ', and send it before ${formatDateTime(instructions.payBy!)}.'}'
            ' Send the exact amount: a different amount cannot be matched to your order.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: () => _done(context, ref),
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
            child: const Text("I've sent the money"),
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: () => Navigator.of(context).pop(),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
            child: const Text('Pay by card instead'),
          ),
        ],
      ),
    );
  }
}

class _CopyRow extends StatelessWidget {
  const _CopyRow({required this.label, required this.value, this.display});

  final String label;
  final String value;
  final String? display;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      title: Text(label),
      subtitle: Text(
        display ?? value,
        style: Theme.of(context).textTheme.titleMedium
            ?.copyWith(fontWeight: FontWeight.w600),
      ),
      trailing: IconButton(
        icon: const Icon(Icons.copy),
        tooltip: 'Copy $label',
        onPressed: () async {
          await Clipboard.setData(ClipboardData(text: value));
          if (!context.mounted) return;
          ScaffoldMessenger.of(context)
            ..hideCurrentSnackBar()
            ..showSnackBar(SnackBar(content: Text('$label copied')));
        },
      ),
    );
  }
}
