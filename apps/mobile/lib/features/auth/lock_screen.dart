import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../state/providers.dart';

/// Shown over the app when the app lock is on: nothing of the person's data
/// is on screen until the phone confirms it is them.
class LockScreen extends ConsumerStatefulWidget {
  const LockScreen({super.key});

  @override
  ConsumerState<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends ConsumerState<LockScreen> {
  bool _asking = false;

  @override
  void initState() {
    super.initState();
    // Ask straight away; the button is there if that prompt is dismissed.
    WidgetsBinding.instance.addPostFrameCallback((_) => _unlock());
  }

  Future<void> _unlock() async {
    if (_asking) return;
    setState(() => _asking = true);
    final ok = await ref.read(biometricServiceProvider).confirm('Unlock BOSS HRMS');
    if (!mounted) return;
    setState(() => _asking = false);
    if (ok) ref.read(sessionProvider.notifier).unlock();
  }

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(meProvider);
    return Scaffold(
      body: AuroraBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Spacer(),
                BossAvatar(name: me.displayName, photoUrl: me.employee?.photoUrl, size: 84),
                const SizedBox(height: 20),
                Text(me.displayName, style: BossText.title),
                const SizedBox(height: 4),
                Text('BOSS HRMS is locked', style: BossText.bodySm),
                const Spacer(),
                BossButton(
                  label: 'Unlock',
                  icon: Icons.fingerprint,
                  loading: _asking,
                  onPressed: _unlock,
                ),
                const SizedBox(height: 12),
                BossButton(
                  label: 'Sign out',
                  style: BossButtonStyle.glass,
                  onPressed: () => ref.read(sessionProvider.notifier).signOut(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
