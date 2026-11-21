import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/widgets.dart';
import '../../data/hrms_repository.dart';
import '../../data/models.dart';
import '../../state/providers.dart';

/// Opens the sheet for an attendance request (fix punches, regularise,
/// work from home, on duty), optionally pre-set to a day and a type.
Future<void> showAttendanceRequestSheet(
  BuildContext context, {
  DateTime? date,
  AttendanceRequestType type = AttendanceRequestType.adjustment,
}) {
  return showBossSheet<void>(
    context,
    title: 'Attendance request',
    subtitle: 'Your manager approves it; the day is updated when they do.',
    builder: (sheet) => _RequestForm(initialType: type, initialDate: date),
  );
}

class _RequestForm extends ConsumerStatefulWidget {
  const _RequestForm({required this.initialType, this.initialDate});

  final AttendanceRequestType initialType;
  final DateTime? initialDate;

  @override
  ConsumerState<_RequestForm> createState() => _RequestFormState();
}

class _RequestFormState extends ConsumerState<_RequestForm> {
  late AttendanceRequestType _type = widget.initialType;
  late DateTime _from;
  late DateTime _to;
  String? _in;
  String? _out;
  final _reason = TextEditingController();
  bool _busy = false;
  String? _message;
  Map<String, String> _errors = const {};

  static DateTime get _today {
    final n = DateTime.now();
    return DateTime(n.year, n.month, n.day);
  }

  bool get _past => _type == AttendanceRequestType.adjustment || _type == AttendanceRequestType.regularisation;

  @override
  void initState() {
    super.initState();
    _from = widget.initialDate ?? _today;
    _to = _from;
    _fitDates();
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  /// Corrections are for days gone by; WFH and on duty for today onward.
  void _fitDates() {
    if (_past && _from.isAfter(_today)) _from = _today;
    if (!_past && _from.isBefore(_today)) _from = _today;
    if (_past || _to.isBefore(_from)) _to = _from;
  }

  Future<void> _pickFrom() async {
    final d = await pickBossDate(
      context,
      initial: _from,
      first: _past ? DateTime(_today.year, _today.month - 2, 1) : _today,
      last: _past ? _today : DateTime(_today.year, _today.month + 3, 0),
      helpText: _past ? 'Which day?' : 'From',
    );
    if (d == null) return;
    setState(() {
      _from = d;
      _fitDates();
    });
  }

  Future<void> _pickTo() async {
    final d = await pickBossDate(context, initial: _to, first: _from, last: DateTime(_today.year, _today.month + 3, 0), helpText: 'To');
    if (d != null) setState(() => _to = d);
  }

  Future<void> _submit() async {
    final errors = <String, String>{};
    if (_reason.text.trim().isEmpty) errors['reason'] = 'Say why you are asking';
    if (_type == AttendanceRequestType.adjustment && _in == null && _out == null) {
      errors['outTime'] = 'Enter the clock-in, the clock-out or both';
    }
    if (errors.isNotEmpty) {
      setState(() {
        _errors = errors;
        _message = null;
      });
      return;
    }
    setState(() {
      _busy = true;
      _errors = const {};
      _message = null;
    });
    try {
      final r = await ref.read(repositoryProvider).raiseAttendanceRequest(AttendanceRequestDraft(
            type: _type,
            from: _from,
            to: _past ? _from : _to,
            inTime: _type == AttendanceRequestType.adjustment ? _in : null,
            outTime: _type == AttendanceRequestType.adjustment ? _out : null,
            reason: _reason.text.trim(),
          ));
      if (!mounted) return;
      if (r.ok) {
        refreshAttendance(ref);
        Navigator.of(context).pop();
        showBossToast(context, r.message, tone: ToastTone.success);
      } else {
        setState(() {
          _message = r.message;
          _errors = r.errors;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _message = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_message != null) ...[
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: BossTone.rose.fill,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: BossTone.rose.border),
            ),
            child: Text(_message!, style: BossText.body(13, color: const Color(0xFFFFD5DB), height: 1.35)),
          ),
          const SizedBox(height: 16),
        ],
        Text('TYPE', style: BossText.caps(10)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final t in AttendanceRequestType.values)
              BossChoiceChip(
                label: t.label,
                selected: _type == t,
                tone: BossTone.cyan,
                onTap: _busy
                    ? null
                    : () => setState(() {
                          _type = t;
                          _fitDates();
                          _errors = const {};
                        }),
              ),
          ],
        ),
        const SizedBox(height: 18),
        if (_past)
          BossPickerField(
            label: 'Day',
            value: Fmt.dayLong(_from),
            icon: Icons.event_outlined,
            error: _errors['fromDate'],
            onTap: _busy ? null : _pickFrom,
          )
        else
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: BossPickerField(label: 'From', value: Fmt.dayShort(_from), icon: Icons.event_outlined, error: _errors['fromDate'], onTap: _busy ? null : _pickFrom),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: BossPickerField(label: 'To', value: Fmt.dayShort(_to), icon: Icons.event_outlined, error: _errors['toDate'], onTap: _busy ? null : _pickTo),
              ),
            ],
          ),
        if (_type == AttendanceRequestType.adjustment) ...[
          const SizedBox(height: 14),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: BossPickerField(
                  label: 'Clock in',
                  value: _in,
                  placeholder: 'HH:MM',
                  icon: Icons.login,
                  error: _errors['inTime'],
                  onTap: _busy
                      ? null
                      : () async {
                          final t = await pickBossTime(context, initial: _in ?? '09:30', helpText: 'Clock in');
                          if (t != null) setState(() => _in = t);
                        },
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: BossPickerField(
                  label: 'Clock out',
                  value: _out,
                  placeholder: 'HH:MM',
                  icon: Icons.logout,
                  error: _errors['outTime'],
                  onTap: _busy
                      ? null
                      : () async {
                          final t = await pickBossTime(context, initial: _out ?? '18:30', helpText: 'Clock out');
                          if (t != null) setState(() => _out = t);
                        },
                ),
              ),
            ],
          ),
        ],
        const SizedBox(height: 14),
        BossField(
          label: 'Reason',
          controller: _reason,
          hint: switch (_type) {
            AttendanceRequestType.adjustment => 'I forgot to clock out after the release call',
            AttendanceRequestType.regularisation => 'Train delayed; arrived at 10:05',
            AttendanceRequestType.workFromHome => 'Plumber visit in the morning',
            AttendanceRequestType.onDuty => 'Client workshop at their office',
          },
          maxLines: 3,
          maxLength: 500,
          capitalization: TextCapitalization.sentences,
          enabled: !_busy,
          error: _errors['reason'],
        ),
        const SizedBox(height: 20),
        BossButton(label: 'Send for approval', icon: Icons.send_outlined, loading: _busy, onPressed: _submit),
      ],
    );
  }
}
