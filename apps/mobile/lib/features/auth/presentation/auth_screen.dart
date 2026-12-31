import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/config/brand.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/phone.dart';
import '../../../core/widgets/brand_logo.dart';
import '../../../core/widgets/pressable_scale.dart';
import '../../../core/widgets/curved_header.dart';
import '../../../core/widgets/motion.dart';
import '../../profile/application/profile_controller.dart';
import '../../profile/data/profile_repository.dart';
import '../data/auth_repository.dart';

enum _Mode { signIn, signUp }

class AuthScreen extends ConsumerStatefulWidget {
  const AuthScreen({super.key});

  @override
  ConsumerState<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends ConsumerState<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();

  var _mode = _Mode.signIn;
  var _busy = false;
  var _obscure = true;
  String? _error;

  bool get _isSignUp => _mode == _Mode.signUp;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });

    // Read everything needed up front: once signed in, the AuthGate replaces
    // this screen and its `ref` can no longer be used.
    final container = ProviderScope.containerOf(context, listen: false);
    final auth = ref.read(authRepositoryProvider);
    final name = _name.text.trim();
    final phone = _phone.text.trim();

    try {
      if (_isSignUp) {
        await auth.signUp(email: _email.text, password: _password.text);
        await _saveProfile(container, name: name, phone: phone);
      } else {
        await auth.signIn(email: _email.text, password: _password.text);
      }
    } catch (error) {
      if (mounted) setState(() => _error = authErrorMessage(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Best effort: the account already exists. If this fails, the name can be
  /// set later on the profile screen, and checkout still asks for a phone
  /// number when the profile has none.
  Future<void> _saveProfile(
    ProviderContainer container, {
    required String name,
    required String phone,
  }) async {
    try {
      await container.read(profileRepositoryProvider).update({
        'name': name,
        'phone': phone,
      });
      container.invalidate(profileProvider);
    } catch (_) {}
  }

  Future<void> _resetPassword() async {
    final email = _email.text.trim();
    if (email.isEmpty) {
      setState(
        () => _error =
            'Enter your email above, then tap "Forgot password?" again.',
      );
      return;
    }
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(authRepositoryProvider).sendPasswordReset(email);
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            'If $email has an account, a reset link is on its way.',
          ),
        ),
      );
    } catch (error) {
      if (mounted) setState(() => _error = authErrorMessage(error));
    }
  }

  void _switchMode() => setState(() {
    _mode = _isSignUp ? _Mode.signIn : _Mode.signUp;
    _error = null;
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final screenHeight = MediaQuery.sizeOf(context).height;
    final topInset = MediaQuery.paddingOf(context).top;
    // While typing, the header shrinks so the fields stay in view.
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    final headerHeight = keyboardOpen
        ? topInset + 96
        : math.max(screenHeight * 0.4, topInset + 200);

    // Light status bar icons on the green header.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: AppColors.card,
        body: Column(
          children: [
            AnimatedContainer(
              duration: reduceMotionOf(context)
                  ? Duration.zero
                  : AppMotion.medium,
              curve: AppMotion.curve,
              height: headerHeight,
              child: CurvedHeader(child: _AuthHeader(compact: keyboardOpen)),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.screen,
                  AppSpacing.sm,
                  AppSpacing.screen,
                  AppSpacing.lg,
                ),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 420),
                    child: Form(
                      key: _formKey,
                      child: AutofillGroup(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Semantics(
                              header: true,
                              child: Text(
                                _isSignUp
                                    ? 'Create your account'
                                    : 'Welcome Back',
                                style: theme.textTheme.headlineMedium,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.xs),
                            Text(
                              _isSignUp
                                  ? 'We need your name and phone number for deliveries.'
                                  : 'Sign in to order',
                              style: theme.textTheme.bodyMedium,
                            ),
                            const SizedBox(height: AppSpacing.lg),
                            if (_isSignUp) ...[
                              TextFormField(
                                controller: _name,
                                decoration: const InputDecoration(
                                  labelText: 'Your name',
                                  prefixIcon: Icon(Icons.person_outline),
                                ),
                                textCapitalization: TextCapitalization.words,
                                textInputAction: TextInputAction.next,
                                autofillHints: const [AutofillHints.name],
                                validator: (v) {
                                  final text = (v ?? '').trim();
                                  if (text.isEmpty) return 'Enter your name';
                                  if (text.length > 100) {
                                    return 'Keep it under 100 characters';
                                  }
                                  return null;
                                },
                              ),
                              const SizedBox(height: AppSpacing.md),
                              TextFormField(
                                controller: _phone,
                                decoration: const InputDecoration(
                                  labelText: 'Phone number',
                                  hintText: '0803 123 4567',
                                  prefixIcon: Icon(Icons.phone_outlined),
                                ),
                                keyboardType: TextInputType.phone,
                                textInputAction: TextInputAction.next,
                                autofillHints: const [
                                  AutofillHints.telephoneNumber,
                                ],
                                validator: (v) {
                                  final text = (v ?? '').trim();
                                  if (text.isEmpty) {
                                    return 'Enter your phone number';
                                  }
                                  return isValidNigerianPhone(text)
                                      ? null
                                      : invalidPhoneMessage;
                                },
                              ),
                              const SizedBox(height: AppSpacing.md),
                            ],
                            TextFormField(
                              controller: _email,
                              decoration: const InputDecoration(
                                labelText: 'Email',
                                prefixIcon: Icon(Icons.mail_outline),
                              ),
                              keyboardType: TextInputType.emailAddress,
                              textInputAction: TextInputAction.next,
                              autocorrect: false,
                              autofillHints: const [AutofillHints.email],
                              validator: (v) {
                                final text = (v ?? '').trim();
                                if (text.isEmpty) return 'Enter your email';
                                if (!text.contains('@') ||
                                    !text.contains('.')) {
                                  return 'That email address doesn\'t look right';
                                }
                                return null;
                              },
                            ),
                            const SizedBox(height: AppSpacing.md),
                            TextFormField(
                              controller: _password,
                              decoration: InputDecoration(
                                labelText: 'Password',
                                prefixIcon: const Icon(Icons.lock_outline),
                                suffixIcon: IconButton(
                                  tooltip: _obscure
                                      ? 'Show password'
                                      : 'Hide password',
                                  icon: Icon(
                                    _obscure
                                        ? Icons.visibility_outlined
                                        : Icons.visibility_off_outlined,
                                  ),
                                  onPressed: () =>
                                      setState(() => _obscure = !_obscure),
                                ),
                              ),
                              obscureText: _obscure,
                              textInputAction: TextInputAction.done,
                              autofillHints: [
                                _isSignUp
                                    ? AutofillHints.newPassword
                                    : AutofillHints.password,
                              ],
                              onFieldSubmitted: (_) => _submit(),
                              validator: (v) {
                                final text = v ?? '';
                                if (text.isEmpty) return 'Enter your password';
                                if (_isSignUp && text.length < 6) {
                                  return 'Use at least 6 characters';
                                }
                                return null;
                              },
                            ),
                            if (!_isSignUp)
                              Align(
                                alignment: Alignment.centerRight,
                                child: TextButton(
                                  onPressed: _busy ? null : _resetPassword,
                                  child: const Text('Forgot password?'),
                                ),
                              )
                            else
                              const SizedBox(height: AppSpacing.md),
                            if (_error != null) ...[
                              const SizedBox(height: AppSpacing.sm),
                              _ErrorBanner(message: _error!),
                            ],
                            const SizedBox(height: AppSpacing.md),
                            _SubmitButton(
                              label: _isSignUp ? 'Create account' : 'Sign in',
                              busyLabel: _isSignUp
                                  ? 'Creating your account'
                                  : 'Signing in',
                              busy: _busy,
                              onPressed: _submit,
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            TextButton(
                              onPressed: _busy ? null : _switchMode,
                              child: Text(
                                _isSignUp
                                    ? 'Already have an account? Sign in'
                                    : 'New here? Create an account',
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Logo, login line and the rider. Compact (logo and line only) while the keyboard is open.
class _AuthHeader extends StatelessWidget {
  const _AuthHeader({required this.compact});

  final bool compact;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final line = Text(
      Brand.loginLine,
      maxLines: compact ? 2 : 3,
      overflow: TextOverflow.ellipsis,
      style:
          (compact ? theme.textTheme.titleMedium : theme.textTheme.titleLarge)
              ?.copyWith(color: AppColors.cream, fontWeight: FontWeight.w800),
    );

    if (compact) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.screen,
          AppSpacing.sm,
          AppSpacing.screen,
          AppRadius.headerCurve,
        ),
        child: Row(
          children: [
            const BrandLogo(size: 48, ring: true),
            const SizedBox(width: AppSpacing.md),
            Expanded(child: line),
          ],
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.screen,
        AppSpacing.md,
        AppSpacing.sm,
        AppRadius.headerCurve + AppSpacing.sm,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            flex: 11,
            child: LayoutBuilder(
              builder: (context, constraints) {
                final logo = math.min(84.0, constraints.maxHeight * 0.45);
                return Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    BrandLogo(size: logo, ring: true),
                    const SizedBox(height: AppSpacing.md),
                    Flexible(child: line),
                  ],
                );
              },
            ),
          ),
          const Expanded(flex: 9, child: _FloatingRider()),
        ],
      ),
    );
  }
}

/// The rider bobbing gently up and down. Still when the phone asks for less motion; paused by
/// TickerMode when the screen isn't showing.
class _FloatingRider extends StatefulWidget {
  const _FloatingRider();

  @override
  State<_FloatingRider> createState() => _FloatingRiderState();
}

class _FloatingRiderState extends State<_FloatingRider>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1800),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (reduceMotionOf(context)) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dpr = MediaQuery.devicePixelRatioOf(context);
    return LayoutBuilder(
      builder: (context, constraints) {
        final image = Image.asset(
          'assets/images/rider.png',
          fit: BoxFit.contain,
          cacheWidth: (constraints.maxWidth * dpr).round(),
          excludeFromSemantics: true,
        );
        return Align(
          alignment: Alignment.bottomRight,
          child: AnimatedBuilder(
            animation: _controller,
            child: image,
            builder: (context, child) => Transform.translate(
              offset: Offset(
                0,
                -6 * Curves.easeInOut.transform(_controller.value),
              ),
              child: child,
            ),
          ),
        );
      },
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.dangerTint,
          borderRadius: AppRadius.controlAll,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(
              Icons.error_outline,
              size: 20,
              color: AppColors.dangerText,
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(
                message,
                style: Theme.of(context).textTheme.bodyMedium
                    ?.copyWith(color: AppColors.dangerText),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The main button. While [busy] it shrinks into a round loader (no success tick: the
/// AuthGate swaps the screen as soon as Firebase has signed the person in).
class _SubmitButton extends StatelessWidget {
  const _SubmitButton({
    required this.label,
    required this.busyLabel,
    required this.busy,
    required this.onPressed,
  });

  final String label;
  final String busyLabel;
  final bool busy;
  final VoidCallback onPressed;

  static const _height = 52.0;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) => Center(
        child: AnimatedContainer(
          duration: reduceMotionOf(context) ? Duration.zero : AppMotion.medium,
          curve: AppMotion.curve,
          width: busy ? _height : constraints.maxWidth,
          height: _height,
          child: Semantics(
            label: busy ? busyLabel : null,
            child: PressableScale(
              enabled: !busy,
              child: FilledButton(
                onPressed: busy ? null : onPressed,
                style: FilledButton.styleFrom(
                  padding: EdgeInsets.zero,
                  minimumSize: const Size.square(_height),
                  disabledBackgroundColor: AppColors.deepGreen,
                  shape: busy
                      ? const CircleBorder()
                      : RoundedRectangleBorder(
                          borderRadius: AppRadius.controlAll,
                        ),
                ),
                child: busy
                    ? const SizedBox.square(
                        dimension: 22,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.5,
                          color: Colors.white,
                        ),
                      )
                    : Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
