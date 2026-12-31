import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:usekwu_grill/core/utils/phone.dart';
import 'package:usekwu_grill/features/auth/data/auth_repository.dart';
import 'package:usekwu_grill/features/auth/presentation/auth_screen.dart';

import '../support/fakes.dart';

Finder _field(String label) => find.widgetWithText(TextFormField, label);

Future<FakeAuthRepository> _pumpAuth(
  WidgetTester tester, {
  FakeProfileRepository? profile,
}) async {
  setScreen(tester, 412, 915);
  final auth = FakeAuthRepository();
  final c = await signedInContainer(
    profileRepository: profile,
    extra: [authRepositoryProvider.overrideWithValue(auth)],
  );
  await pumpApp(tester, c, const AuthScreen());
  return auth;
}

Future<void> _submit(WidgetTester tester, String label) async {
  final button = find.widgetWithText(FilledButton, label);
  await tester.ensureVisible(button);
  await tester.tap(button);
  await tester.pump();
}

void main() {
  group('sign in', () {
    testWidgets('empty form: says what is missing and does not sign in', (
      tester,
    ) async {
      final auth = await _pumpAuth(tester);
      expect(find.text('Welcome Back'), findsOneWidget);
      await _submit(tester, 'Sign in');

      expect(find.text('Enter your email'), findsOneWidget);
      expect(find.text('Enter your password'), findsOneWidget);
      expect(auth.calls, isEmpty);
    });

    testWidgets('a bad email is caught', (tester) async {
      final auth = await _pumpAuth(tester);
      await tester.enterText(_field('Email'), 'ada-at-example');
      await tester.enterText(_field('Password'), '123');
      await _submit(tester, 'Sign in');

      expect(
        find.text('That email address doesn\'t look right'),
        findsOneWidget,
      );
      // The 6-character rule is for new passwords only: an old account may have a
      // shorter one, and Firebase decides.
      expect(find.text('Use at least 6 characters'), findsNothing);
      expect(auth.calls, isEmpty);
    });

    testWidgets('a valid form signs in', (tester) async {
      final auth = await _pumpAuth(tester);
      await tester.enterText(_field('Email'), 'ada@example.com');
      await tester.enterText(_field('Password'), 'secret123');
      await _submit(tester, 'Sign in');
      await tester.pump();

      expect(auth.calls, ['signIn ada@example.com']);
    });
  });

  group('sign up', () {
    testWidgets('name and phone are required', (tester) async {
      final auth = await _pumpAuth(tester);
      final toggle = find.text('New here? Create an account');
      await tester.ensureVisible(toggle);
      await tester.tap(toggle);
      await tester.pump();
      expect(find.text('Create your account'), findsOneWidget);

      await _submit(tester, 'Create account');
      expect(find.text('Enter your name'), findsOneWidget);
      expect(find.text('Enter your phone number'), findsOneWidget);
      expect(find.text('Enter your email'), findsOneWidget);
      expect(find.text('Enter your password'), findsOneWidget);
      expect(auth.calls, isEmpty);
    });

    testWidgets('a non-Nigerian phone and a short password are caught', (
      tester,
    ) async {
      final auth = await _pumpAuth(tester);
      await tester.ensureVisible(find.text('New here? Create an account'));
      await tester.tap(find.text('New here? Create an account'));
      await tester.pump();

      await tester.enterText(_field('Your name'), 'Ada Obi');
      await tester.enterText(_field('Phone number'), '12345');
      await tester.enterText(_field('Email'), 'ada@example.com');
      await tester.enterText(_field('Password'), '123');
      await _submit(tester, 'Create account');

      expect(find.text(invalidPhoneMessage), findsOneWidget);
      expect(find.text('Use at least 6 characters'), findsOneWidget);
      expect(auth.calls, isEmpty);
    });

    testWidgets('a valid form creates the account and saves name and phone', (
      tester,
    ) async {
      final profile = FakeProfileRepository(testProfile);
      final auth = await _pumpAuth(tester, profile: profile);
      await tester.ensureVisible(find.text('New here? Create an account'));
      await tester.tap(find.text('New here? Create an account'));
      await tester.pump();

      await tester.enterText(_field('Your name'), '  Ada Obi ');
      await tester.enterText(_field('Phone number'), '0803 123 4567');
      await tester.enterText(_field('Email'), 'ada@example.com');
      await tester.enterText(_field('Password'), 'secret123');
      await _submit(tester, 'Create account');
      await tester.pump();

      expect(auth.calls, ['signUp ada@example.com']);
      expect(profile.updates, [
        {'name': 'Ada Obi', 'phone': '0803 123 4567'},
      ]);
    });

    testWidgets('switching back keeps the sign-in texts', (tester) async {
      await _pumpAuth(tester);
      await tester.ensureVisible(find.text('New here? Create an account'));
      await tester.tap(find.text('New here? Create an account'));
      await tester.pump();
      await tester.ensureVisible(find.text('Already have an account? Sign in'));
      await tester.tap(find.text('Already have an account? Sign in'));
      await tester.pump();
      expect(find.text('Welcome Back'), findsOneWidget);
      expect(find.text('Forgot password?'), findsOneWidget);
    });
  });
}
