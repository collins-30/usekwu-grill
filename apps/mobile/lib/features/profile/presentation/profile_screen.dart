import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/shimmer.dart';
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
        loading: () => const ShimmerList(count: 3),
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

  // What the fields were last filled with from the server, to tell whether the
  // customer has typed anything since.
  late var _syncedName = _name.text;
  late var _syncedPhone = _phone.text;

  bool get _edited => _name.text != _syncedName || _phone.text != _syncedPhone;

  void _fill(String? name, String? phone) {
    _name.text = _syncedName = name ?? '';
    _phone.text = _syncedPhone = _displayPhone(phone);
  }

  /// The profile can reload after the form is built (e.g. right after sign up,
  /// when the name and phone are saved a moment later). Pick up the new values,
  /// unless the customer has already started editing, so tapping Save never
  /// clears them by accident.
  @override
  void didUpdateWidget(_ProfileForm oldWidget) {
    super.didUpdateWidget(oldWidget);
    final next = widget.profile;
    final changed =
        next.name != oldWidget.profile.name ||
        next.phone != oldWidget.profile.phone;
    if (changed && !_edited) _fill(next.name, next.phone);
  }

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
      _fill(saved.name, saved.phone);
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
        padding: const EdgeInsets.all(AppSpacing.screen),
        children: [
          AppCard(
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.md,
                vertical: AppSpacing.sm,
              ),
              leading: CircleAvatar(
                radius: 24,
                backgroundColor: AppColors.deepGreen,
                foregroundColor: AppColors.cream,
                child: (profile.name ?? '').trim().isEmpty
                    ? const Icon(Icons.person)
                    : Text(
                        profile.name!.trim().characters.first.toUpperCase(),
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(
                              color: AppColors.cream,
                              fontWeight: FontWeight.w800,
                            ),
                      ),
              ),
              title: Text(profile.email ?? 'No email'),
              subtitle: profile.role == 'CUSTOMER'
                  ? null
                  : Text('Role: ${profile.role}'),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          TextFormField(
            controller: _name,
            decoration: const InputDecoration(labelText: 'Name'),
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
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text('Save'),
          ),
          const SizedBox(height: 24),
          AppCard(
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.md,
                vertical: AppSpacing.xs,
              ),
              leading: const Icon(
                Icons.place_outlined,
                color: AppColors.lightGreen,
              ),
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
