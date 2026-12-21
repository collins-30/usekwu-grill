import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/utils/phone.dart';
import '../../../core/widgets/error_view.dart';
import '../../addresses/presentation/addresses_screen.dart';
import '../../auth/data/auth_repository.dart';
import '../../cart/application/cart_controller.dart';
import '../../home/home_tab.dart';
import '../application/profile_controller.dart';
import '../domain/profile.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(profileProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: profile.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => ErrorView(
          error: error,
          onRetry: () => ref.invalidate(profileProvider),
        ),
        // Keyed by id: the form keeps its own edits while the profile reloads.
        data: (profile) =>
            _ProfileForm(key: ValueKey(profile.id), profile: profile),
      ),
    );
  }
}

class _ProfileForm extends ConsumerStatefulWidget {
  const _ProfileForm({super.key, required this.profile});

  final Profile profile;

  @override
  ConsumerState<_ProfileForm> createState() => _ProfileFormState();
}

class _ProfileFormState extends ConsumerState<_ProfileForm> {
  final _formKey = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.profile.name ?? '');
  late final _phone = TextEditingController(
    text: _displayPhone(widget.profile.phone),
  );
  var _saving = false;

  /// Shows +2348031234567 as 08031234567, the way people write it locally.
  static String _displayPhone(String? e164) {
    if (e164 == null) return '';
    return e164.startsWith('+234') ? '0${e164.substring(4)}' : e164;
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_saving || !_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final saved = await ref
          .read(profileProvider.notifier)
          .save(name: _name.text, phone: _phone.text);
      _name.text = saved.name ?? '';
      _phone.text = _displayPhone(saved.phone);
      messenger.showSnackBar(const SnackBar(content: Text('Profile saved')));
    } catch (error) {
      messenger.showSnackBar(
        SnackBar(content: Text(ApiException.from(error).message)),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _signOut() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Sign out?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Sign out'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    // The cart is saved on the phone: don't hand it to the next person who signs in.
    ref.read(cartProvider.notifier).clear();
    ref.read(homeTabProvider.notifier).select(HomeTab.menu);
    await ref.read(authRepositoryProvider).signOut();
  }

  @override
  Widget build(BuildContext context) {
    final profile = widget.profile;
    return Form(
      key: _formKey,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const CircleAvatar(child: Icon(Icons.person)),
            title: Text(profile.email ?? 'No email'),
            subtitle: profile.role == 'CUSTOMER'
                ? null
                : Text('Role: ${profile.role}'),
          ),
          const SizedBox(height: 16),
          TextFormField(
            controller: _name,
            decoration: const InputDecoration(
              labelText: 'Name',
              border: OutlineInputBorder(),
            ),
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.next,
            validator: (v) => (v ?? '').trim().length > 100
                ? 'Keep it under 100 characters'
                : null,
          ),
          const SizedBox(height: 16),
          TextFormField(
            controller: _phone,
            decoration: const InputDecoration(
              labelText: 'Phone number',
              hintText: '0803 123 4567',
              helperText:
                  'Used by the kitchen and rider to reach you about orders',
              border: OutlineInputBorder(),
            ),
            keyboardType: TextInputType.phone,
            textInputAction: TextInputAction.done,
            autofillHints: const [AutofillHints.telephoneNumber],
            onFieldSubmitted: (_) => _save(),
            validator: validateOptionalPhone,
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: _saving ? null : _save,
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
            child: _saving
                ? const SizedBox.square(
                    dimension: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Save'),
          ),
          const SizedBox(height: 24),
          Card(
            child: ListTile(
              leading: const Icon(Icons.place_outlined),
              title: const Text('Delivery addresses'),
              subtitle: const Text(
                'Home, office and other places we deliver to',
              ),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const AddressesScreen()),
              ),
            ),
          ),
          const SizedBox(height: 24),
          OutlinedButton.icon(
            onPressed: _saving ? null : _signOut,
            icon: const Icon(Icons.logout),
            label: const Text('Sign out'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
          ),
        ],
      ),
    );
  }
}
