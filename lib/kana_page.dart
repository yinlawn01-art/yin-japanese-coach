import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_tts/flutter_tts.dart';

import 'app_look.dart';
import 'bundled_text.dart';
import 'kana_data.dart';
import 'kana_reference_page.dart';
import 'romaji_speech.dart';
import 'soft_speech.dart';
import 'word_study.dart';

const Size kanaButtonSize = Size(336, 64);
const double _answerSlotHeight = 210;
const double _kanaSkipWidth = 84;
const double _kanaSkipGap = 12;
const double _kanaAddWidth = 288;
const double _kanaControlHeight = 36;
const double _kanaRowWidth = _kanaAddWidth + _kanaSkipGap + _kanaSkipWidth;
const Size _kanaAddButtonSize = Size(_kanaAddWidth, _kanaControlHeight);
const Size _kanaResetButtonSize = Size(_kanaRowWidth, _kanaControlHeight);
const Size _kanaQueueButtonSize = Size(_kanaRowWidth, 144);
const double _markButtonSide = 64;
const double _markButtonGap = 56;

class KanaSpeaker {
  KanaSpeaker() : tts = FlutterTts();

  final FlutterTts tts;
  int generation = 0;
  Completer<void>? _done;

  int begin() {
    final pending = _done;
    if (pending != null && !pending.isCompleted) {
      pending.complete();
    }
    return ++generation;
  }

  Future<void> stop() async {
    begin();
    try {
      await tts.stop();
    } catch (_) {}
  }

  Future<void> speakRomaji(String romaji, int token) async {
    if (token != generation || romaji.isEmpty) return;
    try {
      final done = Completer<void>();
      _done = done;
      void finish() {
        if (!done.isCompleted) done.complete();
      }

      tts.setCompletionHandler(finish);
      tts.setErrorHandler((_) => finish());
      tts.setCancelHandler(finish);
      await applyNaturalVoice(tts, 'ja-JP');
      if (token != generation) {
        finish();
        return;
      }
      await tts.speak(pronunciationForRomaji(romaji));
      await done.future.timeout(const Duration(seconds: 8), onTimeout: finish);
    } catch (_) {}
  }

  Future<void> speakChinese(String text, int token) async {
    if (token != generation || text.isEmpty) return;
    try {
      final done = Completer<void>();
      _done = done;
      void finish() {
        if (!done.isCompleted) done.complete();
      }

      tts.setCompletionHandler(finish);
      tts.setErrorHandler((_) => finish());
      tts.setCancelHandler(finish);
      await applyNaturalVoice(tts, 'zh-TW');
      if (token != generation) {
        finish();
        return;
      }
      await tts.speak(text);
      await done.future.timeout(const Duration(seconds: 8), onTimeout: finish);
    } catch (_) {}
  }

  Future<void> pause(Duration duration, int token) async {
    const step = Duration(milliseconds: 100);
    var elapsed = Duration.zero;
    while (elapsed < duration) {
      if (token != generation) return;
      await Future.delayed(step);
      elapsed += step;
    }
  }

  Future<void> reveal(KanaCard card, int token) async {
    await speakRomaji(card.romaji, token);
    if (token != generation) return;
    await pause(const Duration(milliseconds: 800), token);
    if (token != generation) return;
    await speakRomaji(card.exampleRomaji, token);
  }
}

double kanaActionButtonTop({
  required double bodyHeight,
  required double bodyWidth,
  required String countText,
  required String kana,
  required String romaji,
  required TextStyle countStyle,
  required TextStyle kanaStyle,
  required TextScaler textScaler,
}) {
  double line(String text, TextStyle style) {
    final painter = TextPainter(
      text: TextSpan(text: text, style: style),
      textDirection: TextDirection.ltr,
      textScaler: textScaler,
      textAlign: TextAlign.center,
      strutStyle: StrutStyle(
        fontSize: style.fontSize,
        height: style.height,
        forceStrutHeight: true,
      ),
    )..layout(maxWidth: bodyWidth - 48);
    return painter.height;
  }

  const iconHeight = 56.0;
  const gap = 40.0;
  final contentHeight =
      line(countText, countStyle) +
      gap +
      line(kana, kanaStyle) +
      romanSpellingHeight(romaji, bodyWidth - 48, textScaler) +
      iconHeight +
      _answerSlotHeight +
      kanaButtonSize.height;
  final paddedHeight = contentHeight + 48;
  final columnTop = (bodyHeight - paddedHeight) / 2;
  return columnTop + 24 + contentHeight - kanaButtonSize.height;
}

double kanaLabelSize(BuildContext context) {
  return (Theme.of(context).textTheme.labelLarge?.fontSize ?? 14) * 2;
}

/// Playback face for 播放收藏五十音. The answer keeps the example and the
/// Chinese translation on one card.
Widget kanaPlaybackText(KanaCard card, {required bool kanaOnly}) {
  if (kanaOnly) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          card.kana,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 48,
            fontWeight: FontWeight.bold,
            color: lookInk,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          card.romaji,
          textAlign: TextAlign.center,
          style: lookRomajiStyle,
        ),
      ],
    );
  }
  return Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      Text(
        card.example,
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 48,
          fontWeight: FontWeight.bold,
          color: lookInk,
        ),
      ),
      const SizedBox(height: 4),
      Text(
        card.exampleRomaji,
        textAlign: TextAlign.center,
        style: lookRomajiStyle,
      ),
      const SizedBox(height: 12),
      Text(
        card.exampleChinese,
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 40,
          fontWeight: FontWeight.bold,
          color: lookMeaning,
        ),
      ),
    ],
  );
}

Widget kanaActionButton(String label, VoidCallback onPressed, double fontSize) {
  return SizedBox.fromSize(
    size: kanaButtonSize,
    child: ElevatedButton(
      style: ElevatedButton.styleFrom(
        fixedSize: kanaButtonSize,
        minimumSize: kanaButtonSize,
        maximumSize: kanaButtonSize,
        padding: EdgeInsets.zero,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      ),
      onPressed: onPressed,
      child: Text(
        label,
        maxLines: 1,
        softWrap: false,
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: fontSize, height: 1.1),
      ),
    ),
  );
}

Widget kanaSpeakable({
  required String text,
  required TextStyle style,
  required VoidCallback onTap,
}) {
  return MouseRegion(
    cursor: SystemMouseCursors.click,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Text(text, textAlign: TextAlign.center, style: style),
    ),
  );
}

Widget kanaStar({
  required bool favorite,
  required VoidCallback onPressed,
  bool compact = false,
  String? tooltip,
}) {
  return IconButton(
    iconSize: compact ? 32 : 40,
    padding: compact ? EdgeInsets.zero : null,
    visualDensity: compact ? VisualDensity.compact : VisualDensity.standard,
    constraints: compact
        ? const BoxConstraints.tightFor(width: 40, height: 40)
        : null,
    tooltip: tooltip,
    icon: Icon(favorite ? Icons.star : Icons.star_border, color: lookGold),
    onPressed: onPressed,
  );
}

class KanaMenuPage extends StatelessWidget {
  const KanaMenuPage({super.key});

  void _open(
    BuildContext context,
    String title,
    List<KanaCard> cards,
    WordStudy study,
  ) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => KanaQueuePage(
          title: title,
          cards: cards,
          study: study,
        ),
      ),
    );
  }

  void _openList(
    BuildContext context,
    String title,
    List<KanaCard> cards,
  ) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => KanaReferencePage(
          title: title,
          cards: cards,
        ),
      ),
    );
  }

  Widget _menuPair({
    required double top,
    required ButtonStyle buttonStyle,
    required String firstLabel,
    required String secondLabel,
    required VoidCallback onFirst,
    required VoidCallback onSecond,
  }) {
    return Positioned(
      top: top,
      left: 0,
      right: 0,
      child: Column(
        children: [
          ElevatedButton(
            style: buttonStyle,
            onPressed: onFirst,
            child: Text(firstLabel),
          ),
          const SizedBox(height: 16),
          ElevatedButton(
            style: buttonStyle,
            onPressed: onSecond,
            child: Text(secondLabel),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final buttonStyle = ElevatedButton.styleFrom(
      fixedSize: kanaButtonSize,
      minimumSize: kanaButtonSize,
      maximumSize: kanaButtonSize,
      padding: EdgeInsets.zero,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      textStyle: bundledText.copyWith(fontSize: 28),
    );

    return Scaffold(
      appBar: AppBar(title: const Text('五十音')),
      body: LayoutBuilder(
        builder: (context, constraints) {
          const gap = 16.0;
          final groupHeight = kanaButtonSize.height * 2 + gap;
          final room = (constraints.maxHeight - groupHeight).clamp(
            0.0,
            double.infinity,
          );
          // Center of each pair sits in the middle of its half of the page.
          final upperTop =
              (constraints.maxHeight * 0.25 - groupHeight / 2).clamp(
            0.0,
            room,
          );
          var lowerTop =
              (constraints.maxHeight * 0.75 - groupHeight / 2).clamp(
            0.0,
            room,
          );
          final belowUpper = upperTop + groupHeight + gap;
          if (lowerTop < belowUpper &&
              belowUpper + groupHeight <= constraints.maxHeight) {
            lowerTop = belowUpper;
          }
          return Stack(
            children: [
              _menuPair(
                top: upperTop,
                buttonStyle: buttonStyle,
                firstLabel: '學習平假名',
                secondLabel: '學習片假名',
                onFirst: () => _open(
                  context,
                  '學習平假名',
                  hiraganaCards,
                  hiraganaStudy,
                ),
                onSecond: () => _open(
                  context,
                  '學習片假名',
                  katakanaCards,
                  katakanaStudy,
                ),
              ),
              _menuPair(
                top: lowerTop,
                buttonStyle: buttonStyle,
                firstLabel: '平假名',
                secondLabel: '片假名',
                onFirst: () => _openList(context, '平假名', hiraganaCards),
                onSecond: () => _openList(context, '片假名', katakanaCards),
              ),
            ],
          );
        },
      ),
    );
  }
}

class KanaQueuePage extends StatefulWidget {
  const KanaQueuePage({
    super.key,
    required this.title,
    required this.cards,
    required this.study,
  });

  final String title;
  final List<KanaCard> cards;
  final WordStudy study;

  @override
  State<KanaQueuePage> createState() => _KanaQueuePageState();
}

class _KanaQueuePageState extends State<KanaQueuePage> {
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    await widget.study.load();
    widget.study.retainAvailable(widget.cards.length);
    if (mounted) {
      setState(() {
        _ready = true;
      });
    }
  }

  Future<void> _addTen() async {
    widget.study.addBatch(widget.cards.length);
    if (mounted) setState(() {});
    await widget.study.save();
  }

  Future<void> _skipTen() async {
    widget.study.skipAhead(widget.cards.length, count: 10);
    if (mounted) setState(() {});
    await widget.study.save();
  }

  Future<void> _restart() async {
    widget.study.restartFromBeginning();
    if (mounted) setState(() {});
    await widget.study.save();
  }

  Future<void> _openStudy() async {
    if (widget.study.indexes.isEmpty) return;
    widget.study.beginSession();
    await widget.study.save();
    if (!mounted) return;
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => KanaStudyPage(
          title: widget.title,
          cards: widget.cards,
          study: widget.study,
        ),
      ),
    );
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final count = widget.study.indexes.length;
    final nextLabel = widget.study.nextIndex + 1;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: Align(
        alignment: Alignment.topCenter,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(0, 16, 0, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox.fromSize(
                size: _kanaResetButtonSize,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    fixedSize: _kanaResetButtonSize,
                    minimumSize: _kanaResetButtonSize,
                    maximumSize: _kanaResetButtonSize,
                    padding: EdgeInsets.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  onPressed: _ready ? _restart : null,
                  child: const Text(
                    '重新整理',
                    style: TextStyle(fontSize: 16.5, height: 1.1),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox.fromSize(
                    size: _kanaAddButtonSize,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        fixedSize: _kanaAddButtonSize,
                        minimumSize: _kanaAddButtonSize,
                        maximumSize: _kanaAddButtonSize,
                        padding: EdgeInsets.zero,
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      onPressed: _ready ? _addTen : null,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          '加10 個假名($nextLabel)',
                          style: const TextStyle(fontSize: 16.5, height: 1.1),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: _kanaSkipGap),
                  SizedBox.fromSize(
                    size: const Size(_kanaSkipWidth, _kanaControlHeight),
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        fixedSize: const Size(_kanaSkipWidth, _kanaControlHeight),
                        minimumSize: const Size(
                          _kanaSkipWidth,
                          _kanaControlHeight,
                        ),
                        maximumSize: const Size(
                          _kanaSkipWidth,
                          _kanaControlHeight,
                        ),
                        padding: EdgeInsets.zero,
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      onPressed: _ready ? _skipTen : null,
                      child: const Text(
                        '跳過10',
                        style: TextStyle(fontSize: 16, height: 1.1),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 28),
              SizedBox.fromSize(
                size: _kanaQueueButtonSize,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    fixedSize: _kanaQueueButtonSize,
                    minimumSize: _kanaQueueButtonSize,
                    maximumSize: _kanaQueueButtonSize,
                    padding: const EdgeInsets.all(20),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    backgroundColor: lookTile,
                    disabledBackgroundColor: lookTileQuiet,
                    foregroundColor: lookInkBlue,
                    disabledForegroundColor: lookDisabledInk,
                    shape: lookStudyTileShape,
                  ),
                  onPressed: count == 0 ? null : _openStudy,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      '日→中假名($count)',
                      style: const TextStyle(fontSize: 52, height: 1.1),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class KanaStudyPage extends StatefulWidget {
  const KanaStudyPage({
    super.key,
    required this.title,
    required this.cards,
    required this.study,
  });

  final String title;
  final List<KanaCard> cards;
  final WordStudy study;

  @override
  State<KanaStudyPage> createState() => _KanaStudyPageState();
}

class _KanaStudyPageState extends State<KanaStudyPage> {
  final KanaSpeaker speaker = KanaSpeaker();
  int currentIndex = 0;
  bool showAnswer = false;

  KanaCard get card => widget.cards[widget.study.indexes[currentIndex]];

  @override
  void initState() {
    super.initState();
    loadKanaFavorites().then((_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    speaker.stop();
    super.dispose();
  }

  Future<void> _toggleFavorite() async {
    setState(() {
      card.isFavorite = !card.isFavorite;
    });
    await saveKanaFavorites();
  }

  Future<void> _showAnswer() async {
    final current = card;
    final token = speaker.begin();
    setState(() {
      showAnswer = true;
    });
    await speaker.reveal(current, token);
  }

  Future<void> _markKnown() async {
    final completed = widget.study.indexes[currentIndex];
    final finished = widget.study.removeAt(currentIndex);
    if (!finished) {
      setState(() {
        if (currentIndex >= widget.study.indexes.length) {
          currentIndex = 0;
        }
        showAnswer = false;
      });
    }
    unawaited(speaker.stop());
    await widget.study.save();
    if (!mounted) return;
    if (finished) await _showFinishedDialog(completed);
  }

  Future<void> _markUnknown() async {
    if (widget.study.indexes.isEmpty) return;
    setState(() {
      currentIndex = (currentIndex + 1) % widget.study.indexes.length;
      showAnswer = false;
    });
    unawaited(speaker.stop());
  }

  Future<void> _showFinishedDialog(int completedCatalogIndex) async {
    final choice = await showDialog<String>(
      context: context,
      barrierDismissible: true,
      builder: (dialogContext) {
        return const _KanaFinishedDialog(
          message: '恭喜你背完目前的假名, 接下來你想做甚麼?',
        );
      },
    );
    if (!mounted) return;
    final leave = choice == null || choice == 'record';
    if (leave) {
      widget.study.rememberBatchEnd(widget.cards.length);
    } else {
      if (choice == 'repeat' || choice == 'repeat-plus') {
        widget.study.restoreSession();
      }
      if (choice == 'repeat-plus' || choice == 'new') {
        widget.study.addBatch(widget.cards.length);
      }
      if (widget.study.indexes.isNotEmpty) {
        final position = widget.study.indexes.indexOf(completedCatalogIndex);
        final next = position < 0
            ? 0
            : (position + 1) % widget.study.indexes.length;
        setState(() {
          currentIndex = next;
          showAnswer = false;
        });
      }
    }
    await widget.study.save();
    if (!mounted) return;
    if (leave || widget.study.indexes.isEmpty) {
      Navigator.of(context).pop();
    }
  }

  void _speakKana() {
    final token = speaker.begin();
    speaker.speakRomaji(card.romaji, token);
  }

  void _speakExample() {
    final token = speaker.begin();
    speaker.speakRomaji(card.exampleRomaji, token);
  }

  Widget _bottomAction(double fontSize) {
    if (showAnswer) {
      return SizedBox(
        width: kanaButtonSize.width,
        height: kanaButtonSize.height,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _markButton(
              label: 'O',
              color: Colors.green,
              onPressed: _markKnown,
            ),
            const SizedBox(width: _markButtonGap),
            _markButton(
              label: 'X',
              color: Colors.red,
              onPressed: _markUnknown,
            ),
          ],
        ),
      );
    }
    return kanaActionButton('答案', () {
      unawaited(_showAnswer());
    }, fontSize);
  }

  Widget _markButton({
    required String label,
    required Color color,
    required VoidCallback onPressed,
  }) {
    const side = _markButtonSide;
    return SizedBox(
      width: side,
      height: side,
      child: ElevatedButton(
        style: ElevatedButton.styleFrom(
          fixedSize: const Size(side, side),
          minimumSize: const Size(side, side),
          maximumSize: const Size(side, side),
          padding: EdgeInsets.zero,
          backgroundColor: Colors.white,
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          shape: RaisedEdge(
            borderRadius: BorderRadius.circular(8),
            side: BorderSide(color: color, width: 2),
          ),
        ),
        onPressed: onPressed,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 36,
            fontWeight: FontWeight.bold,
            color: color,
            height: 1,
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.study.indexes.isEmpty || widget.cards.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: const SizedBox.shrink(),
      );
    }
    if (currentIndex >= widget.study.indexes.length) {
      currentIndex = 0;
    }
    final current = card;
    final countText = '(${currentIndex + 1} of ${widget.study.indexes.length})';
    final fontSize = kanaLabelSize(context);

    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final screenHeight = MediaQuery.sizeOf(context).height;
          final exampleTop =
              (screenHeight * 0.30 - (screenHeight - constraints.maxHeight))
                  .clamp(0.0, constraints.maxHeight);
          final baseStyle = DefaultTextStyle.of(context).style;
          final buttonTop = kanaActionButtonTop(
            bodyHeight: constraints.maxHeight,
            bodyWidth: constraints.maxWidth,
            countText: countText,
            kana: current.kana,
            romaji: current.romaji,
            countStyle: baseStyle.merge(const TextStyle(fontSize: 20)),
            kanaStyle: baseStyle.merge(
              const TextStyle(fontSize: 48, fontWeight: FontWeight.bold),
            ),
            textScaler: MediaQuery.textScalerOf(context),
          );
          final contentBottom = (constraints.maxHeight - buttonTop + 8).clamp(
            0.0,
            constraints.maxHeight,
          );

          return Stack(
            children: [
              if (showAnswer)
                Positioned(
                  top: exampleTop,
                  left: 0,
                  right: 0,
                  bottom: contentBottom,
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(horizontal: 24),
                    child: _revealed(current, countText),
                  ),
                ),
              Align(
                alignment: Alignment.center,
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      showAnswer
                          ? ExcludeSemantics(
                              child: IgnorePointer(
                                child: Opacity(
                                  opacity: 0,
                                  child: _front(current, countText),
                                ),
                              ),
                            )
                          : _front(current, countText),
                      _bottomAction(fontSize),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _front(KanaCard current, String countText) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          countText,
          textAlign: TextAlign.center,
          style: lookCountPlain,
        ),
        const SizedBox(height: 40),
        Text(
          current.kana,
          textAlign: TextAlign.center,
          style: lookPrompt,
        ),
        kanaStar(favorite: current.isFavorite, onPressed: _toggleFavorite),
        const SizedBox(height: _answerSlotHeight),
      ],
    );
  }

  Widget _revealed(KanaCard current, String countText) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          countText,
          textAlign: TextAlign.center,
          style: lookCountStyle,
        ),
        const SizedBox(height: 8),
        kanaSpeakable(
          text: current.kana,
          onTap: _speakKana,
          style: const TextStyle(
            fontSize: 48,
            fontWeight: FontWeight.bold,
            height: 1.0,
            color: lookInk,
          ),
        ),
        const SizedBox(height: 4),
        kanaSpeakable(
          text: current.romaji,
          onTap: _speakKana,
          style: lookRomajiStyle,
        ),
        kanaStar(
          favorite: current.isFavorite,
          onPressed: _toggleFavorite,
          compact: true,
        ),
        const SizedBox(height: 4),
        kanaSpeakable(
          text: current.example,
          onTap: _speakExample,
          style: const TextStyle(
            fontSize: 28,
            height: 1.1,
            fontWeight: FontWeight.bold,
            color: lookInk,
          ),
        ),
        const SizedBox(height: 4),
        kanaSpeakable(
          text: current.exampleRomaji,
          onTap: _speakExample,
          style: lookRomajiStyle,
        ),
        const SizedBox(height: 4),
        Text(
          current.exampleChinese,
          textAlign: TextAlign.center,
          style: lookMeaningStyle,
        ),
      ],
    );
  }
}

class _KanaFinishedDialog extends StatelessWidget {
  const _KanaFinishedDialog({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 28, 12, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                message,
                textAlign: TextAlign.center,
                style: bundledText.copyWith(
                  fontSize: 18,
                  height: 1.45,
                  color: lookInk,
                ),
              ),
              const SizedBox(height: 24),
              Row(
                children: [
                  _choice(context, '再重複一次', 'repeat'),
                  const SizedBox(width: 12),
                  _choice(context, '重複 + 十個新假名', 'repeat-plus'),
                  const SizedBox(width: 12),
                  _choice(context, '再來十個新假名', 'new'),
                ],
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                height: 56,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: lookInkBlue,
                    foregroundColor: Colors.white,
                    shape: const RaisedEdge(
                      borderRadius: BorderRadius.all(Radius.circular(16)),
                      side: BorderSide(color: Color(0x33FFFFFF)),
                    ),
                  ),
                  onPressed: () => Navigator.of(context).pop('record'),
                  child: const FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      '紀錄進程與結束',
                      maxLines: 1,
                      softWrap: false,
                      style: TextStyle(fontSize: 18, height: 1.1),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _choice(BuildContext context, String label, String value) {
    return Expanded(
      child: AspectRatio(
        aspectRatio: 1,
        child: ElevatedButton(
          style: ElevatedButton.styleFrom(
            padding: const EdgeInsets.all(8),
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            backgroundColor: lookCard,
            foregroundColor: lookInkBlue,
            shape: const RaisedEdge(
              borderRadius: BorderRadius.all(Radius.circular(16)),
              side: BorderSide(color: lookLine),
            ),
          ),
          onPressed: () => Navigator.of(context).pop(value),
          child: Text(
            label,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 16, height: 1.2),
          ),
        ),
      ),
    );
  }
}

class FavoriteKanaPage extends StatefulWidget {
  const FavoriteKanaPage({super.key});

  @override
  State<FavoriteKanaPage> createState() => _FavoriteKanaPageState();
}

class _FavoriteKanaPageState extends State<FavoriteKanaPage> {
  final KanaSpeaker speaker = KanaSpeaker();
  final Random random = Random();
  int currentIndex = 0;
  bool showAnswer = false;
  bool dropAfterContinue = false;
  bool isPlaying = false;
  _PlayPhase playPhase = _PlayPhase.kana;
  KanaCard? playingCard;

  List<KanaCard> get favorites => favoriteKanaCards;

  KanaCard get card => favorites[currentIndex];

  @override
  void initState() {
    super.initState();
    loadKanaFavorites().then((_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    speaker.stop();
    super.dispose();
  }

  Future<void> _removeFavorite() async {
    card.isFavorite = false;
    if (!mounted) return;
    setState(() {
      showAnswer = false;
      if (favorites.isEmpty) {
        currentIndex = 0;
      } else if (currentIndex >= favorites.length) {
        currentIndex = favorites.length - 1;
      }
    });
    unawaited(speaker.stop());
    await saveKanaFavorites();
  }

  void _toggleRemoveLater() {
    setState(() {
      dropAfterContinue = !dropAfterContinue;
    });
  }

  Future<void> _showAnswer() async {
    final current = card;
    final token = speaker.begin();
    setState(() {
      showAnswer = true;
      dropAfterContinue = false;
    });
    await speaker.reveal(current, token);
  }

  Future<void> _next() async {
    final removing = dropAfterContinue;
    if (removing) {
      card.isFavorite = false;
    }
    dropAfterContinue = false;
    if (!mounted) return;
    if (favorites.isEmpty) {
      setState(() {
        currentIndex = 0;
        showAnswer = false;
      });
    } else {
      var nextIndex = 0;
      if (favorites.length > 1) {
        if (removing) {
          nextIndex = currentIndex >= favorites.length
              ? favorites.length - 1
              : currentIndex;
        } else {
          do {
            nextIndex = random.nextInt(favorites.length);
          } while (nextIndex == currentIndex);
        }
      }
      setState(() {
        currentIndex = nextIndex;
        showAnswer = false;
      });
    }
    unawaited(speaker.stop());
    if (removing) await saveKanaFavorites();
  }

  bool _isPlaying(int token) {
    return mounted && isPlaying && token == speaker.generation;
  }

  Future<void> _playAll() async {
    if (isPlaying || favorites.isEmpty) return;
    final token = speaker.begin();
    var index = random.nextInt(favorites.length);
    setState(() {
      isPlaying = true;
      playPhase = _PlayPhase.kana;
      playingCard = favorites[index];
    });

    while (_isPlaying(token)) {
      final list = favorites;
      if (list.isEmpty) break;
      if (index >= list.length) index = 0;
      final current = list[index];
      if (!_isPlaying(token)) break;
      setState(() {
        playingCard = current;
        playPhase = _PlayPhase.kana;
      });
      await speaker.speakRomaji(current.romaji, token);
      if (!_isPlaying(token)) break;
      await speaker.pause(const Duration(milliseconds: 800), token);
      if (!_isPlaying(token)) break;

      setState(() {
        playPhase = _PlayPhase.answer;
      });
      await speaker.speakRomaji(current.exampleRomaji, token);
      if (!_isPlaying(token)) break;
      await speaker.pause(const Duration(milliseconds: 800), token);
      if (!_isPlaying(token)) break;

      final chineseShownAt = DateTime.now();
      await speaker.speakChinese(current.exampleChinese, token);
      if (!_isPlaying(token)) break;
      final visibleFor = DateTime.now().difference(chineseShownAt);
      const minimumChineseTime = Duration(seconds: 2);
      if (visibleFor < minimumChineseTime) {
        await speaker.pause(minimumChineseTime - visibleFor, token);
      }
      if (!_isPlaying(token)) break;
      index = _nextPlayIndex(list.length, index);
    }

    if (mounted && token == speaker.generation) {
      setState(() {
        isPlaying = false;
        showAnswer = false;
      });
    }
  }

  int _nextPlayIndex(int length, int current) {
    if (length <= 1) return 0;
    var next = current;
    do {
      next = random.nextInt(length);
    } while (next == current);
    return next;
  }

  Future<void> _stopPlaying() async {
    isPlaying = false;
    await speaker.stop();
    if (!mounted) return;
    setState(() {
      isPlaying = false;
      showAnswer = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (favorites.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('收藏五十音')),
        body: const Center(child: QuietNote('還沒有收藏五十音。')),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('收藏五十音')),
      body: isPlaying ? _playingView() : _cardView(),
    );
  }

  Widget _playingView() {
    final current = playingCard;
    final showingKana = playPhase == _PlayPhase.kana;

    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (current == null)
              const SizedBox.shrink()
            else
              kanaPlaybackText(current, kanaOnly: showingKana),
            const SizedBox(height: 24),
            kanaActionButton('Stop', _stopPlaying, kanaLabelSize(context)),
          ],
        ),
      ),
    );
  }

  Widget _cardView() {
    final current = card;
    return LayoutBuilder(
      builder: (context, constraints) {
        final screenHeight = MediaQuery.sizeOf(context).height;
        final exampleTop =
            (screenHeight * 0.30 - (screenHeight - constraints.maxHeight))
                .clamp(0.0, constraints.maxHeight);
        final fontSize = kanaLabelSize(context);
        final baseStyle = DefaultTextStyle.of(context).style;
        final countText = '${currentIndex + 1} / ${favorites.length}';
        final buttonTop = kanaActionButtonTop(
          bodyHeight: constraints.maxHeight,
          bodyWidth: constraints.maxWidth,
          countText: countText,
          kana: current.kana,
          romaji: current.romaji,
          countStyle: baseStyle.merge(const TextStyle(fontSize: 20)),
          kanaStyle: baseStyle.merge(
            const TextStyle(fontSize: 48, fontWeight: FontWeight.bold),
          ),
          textScaler: MediaQuery.textScalerOf(context),
        );
        final answerBottom = (constraints.maxHeight - buttonTop + 8).clamp(
          0.0,
          constraints.maxHeight,
        );
        final playTop =
            (screenHeight * 0.10 - (screenHeight - constraints.maxHeight))
                .clamp(0.0, constraints.maxHeight);

        return Stack(
          children: [
            if (showAnswer)
              Positioned(
                top: exampleTop,
                left: 0,
                right: 0,
                bottom: answerBottom,
                child: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: _revealed(current),
                ),
              )
            else
              Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: _front(current),
                ),
              ),
            Positioned(
              top: playTop,
              left: 0,
              right: 0,
              child: Center(
                child: kanaActionButton('播放收藏五十音', _playAll, fontSize),
              ),
            ),
            Positioned(
              top: buttonTop,
              left: 0,
              right: 0,
              child: Center(
                child: kanaActionButton(
                  showAnswer ? '繼續' : '答案',
                  showAnswer ? _next : _showAnswer,
                  fontSize,
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _front(KanaCard current) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          current.kana,
          textAlign: TextAlign.center,
          style: lookPrompt,
        ),
        kanaStar(
          favorite: true,
          onPressed: _removeFavorite,
          tooltip: 'Remove from favorites',
        ),
        const SizedBox(height: _answerSlotHeight),
      ],
    );
  }

  Widget _revealed(KanaCard current) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        kanaStar(
          favorite: !dropAfterContinue,
          onPressed: _toggleRemoveLater,
          tooltip: 'Remove from favorites',
        ),
        kanaSpeakable(
          text: current.kana,
          onTap: () {
            final token = speaker.begin();
            speaker.speakRomaji(current.romaji, token);
          },
          style: const TextStyle(
            fontSize: 48,
            fontWeight: FontWeight.bold,
            height: 1.0,
            color: lookInk,
          ),
        ),
        const SizedBox(height: 4),
        kanaSpeakable(
          text: current.romaji,
          onTap: () {
            final token = speaker.begin();
            speaker.speakRomaji(current.romaji, token);
          },
          style: lookRomajiStyle,
        ),
        const SizedBox(height: 4),
        kanaSpeakable(
          text: current.example,
          onTap: () {
            final token = speaker.begin();
            speaker.speakRomaji(current.exampleRomaji, token);
          },
          style: const TextStyle(
            fontSize: 28,
            height: 1.1,
            fontWeight: FontWeight.bold,
            color: lookInk,
          ),
        ),
        const SizedBox(height: 4),
        kanaSpeakable(
          text: current.exampleRomaji,
          onTap: () {
            final token = speaker.begin();
            speaker.speakRomaji(current.exampleRomaji, token);
          },
          style: lookRomajiStyle,
        ),
        const SizedBox(height: 4),
        Text(
          current.exampleChinese,
          textAlign: TextAlign.center,
          style: lookMeaningStyle,
        ),
      ],
    );
  }
}

enum _PlayPhase { kana, answer }
