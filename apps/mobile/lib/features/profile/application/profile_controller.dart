import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/firebase/firebase_providers.dart';
import '../data/profile_repository.dart';
import '../domain/profile.dart';

final profileProvider = AsyncNotifierProvider<ProfileController, Profile>(
  ProfileController.new,
);

class ProfileController extends AsyncNotifier<Profile> {
  @override
  Future<Profile> build() async {
    // Reload whenever the signed-in account changes.
    final uid = ref.watch(currentUidProvider);
    if (uid == null) throw StateError('Not signed in');
    return ref.read(profileRepositoryProvider).fetch();
  }

  /// Saves name and phone (empty means "clear it") and returns the saved
  /// profile, with the phone number as normalised by the API.
  Future<Profile> save({required String name, required String phone}) async {
    final updated = await ref.read(profileRepositoryProvider).update({
      'name': name.trim().isEmpty ? null : name.trim(),
      'phone': phone.trim().isEmpty ? null : phone.trim(),
    });
    state = AsyncData(updated);
    return updated;
  }
}
