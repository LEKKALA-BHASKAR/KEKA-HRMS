import 'package:flutter/foundation.dart';

import '../../data/models.dart';
import '../shell/app_destination.dart';

/// What the assistant says back, in a form the screen can draw and the
/// speaker can read. Produced by an `AssistantBrain`; nothing in here knows
/// about widgets.
@immutable
class AssistantReply {
  const AssistantReply({
    required this.text,
    this.speech,
    this.facts = const [],
    this.links = const [],
    this.suggestions = const [],
    this.action,
    this.tone = ReplyTone.neutral,
    this.source = ReplySource.records,
    this.expectsReply = false,
    this.effects = const [],
  });

  /// What is shown.
  final String text;

  /// What is said aloud when it differs from [text]: numbers and dates
  /// written the way they are spoken, and private figures (pay) left out.
  /// Null means say [text]; an empty string means say nothing.
  final String? speech;

  /// Figures shown as tiles under the text ("Casual Leave" / "6.5 of 10 days").
  final List<LabelValue> facts;

  /// Places in the app this answer leads to.
  final List<ReplyLink> links;

  /// What the person might ask next, offered as chips.
  final List<String> suggestions;

  /// Something the assistant is ready to do. Nothing happens until the
  /// person confirms it, by voice or with the button.
  final PendingAction? action;

  final ReplyTone tone;
  final ReplySource source;

  /// The assistant asked a question: listen for the answer after speaking.
  final bool expectsReply;

  /// Things for the app to do once the reply has been given.
  final List<AssistantEffect> effects;

  /// The words for the speaker.
  String get spoken => speech ?? text;

  bool get dismisses => effects.any((e) => e is DismissEffect);

  AssistantReply copyWith({
    String? text,
    String? speech,
    List<String>? suggestions,
    bool? expectsReply,
    List<AssistantEffect>? effects,
  }) =>
      AssistantReply(
        text: text ?? this.text,
        speech: speech ?? this.speech,
        facts: facts,
        links: links,
        suggestions: suggestions ?? this.suggestions,
        action: action,
        tone: tone,
        source: source,
        expectsReply: expectsReply ?? this.expectsReply,
        effects: effects ?? this.effects,
      );
}

enum ReplyTone { neutral, success, warning, error }

/// Where an answer came from, for the small badge under it.
enum ReplySource {
  /// Read from the person's own records.
  records,

  /// Where to go or how something works; no personal data.
  guide,

  /// Worked out by the language model the company enabled on its server,
  /// from the same records.
  ai,

  /// The assistant talking about itself: greetings, help, "I didn't catch that".
  system,
}

/// A place in the app offered under an answer.
@immutable
class ReplyLink {
  const ReplyLink(this.label, this.destination);

  final String label;
  final AppDestination destination;
}

// ---------------------------------------------------------------------------
//  Things the app does after a reply
// ---------------------------------------------------------------------------

sealed class AssistantEffect {
  const AssistantEffect();
}

/// Put the assistant away once the reply has been spoken ("take rest").
class DismissEffect extends AssistantEffect {
  const DismissEffect();
}

/// Open a screen ("show my payslips"). The assistant steps aside first.
class NavigateEffect extends AssistantEffect {
  const NavigateEffect(this.destination);
  final AppDestination destination;
}

/// Reload what a completed action changed.
class RefreshEffect extends AssistantEffect {
  const RefreshEffect(this.areas);
  final Set<RefreshArea> areas;
}

enum RefreshArea { leave, attendance, approvals, notifications }

// ---------------------------------------------------------------------------
//  Things that wait for a yes
// ---------------------------------------------------------------------------

/// A change the assistant has prepared and described, held until the person
/// confirms. Each kind carries exactly what the matching repository call
/// needs, so confirming cannot do anything other than what was shown.
sealed class PendingAction {
  const PendingAction();

  /// "Apply for Sick Leave"
  String get title;

  /// The rows of the confirmation card ("When" / "Tue, 17 Nov").
  List<LabelValue> get details;

  /// The button: "Apply", "Withdraw", "Approve", "Clock in".
  String get confirmLabel;

  /// Shown in the warning colour (rejecting, withdrawing).
  bool get destructive => false;
}

class ApplyLeavePending extends PendingAction {
  const ApplyLeavePending({required this.draft, required this.typeName, required this.when, this.note});

  final LeaveDraft draft;
  final String typeName;

  /// "Tue, 17 Nov" or "20 – 22 Nov", with the half when it is not a full day.
  final String when;

  /// The server's own check of the request ("1 day. Available 7, leaving 6.").
  final String? note;

  @override
  String get title => 'Apply for $typeName';

  @override
  List<LabelValue> get details => [
        LabelValue('When', when),
        if (draft.reason != null && draft.reason!.trim().isNotEmpty) LabelValue('Reason', draft.reason!.trim()),
        if (note != null && note!.isNotEmpty) LabelValue('Check', note!),
      ];

  @override
  String get confirmLabel => 'Apply';
}

class CancelLeavePending extends PendingAction {
  const CancelLeavePending({required this.requestId, required this.typeName, required this.when, this.status});

  final String requestId;
  final String typeName;
  final String when;

  /// PENDING or APPROVED, as it stands now.
  final String? status;

  @override
  String get title => 'Withdraw $typeName';

  @override
  List<LabelValue> get details => [
        LabelValue('When', when),
        if (status != null) LabelValue('Status', status == 'APPROVED' ? 'Approved' : 'Waiting for approval'),
      ];

  @override
  String get confirmLabel => 'Withdraw';

  @override
  bool get destructive => true;
}

class AttendanceRequestPending extends PendingAction {
  const AttendanceRequestPending({required this.draft, required this.when});

  final AttendanceRequestDraft draft;
  final String when;

  @override
  String get title => draft.type.label;

  @override
  List<LabelValue> get details => [LabelValue('When', when), LabelValue('Reason', draft.reason)];

  @override
  String get confirmLabel => 'Send request';
}

class DecidePending extends PendingAction {
  const DecidePending({required this.items, required this.approve, this.note});

  /// The requests to decide; never empty.
  final List<ApprovalItem> items;
  final bool approve;

  /// The reason; required to reject.
  final String? note;

  @override
  String get title => items.length == 1
      ? '${approve ? 'Approve' : 'Reject'} ${items.first.employee.name}\'s ${items.first.title.toLowerCase()}'
      : '${approve ? 'Approve' : 'Reject'} ${items.length} requests';

  @override
  List<LabelValue> get details => [
        for (final i in items.take(4)) LabelValue(i.employee.name, [i.title, if (i.dates != null) i.dates!].join(' · ')),
        if (items.length > 4) LabelValue('And', '${items.length - 4} more'),
        if (note != null && note!.trim().isNotEmpty) LabelValue('Reason', note!.trim()),
      ];

  @override
  String get confirmLabel => approve ? 'Approve' : 'Reject';

  @override
  bool get destructive => !approve;
}

/// Clocking in or out. Confirming hands over to the app's own punch flow,
/// which gathers whatever the attendance policy asks for (location, a
/// selfie, a biometric check).
class PunchPending extends PendingAction {
  const PunchPending({required this.isIn, required this.at});

  final bool isIn;

  /// "09:41 AM", the time it will be recorded at if confirmed now.
  final String at;

  @override
  String get title => isIn ? 'Clock in' : 'Clock out';

  @override
  List<LabelValue> get details => [LabelValue('Time', at)];

  @override
  String get confirmLabel => isIn ? 'Clock in' : 'Clock out';
}
