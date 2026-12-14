import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final firebaseAuthProvider = Provider<FirebaseAuth>(
  (ref) => FirebaseAuth.instance,
);

/// Emits the signed-in Firebase user, or null when signed out.
final authStateChangesProvider = StreamProvider<User?>(
  (ref) => ref.watch(firebaseAuthProvider).authStateChanges(),
);

/// The signed-in user's uid. Providers that hold per-user data watch this, so
/// they reload when someone signs in, signs out or switches account.
final currentUidProvider = Provider<String?>(
  (ref) => ref.watch(authStateChangesProvider).value?.uid,
);
