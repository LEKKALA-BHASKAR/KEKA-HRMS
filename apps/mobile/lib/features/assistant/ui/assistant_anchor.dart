import 'package:flutter/widgets.dart';

/// Marks the orb in the navigation dock, so the overlay's orb can take off
/// from exactly that spot when the assistant is summoned and land on it when
/// it is put away. The dock gives this key to its orb; nothing else may.
final assistantDockAnchor = GlobalKey(debugLabel: 'assistant dock orb');

/// The dock orb's rectangle on screen right now, or null when the dock is
/// not showing (the assistant was summoned from a pushed screen, or the
/// keyboard is up). The overlay then starts from the bottom centre instead.
Rect? assistantDockRect() {
  final box = assistantDockAnchor.currentContext?.findRenderObject();
  if (box is! RenderBox || !box.attached || !box.hasSize) return null;
  return box.localToGlobal(Offset.zero) & box.size;
}
