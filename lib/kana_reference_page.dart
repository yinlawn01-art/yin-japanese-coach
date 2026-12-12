import 'package:flutter/material.dart';

import 'app_look.dart';
import 'bundled_text.dart';
import 'kana_data.dart';
import 'main.dart';
import 'vocabulary_data.dart';

/// Yellow used when a cell has been added to a favorites list.
const Color kanaReferenceSaved = Color(0xFFE6B000);

const List<String> kanaReferenceHeaders = [
  '假名',
  '羅馬拚音',
  '單字',
  '中文單字翻譯',
  '英文單字翻譯',
];

/// Kana glyphs are twice the previous 20px size.
const double kanaReferenceKanaSize = 40;

/// The word and both translations are 20% larger than 14px.
const double kanaReferenceDetailSize = 16.8;

/// Roman spelling is 30% larger than the 16.8px detail size.
const double kanaReferenceRomajiSize = 21.84;

const List<int> _columnFlex = [4, 4, 4, 5, 5];

/// The vocabulary word shown on a kana row, when the example is in the list.
Vocabulary? wordForKanaExample(KanaCard card) {
  final matches = words.where((word) {
    return word.kanji == card.example || word.hiragana == card.example;
  }).toList();
  if (matches.isEmpty) return null;
  if (matches.length == 1) return matches.first;
  for (final word in matches) {
    if (word.meaning == card.exampleChinese) return word;
  }
  return matches.first;
}

class KanaReferencePage extends StatefulWidget {
  const KanaReferencePage({
    super.key,
    required this.title,
    required this.cards,
  });

  final String title;
  final List<KanaCard> cards;

  @override
  State<KanaReferencePage> createState() => _KanaReferencePageState();
}

class _KanaReferencePageState extends State<KanaReferencePage> {
  final ScrollController _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    await loadKanaFavorites();
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _addKana(KanaCard card) async {
    if (card.isFavorite) return;
    setState(() {
      card.isFavorite = true;
    });
    await saveKanaFavorites();
  }

  Future<void> _addWord(
    Vocabulary? word, {
    required bool chineseToJapanese,
  }) async {
    if (word == null) return;
    final already =
        chineseToJapanese ? word.isZhJaFavorite : word.isFavorite;
    if (already) return;
    setState(() {
      if (chineseToJapanese) {
        word.isZhJaFavorite = true;
      } else {
        word.isFavorite = true;
      }
    });
    await saveDirectionFavorites(chineseToJapanese);
  }

  Widget _cell(
    String text,
    int flex, {
    Key? key,
    VoidCallback? onTap,
    Color color = lookInk,
    FontWeight weight = FontWeight.normal,
    double fontSize = 14,
  }) {
    return Expanded(
      flex: flex,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 10),
          child: Text(
            text,
            key: key,
            textAlign: TextAlign.center,
            style: bundledText.copyWith(
              fontSize: fontSize,
              height: 1.25,
              color: color,
              fontWeight: weight,
            ),
          ),
        ),
      ),
    );
  }

  Widget _row({
    required List<String> values,
    required List<VoidCallback?> taps,
    required List<Color> colors,
    required List<FontWeight> weights,
    List<Key?> keys = const [],
    List<double> sizes = const [],
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        for (var i = 0; i < values.length; i++)
          _cell(
            values[i],
            _columnFlex[i],
            key: i < keys.length ? keys[i] : null,
            onTap: taps[i],
            color: colors[i],
            weight: weights[i],
            fontSize: i < sizes.length ? sizes[i] : 14,
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: lookPaper,
      appBar: AppBar(title: Text(widget.title)),
      body: Column(
        children: [
          Material(
            color: lookCard,
            child: DecoratedBox(
              decoration: const BoxDecoration(
                border: Border(
                  bottom: BorderSide(color: lookLine, width: 1.4),
                ),
              ),
              child: _row(
                values: kanaReferenceHeaders,
                taps: const [null, null, null, null, null],
                colors: const [
                  lookInkBlue,
                  lookInkBlue,
                  lookInkBlue,
                  lookInkBlue,
                  lookInkBlue,
                ],
                weights: const [
                  FontWeight.w600,
                  FontWeight.w600,
                  FontWeight.w600,
                  FontWeight.w600,
                  FontWeight.w600,
                ],
                sizes: const [12, 12, 12, 12, 12],
              ),
            ),
          ),
          Expanded(
            child: Scrollbar(
              controller: _scroll,
              thumbVisibility: true,
              child: ListView.separated(
                controller: _scroll,
                padding: const EdgeInsets.only(right: 14, bottom: 24),
                itemCount: widget.cards.length,
                separatorBuilder: (context, index) => const Divider(
                  height: 1,
                  thickness: 1,
                  color: lookLine,
                ),
                itemBuilder: (context, index) {
                  final card = widget.cards[index];
                  final word = wordForKanaExample(card);
                  final kanaSaved = card.isFavorite;
                  final jaSaved = word?.isFavorite ?? false;
                  final zhSaved = word?.isZhJaFavorite ?? false;
                  return _row(
                    values: [
                      card.kana,
                      card.romaji,
                      card.example,
                      word?.meaning ?? card.exampleChinese,
                      word?.english ?? '',
                    ],
                    taps: [
                      () => _addKana(card),
                      null,
                      () => _addWord(word, chineseToJapanese: false),
                      () => _addWord(word, chineseToJapanese: true),
                      () => _addWord(word, chineseToJapanese: true),
                    ],
                    colors: [
                      kanaSaved ? kanaReferenceSaved : lookInk,
                      lookRomaji,
                      jaSaved ? kanaReferenceSaved : lookInk,
                      zhSaved ? kanaReferenceSaved : lookMeaning,
                      zhSaved ? kanaReferenceSaved : lookRomaji,
                    ],
                    weights: [
                      FontWeight.w700,
                      FontWeight.w600,
                      FontWeight.w600,
                      FontWeight.normal,
                      FontWeight.normal,
                    ],
                    keys: [
                      Key('kana-${card.kana}'),
                      Key('romaji-${card.kana}'),
                      Key('word-${card.kana}'),
                      Key('zh-${card.kana}'),
                      Key('en-${card.kana}'),
                    ],
                    sizes: const [
                      kanaReferenceKanaSize,
                      kanaReferenceRomajiSize,
                      kanaReferenceDetailSize,
                      kanaReferenceDetailSize,
                      kanaReferenceDetailSize,
                    ],
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}
