import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';
import 'core/theme/boss_theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // A phone app held in one hand: portrait only, drawn edge to edge.
  SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(BossTheme.overlayStyle);
  runApp(const ProviderScope(child: BossApp()));
}
