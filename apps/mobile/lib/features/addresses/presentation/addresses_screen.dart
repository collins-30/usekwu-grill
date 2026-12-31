import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/shimmer.dart';
import '../../../core/widgets/empty_state.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/error_view.dart';
import '../application/addresses_controller.dart';
import '../domain/address.dart';
import 'address_form_screen.dart';

/// Saved delivery addresses. With [selectMode] it is a picker for checkout and
/// pops with the chosen [Address].
class AddressesScreen extends ConsumerWidget {
  const AddressesScreen({super.key, this.selectMode = false, this.selectedId});

  final bool selectMode;
  final String? selectedId;

  Future<void> _add(BuildContext context) async {
    final navigator = Navigator.of(context);
    final created = await navigator.push<Address>(
      MaterialPageRoute(builder: (_) => const AddressFormScreen()),
    );
    if (created != null && selectMode) navigator.pop(created);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final addresses = ref.watch(addressesProvider);
    return Scaffold(
      appBar: AppBar(
        title: Text(selectMode ? 'Deliver to' : 'Delivery addresses'),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _add(context),
        icon: const Icon(Icons.add_location_alt_outlined),
        label: const Text('Add address'),
      ),
      body: addresses.when(
        loading: () => const ShimmerList(),
        error: (error, _) => ErrorView(
          error: error,
          onRetry: () => ref.invalidate(addressesProvider),
        ),
        data: (addresses) => addresses.isEmpty
            ? const EmptyState(
                icon: Icons.location_on_outlined,
                title: 'No saved addresses yet.\nAdd one so we know where to deliver.',
              )
            : ListView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.screen,
                  AppSpacing.xs,
                  AppSpacing.screen,
                  96,
                ),
                children: [
                  for (final address in addresses)
                    AppCard(
                      margin: const EdgeInsets.only(bottom: AppSpacing.sm + 4),
                      child: _AddressTile(
                        address: address,
                        selectMode: selectMode,
                        selected: address.id == selectedId,
                      ),
                    ),
                ],
              ),
      ),
    );
  }
}

enum _Action { edit, makeDefault, delete }

class _AddressTile extends ConsumerWidget {
  const _AddressTile({
    required this.address,
    required this.selectMode,
    required this.selected,
  });

  final Address address;
  final bool selectMode;
  final bool selected;

  Future<void> _run(
    BuildContext context,
    Future<void> Function() action,
  ) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
    } catch (error) {
      messenger.showSnackBar(
        SnackBar(content: Text(ApiException.from(error).message)),
      );
    }
  }

  Future<void> _onAction(
    BuildContext context,
    WidgetRef ref,
    _Action action,
  ) async {
    final controller = ref.read(addressesProvider.notifier);
    switch (action) {
      case _Action.edit:
        await Navigator.of(context).push<Address>(
          MaterialPageRoute(
            builder: (_) => AddressFormScreen(address: address),
          ),
        );
      case _Action.makeDefault:
        await _run(context, () => controller.setDefault(address.id));
      case _Action.delete:
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: Text('Delete "${address.label}"?'),
            content: Text(address.fullAddress),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Delete'),
              ),
            ],
          ),
        );
        if (confirmed == true && context.mounted) {
          await _run(context, () => controller.delete(address.id));
        }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final unavailable = !address.zone.isActive;
    return ListTile(
      leading: Icon(
        selectMode && selected
            ? Icons.radio_button_checked
            : Icons.place_outlined,
        color: unavailable
            ? theme.colorScheme.error
            : theme.colorScheme.primary,
      ),
      title: Row(
        children: [
          Flexible(child: Text(address.label, overflow: TextOverflow.ellipsis)),
          if (address.isDefault) ...[
            const SizedBox(width: 8),
            const Chip(
              label: Text('Default'),
              visualDensity: VisualDensity.compact,
            ),
          ],
        ],
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(address.fullAddress),
          Text(
            unavailable
                ? "${address.zone.name}: we don't deliver here at the moment"
                : '${address.zone.name} · ${formatNaira(address.zone.feeKobo)} delivery',
            style: unavailable
                ? TextStyle(color: theme.colorScheme.error)
                : null,
          ),
        ],
      ),
      isThreeLine: true,
      onTap: selectMode
          ? () {
              if (unavailable) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(
                      "We don't deliver to ${address.zone.name} at the moment. "
                      'Edit the address or choose another.',
                    ),
                  ),
                );
                return;
              }
              Navigator.of(context).pop(address);
            }
          : () => _onAction(context, ref, _Action.edit),
      trailing: PopupMenuButton<_Action>(
        tooltip: 'More',
        onSelected: (action) => _onAction(context, ref, action),
        itemBuilder: (context) => [
          const PopupMenuItem(value: _Action.edit, child: Text('Edit')),
          if (!address.isDefault)
            const PopupMenuItem(
              value: _Action.makeDefault,
              child: Text('Make default'),
            ),
          const PopupMenuItem(value: _Action.delete, child: Text('Delete')),
        ],
      ),
    );
  }
}
