import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/shimmer.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/error_view.dart';
import '../application/addresses_controller.dart';
import '../data/address_repository.dart';
import '../domain/address.dart';

const _suggestedLabels = ['Home', 'Office', 'School'];

/// Add or edit a delivery address. Pops with the saved [Address].
class AddressFormScreen extends ConsumerStatefulWidget {
  const AddressFormScreen({super.key, this.address});

  /// Null to add a new address.
  final Address? address;

  @override
  ConsumerState<AddressFormScreen> createState() => _AddressFormScreenState();
}

class _AddressFormScreenState extends ConsumerState<AddressFormScreen> {
  final _formKey = GlobalKey<FormState>();
  late final _label = TextEditingController(
    text: widget.address?.label ?? 'Home',
  );
  late final _line = TextEditingController(
    text: widget.address?.addressLine ?? '',
  );
  late final _landmark = TextEditingController(
    text: widget.address?.landmark ?? '',
  );
  late String? _zoneId = widget.address?.zone.isActive == true
      ? widget.address!.zone.id
      : null;
  var _saving = false;
  String? _error;

  bool get _isEdit => widget.address != null;

  @override
  void dispose() {
    _label.dispose();
    _line.dispose();
    _landmark.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_saving || !_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _saving = true;
      _error = null;
    });
    final input = AddressInput(
      label: _label.text,
      addressLine: _line.text,
      landmark: _landmark.text,
      deliveryZoneId: _zoneId!,
    );
    try {
      final controller = ref.read(addressesProvider.notifier);
      final saved = _isEdit
          ? await controller.save(widget.address!.id, input)
          : await controller.create(input);
      if (mounted) Navigator.of(context).pop(saved);
    } catch (error) {
      final apiError = ApiException.from(error);
      if (apiError.code == ApiException.zoneUnavailable) {
        // The area was switched off while the form was open: reload the list.
        ref.invalidate(deliveryZonesProvider);
        _zoneId = null;
      }
      if (mounted) setState(() => _error = apiError.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final zones = ref.watch(deliveryZonesProvider);
    final oldZone = widget.address?.zone;

    return Scaffold(
      appBar: AppBar(title: Text(_isEdit ? 'Edit address' : 'Add address')),
      body: zones.when(
        loading: () => const ShimmerList(count: 4, leading: false),
        error: (error, _) => ErrorView(
          error: error,
          onRetry: () => ref.invalidate(deliveryZonesProvider),
        ),
        data: (zones) {
          if (zones.isEmpty) {
            return const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text(
                  "We aren't delivering to any area yet. Please check back soon.",
                  textAlign: TextAlign.center,
                ),
              ),
            );
          }
          // A zone that is no longer offered can't stay selected.
          final selectedZone = zones.any((z) => z.id == _zoneId)
              ? _zoneId
              : null;
          return Form(
            key: _formKey,
            child: ListView(
              padding: const EdgeInsets.all(AppSpacing.screen),
              children: [
                Wrap(
                  spacing: 8,
                  children: [
                    for (final label in _suggestedLabels)
                      ChoiceChip(
                        label: Text(label),
                        selected: _label.text == label,
                        onSelected: (_) => setState(() => _label.text = label),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _label,
                  decoration: const InputDecoration(
                    labelText: 'Label',
                    hintText: 'e.g. Home, Office',
                  ),
                  textCapitalization: TextCapitalization.words,
                  onChanged: (_) => setState(() {}),
                  validator: (v) {
                    final text = (v ?? '').trim();
                    if (text.isEmpty) return 'Give this address a name';
                    if (text.length > 40) return 'Keep it under 40 characters';
                    return null;
                  },
                ),
                const SizedBox(height: 16),
                if (oldZone != null && !oldZone.isActive) ...[
                  NoticeCard(
                    icon: Icons.warning_amber_rounded,
                    child: Text(
                      "We no longer deliver to ${oldZone.name}. Choose another area.",
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm + 4),
                ],
                DropdownButtonFormField<String>(
                  // Re-created when the zone list changes, so it never holds a stale id.
                  key: ValueKey(zones.map((z) => z.id).join(',')),
                  initialValue: selectedZone,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Area (Port Harcourt)',
                  ),
                  items: [
                    for (final zone in zones)
                      DropdownMenuItem(
                        value: zone.id,
                        child: Text(
                          '${zone.name} · ${formatNaira(zone.feeKobo)} delivery',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (value) => setState(() => _zoneId = value),
                  validator: (v) => v == null ? 'Choose your area' : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _line,
                  decoration: const InputDecoration(
                    labelText: 'Street and house number',
                    hintText: 'e.g. 12 Woji Road, Flat 3',
                  ),
                  textCapitalization: TextCapitalization.sentences,
                  maxLines: 2,
                  validator: (v) {
                    final text = (v ?? '').trim();
                    if (text.length < 3) {
                      return 'Enter your street and house number';
                    }
                    if (text.length > 300) {
                      return 'Keep it under 300 characters';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _landmark,
                  decoration: const InputDecoration(
                    labelText: 'Landmark (optional)',
                    hintText: 'e.g. Opposite the filling station',
                    helperText: 'Helps your rider find you',
                  ),
                  textCapitalization: TextCapitalization.sentences,
                  validator: (v) => (v ?? '').trim().length > 200
                      ? 'Keep it under 200 characters'
                      : null,
                ),
                if (_error != null) ...[
                  const SizedBox(height: AppSpacing.md),
                  NoticeCard(
                    icon: Icons.error_outline,
                    tone: NoticeTone.danger,
                    child: Text(_error!),
                  ),
                ],
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _saving ? null : _save,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: _saving
                      ? const SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : Text(_isEdit ? 'Save address' : 'Add address'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
