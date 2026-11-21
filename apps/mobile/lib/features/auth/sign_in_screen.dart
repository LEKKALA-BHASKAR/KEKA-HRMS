import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/api/api_hrms_repository.dart';
import '../../data/hrms_repository.dart';
import '../../state/providers.dart';

/// The address the app tries first. Set it at build time for your company:
/// `flutter build ... --dart-define=BOSS_API_URL=https://hr.example.com`.
const _defaultServer = String.fromEnvironment('BOSS_API_URL');

/// Sign-in: company code, work email and password, then a code if the
/// company (or the person) uses a second step.
class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key, this.notice});

  /// Why the person is here when they did not sign out themselves.
  final String? notice;

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  final _server = TextEditingController(text: _defaultServer);
  final _company = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _code = TextEditingController();
  final _passwordFocus = FocusNode();

  bool _busy = false;
  bool _showPassword = false;
  bool _showServer = _defaultServer.isEmpty;
  String? _error;
  NeedsSecondFactor? _pending;

  @override
  void initState() {
    super.initState();
    _error = widget.notice;
    _prefill();
  }

  Future<void> _prefill() async {
    final last = await ref.read(sessionStoreProvider).lastSignIn();
    if (!mounted) return;
    setState(() {
      if (last.baseUrl != null && last.baseUrl!.isNotEmpty) {
        _server.text = last.baseUrl!;
        _showServer = false;
      }
      if (last.company != null) _company.text = last.company!;
      if (last.email != null) _email.text = last.email!;
    });
    // Everything but the password is known: put the cursor there.
    if (_email.text.isNotEmpty && _company.text.isNotEmpty) _passwordFocus.requestFocus();
  }

  @override
  void dispose() {
    for (final c in [_server, _company, _email, _password, _code]) {
      c.dispose();
    }
    _passwordFocus.dispose();
    super.dispose();
  }

  Future<void> _run(Future<SignInOutcome> Function() call) async {
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final outcome = await call();
      if (!mounted) return;
      switch (outcome) {
        case SignedIn():
          TextInput.finishAutofillContext();
          await ref.read(sessionProvider.notifier).activate(outcome);
        case NeedsSecondFactor():
          setState(() {
            _pending = outcome;
            _code.clear();
          });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Something went wrong. Try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _signIn() {
    if (_server.text.trim().isEmpty) {
      setState(() {
        _showServer = true;
        _error = 'Enter the address of your company\'s BOSS HRMS server.';
      });
      return;
    }
    if (_company.text.trim().isEmpty || _email.text.trim().isEmpty || _password.text.isEmpty) {
      setState(() => _error = 'Enter your company code, email address and password.');
      return;
    }
    _run(() => ref.read(authApiProvider).signIn(
          baseUrl: _server.text,
          company: _company.text,
          email: _email.text,
          password: _password.text,
        ));
  }

  void _verify() {
    final pending = _pending;
    if (pending == null) return;
    if (_code.text.trim().isEmpty) {
      setState(() => _error = 'Enter the code.');
      return;
    }
    _run(() => ref.read(authApiProvider).verify(pending: pending, code: _code.text));
  }

  @override
  Widget build(BuildContext context) {
    final pending = _pending;
    return Scaffold(
      body: AuroraBackground(
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Center(child: BrandMark(size: 96, live: false)),
                    const SizedBox(height: 20),
                    Center(
                      child: GradientMask(
                        gradient: const LinearGradient(colors: [Colors.white, Color(0xFFCBD5E1)]),
                        child: Text('BOSS HRMS', style: BossText.sora(28, weight: FontWeight.w800)),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Center(
                      child: Text(
                        pending == null ? 'Sign in to your workspace' : 'One more step',
                        style: BossText.body(14, color: BossColors.textDim),
                      ),
                    ),
                    const SizedBox(height: 28),
                    GlassCard(
                      radius: 24,
                      padding: const EdgeInsets.all(20),
                      glows: const [
                        GlowSpot(Alignment.topRight, BossColors.cyan),
                        GlowSpot(Alignment.bottomLeft, BossColors.violet),
                      ],
                      child: AutofillGroup(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: pending == null ? _credentialFields() : _codeFields(pending),
                        ),
                      ),
                    ),
                    if (pending == null) ...[
                      const SizedBox(height: 16),
                      BossButton(
                        label: 'Explore with demo data',
                        icon: Icons.auto_awesome_outlined,
                        style: BossButtonStyle.glass,
                        tone: BossTone.violet,
                        onPressed: _busy ? null : () => ref.read(sessionProvider.notifier).enterDemo(),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        'Forgot your password? Reset it from the web sign-in page, or ask your HR administrator.',
                        textAlign: TextAlign.center,
                        style: BossText.bodySm,
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _errorBox() => Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: BossTone.rose.fill,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: BossTone.rose.border),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(Icons.error_outline, size: 18, color: BossColors.roseSoft),
              const SizedBox(width: 8),
              Expanded(child: Text(_error!, style: BossText.body(13, color: const Color(0xFFFFD5DB), height: 1.35))),
            ],
          ),
        ),
      );

  List<Widget> _credentialFields() => [
        if (_error != null) _errorBox(),
        if (_showServer) ...[
          BossField(
            label: 'Server',
            controller: _server,
            hint: 'hr.yourcompany.com',
            icon: Icons.dns_outlined,
            keyboardType: TextInputType.url,
            textInputAction: TextInputAction.next,
            enabled: !_busy,
          ),
          const SizedBox(height: 14),
        ],
        BossField(
          label: 'Company code',
          controller: _company,
          hint: 'acme',
          icon: Icons.apartment_outlined,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.organizationName],
          enabled: !_busy,
        ),
        const SizedBox(height: 14),
        BossField(
          label: 'Work email',
          controller: _email,
          hint: 'you@yourcompany.com',
          icon: Icons.alternate_email,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.username, AutofillHints.email],
          enabled: !_busy,
        ),
        const SizedBox(height: 14),
        BossField(
          label: 'Password',
          controller: _password,
          focusNode: _passwordFocus,
          icon: Icons.lock_outline,
          obscure: !_showPassword,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.password],
          onSubmitted: (_) => _signIn(),
          enabled: !_busy,
          suffix: IconButton(
            tooltip: _showPassword ? 'Hide password' : 'Show password',
            icon: Icon(_showPassword ? Icons.visibility_off_outlined : Icons.visibility_outlined, size: 18, color: BossColors.textDim),
            onPressed: () => setState(() => _showPassword = !_showPassword),
          ),
        ),
        const SizedBox(height: 20),
        BossButton(label: 'Sign in', icon: Icons.login, loading: _busy, onPressed: _signIn),
        if (!_showServer)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Center(
              child: LinkAction(
                label: 'Server: ${_server.text.replaceFirst('https://', '').replaceFirst('http://', '')}',
                icon: Icons.edit_outlined,
                color: BossColors.textDim,
                onTap: () => setState(() => _showServer = true),
              ),
            ),
          ),
      ];

  List<Widget> _codeFields(NeedsSecondFactor pending) => [
        if (_error != null) _errorBox(),
        Row(
          children: [
            IconTile(
              icon: pending.method == 'totp' ? Icons.phonelink_lock_outlined : Icons.mark_email_read_outlined,
              tone: BossTone.cyan,
              size: 40,
              radius: 12,
              bordered: true,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                pending.method == 'totp'
                    ? 'Enter the 6-digit code from your authenticator app, or a recovery code.'
                    : 'We emailed a 6-digit code to ${pending.email}. It works for 10 minutes.',
                style: BossText.body(13, color: BossColors.textMuted, height: 1.4),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        BossField(
          label: 'Code',
          controller: _code,
          hint: '000000',
          icon: Icons.pin_outlined,
          autofocus: true,
          // Recovery codes contain letters, so this is not a number-only field.
          keyboardType: pending.method == 'totp' ? TextInputType.visiblePassword : TextInputType.number,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.oneTimeCode],
          maxLength: 32,
          onSubmitted: (_) => _verify(),
          enabled: !_busy,
        ),
        const SizedBox(height: 20),
        BossButton(label: 'Verify and sign in', icon: Icons.verified_user_outlined, loading: _busy, onPressed: _verify),
        const SizedBox(height: 10),
        Center(
          child: LinkAction(
            label: 'Start again',
            color: BossColors.textDim,
            onTap: _busy
                ? null
                : () => setState(() {
                      _pending = null;
                      _error = null;
                      _password.clear();
                    }),
          ),
        ),
      ];
}
