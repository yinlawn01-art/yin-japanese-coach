import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:yin_japanese_coach/app_version.dart';
import 'package:yin_japanese_coach/kana_data.dart';
import 'package:yin_japanese_coach/kana_page.dart';
import 'package:yin_japanese_coach/main.dart';
import 'package:yin_japanese_coach/romaji_speech.dart';
import 'package:yin_japanese_coach/vocabulary_data.dart';
import 'package:yin_japanese_coach/word_study.dart';

String _spoken(String romaji) {
  return pronunciationForRomaji(romaji).replaceAll(' ', '');
}

String _asHiragana(String text) {
  return String.fromCharCodes(
    text.runes.map((rune) {
      if (rune >= 0x30A1 && rune <= 0x30F6) return rune - 0x60;
      return rune;
    }),
  );
}

String _vowelOf(String kana) {
  const vowels = {
    'あ': 'あかさたなはまやらわがざだばぱゃ',
    'い': 'いきしちにひみりぎじぢびぴ',
    'う': 'うくすつぬふむゆるぐずづぶぷゅ',
    'え': 'えけせてねへめれげぜでべぺ',
    'お': 'おこそとのほもよろをごぞどぼぽょを',
  };
  for (final entry in vowels.entries) {
    if (entry.value.contains(kana)) return entry.key;
  }
  return kana;
}

/// Long-vowel mark ー is spoken as another vowel, which is how romaji reads it.
String _expandChoon(String hiragana) {
  final buffer = StringBuffer();
  for (final rune in hiragana.runes) {
    final char = String.fromCharCode(rune);
    if (char == 'ー' && buffer.isNotEmpty) {
      buffer.write(_vowelOf(String.fromCharCode(buffer.toString().runes.last)));
    } else {
      buffer.write(char);
    }
  }
  return buffer.toString();
}

void main() {
  test('homepage version matches the pubspec version', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final match = RegExp(
      r'^version:\s*([0-9.]+)\+',
      multiLine: true,
    ).firstMatch(pubspec);
    final published = match?.group(1);
    var shown = published;
    while (shown != null && shown != appVersion && shown.endsWith('.0')) {
      shown = shown.substring(0, shown.length - 2);
    }
    expect(shown, appVersion);
  });

  test('every hiragana card speaks its kana and example', () {
    expect(hiraganaCards, hasLength(71));
    expect(
      hiraganaCards.map((card) => card.kana).toSet(),
      hasLength(hiraganaCards.length),
    );
    for (final card in hiraganaCards) {
      expect(_spoken(card.romaji), card.kana, reason: card.romaji);
      expect(card.example, contains(card.kana), reason: card.kana);
      expect(_spoken(card.exampleRomaji), card.example, reason: card.example);
      expect(card.exampleChinese, isNotEmpty);
    }
  });

  test('every katakana card speaks its kana and example', () {
    expect(katakanaCards, hasLength(hiraganaCards.length));
    expect(
      katakanaCards.map((card) => card.kana).toSet(),
      hasLength(katakanaCards.length),
    );
    for (final card in katakanaCards) {
      expect(_spoken(card.romaji), _asHiragana(card.kana), reason: card.kana);
      expect(card.example, contains(card.kana), reason: card.kana);
      expect(
        _asHiragana(_spoken(card.exampleRomaji)),
        _expandChoon(_asHiragana(card.example)),
        reason: card.example,
      );
      expect(card.exampleChinese, isNotEmpty);
    }
  });

  testWidgets('homepage lists version and kana sections above 單字', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    for (final card in allKanaCards) {
      card.isFavorite = false;
    }

    await tester.pumpWidget(const MaterialApp(home: HomePage()));
    await tester.pumpAndSettle();

    final version = find.text('version: $appVersion');
    final wordsLoaded = find.textContaining('Words Loaded:');
    expect(version, findsOneWidget);
    expect(wordsLoaded, findsOneWidget);
    expect(
      tester.getTopLeft(version).dy,
      lessThan(tester.getTopLeft(wordsLoaded).dy),
    );

    expect(
      tester.getTopLeft(find.text('五十音')).dy,
      lessThan(tester.getTopLeft(find.text('單字(${words.length})')).dy),
    );
    expect(
      tester.getTopLeft(find.text('收藏五十音 (0)')).dy,
      lessThan(tester.getTopLeft(find.text('單字(${words.length})')).dy),
    );

    await tester.tap(find.text('五十音'));
    await tester.pumpAndSettle();
    expect(find.text('學習平假名'), findsOneWidget);
    expect(find.text('學習片假名'), findsOneWidget);
    final menu = find.byType(KanaMenuPage);
    final hiraganaButton = tester.getRect(
      find.widgetWithText(ElevatedButton, '學習平假名'),
    );
    final katakanaButton = tester.getRect(
      find.widgetWithText(ElevatedButton, '學習片假名'),
    );
    final appBar = tester.getRect(
      find.descendant(of: menu, matching: find.byType(AppBar)),
    );
    final page = tester.getSize(menu);
    final bodyTop = appBar.bottom;
    final bodyHeight = page.height - bodyTop;
    final pairMiddle = (hiraganaButton.top + katakanaButton.bottom) / 2;
    expect(pairMiddle, closeTo(bodyTop + bodyHeight * 0.25, 1));
    expect(hiraganaButton.center.dx, closeTo(page.width / 2, 1));
    expect(katakanaButton.center.dx, closeTo(page.width / 2, 1));
    expect(katakanaButton.top, greaterThan(hiraganaButton.bottom));

    hiraganaStudy.reset();
    katakanaStudy.reset();

    await tester.tap(find.text('學習平假名'));
    await tester.pumpAndSettle();
    expect(find.text('重新整理'), findsOneWidget);
    expect(find.text('加10 個假名(1)'), findsOneWidget);
    expect(find.text('跳過10'), findsOneWidget);
    expect(find.text('日→中假名(0)'), findsOneWidget);
    expect(find.text('中→日'), findsNothing);

    await tester.tap(find.text('加10 個假名(1)'));
    await tester.pumpAndSettle();
    expect(find.text('日→中假名(10)'), findsOneWidget);
    expect(find.text('加10 個假名(11)'), findsOneWidget);

    await tester.tap(find.text('日→中假名(10)'));
    await tester.pumpAndSettle();
    expect(find.text('あ'), findsOneWidget);
    expect(find.text('a'), findsNothing);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('(1 of 10)'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.star_border));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.star), findsOneWidget);

    await tester.tap(find.text('答案'));
    await tester.pump();
    expect(find.text('a'), findsOneWidget);
    expect(tester.widget<Text>(find.text('a')).style?.fontSize, 48);
    expect(tester.widget<Text>(find.text('a')).style?.color, Colors.red);
    expect(find.text('あめ'), findsOneWidget);
    expect(find.text('ame'), findsOneWidget);
    expect(find.text('雨'), findsOneWidget);
    expect(find.text('O'), findsOneWidget);
    expect(find.text('X'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));

    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.tap(find.text('學習片假名'));
    await tester.pumpAndSettle();
    expect(find.text('加10 個假名(1)'), findsOneWidget);
    expect(find.text('跳過10'), findsOneWidget);
    await tester.tap(find.text('加10 個假名(1)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('日→中假名(10)'));
    await tester.pumpAndSettle();
    expect(find.text('ア'), findsOneWidget);
    expect(find.text('a'), findsNothing);
    expect(find.text('答案'), findsOneWidget);
    await tester.tap(find.text('答案'));
    await tester.pump();
    expect(find.text('アジア'), findsOneWidget);
    expect(find.text('ajia'), findsOneWidget);
    expect(find.text('亞洲'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));

    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('收藏五十音 (1)'), findsOneWidget);

    await tester.ensureVisible(find.text('收藏五十音 (1)'));
    await tester.tap(find.text('收藏五十音 (1)'));
    await tester.pumpAndSettle();
    expect(find.text('あ'), findsOneWidget);
    expect(find.text('a'), findsNothing);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('播放收藏五十音'), findsOneWidget);

    await tester.tap(find.text('答案'));
    await tester.pump();
    expect(find.text('あめ'), findsOneWidget);
    expect(find.text('雨'), findsOneWidget);
    expect(find.text('繼續'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));

    for (final card in allKanaCards) {
      card.isFavorite = false;
    }
  });

  testWidgets('O removes the current kana from the 平假名 and 片假名 lists', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    hiraganaStudy.reset();
    katakanaStudy.reset();

    Future<void> check(String script, String firstKana) async {
      await tester.tap(find.text(script));
      await tester.pumpAndSettle();
      await tester.tap(find.text('加10 個假名(1)'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('日→中假名(10)'));
      await tester.pumpAndSettle();
      expect(find.text(firstKana), findsOneWidget);
      expect(find.text('(1 of 10)'), findsOneWidget);

      await tester.tap(find.text('答案'));
      await tester.pump();
      await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
      await tester.pumpAndSettle();
      expect(find.text('(1 of 9)'), findsOneWidget);
      expect(find.text(firstKana), findsNothing);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('日→中假名(9)'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
    }

    await tester.pumpWidget(const MaterialApp(home: HomePage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('五十音'));
    await tester.pumpAndSettle();
    await check('學習平假名', 'あ');
    await check('學習片假名', 'ア');
  });

  testWidgets('平假名 controls fit a phone width', (tester) async {
    SharedPreferences.setMockInitialValues({});
    hiraganaStudy.reset();
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        home: KanaQueuePage(
          title: '平假名',
          cards: hiraganaCards,
          study: hiraganaStudy,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    final skip = tester.getRect(find.text('跳過10'));
    expect(skip.left, greaterThanOrEqualTo(0));
    expect(skip.right, lessThanOrEqualTo(390));
    expect(tester.getRect(find.text('重新整理')).right, lessThanOrEqualTo(390));
  });

  test('平假名 跳過10 moves the next kana by ten and wraps', () async {
    SharedPreferences.setMockInitialValues({});
    hiraganaStudy.reset();
    await hiraganaStudy.load();
    hiraganaStudy.addBatch(hiraganaCards.length);
    expect(hiraganaStudy.nextIndex, 10);
    hiraganaStudy.skipAhead(hiraganaCards.length, count: 10);
    expect(hiraganaStudy.nextIndex, 20);
    hiraganaStudy.nextIndex = 65;
    hiraganaStudy.skipAhead(hiraganaCards.length, count: 10);
    expect(hiraganaStudy.nextIndex, 0);
    hiraganaStudy.restartFromBeginning();
    expect(hiraganaStudy.indexes, isEmpty);
    expect(hiraganaStudy.nextIndex, 0);
  });

  testWidgets('收藏五十音 answer star is above the kana and removes it', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    for (final card in allKanaCards) {
      card.isFavorite = false;
    }
    hiraganaCards.first.isFavorite = true;
    await saveKanaFavorites();

    await tester.pumpWidget(const MaterialApp(home: FavoriteKanaPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pump();

    final star = tester.getTopLeft(find.byIcon(Icons.star));
    expect(star.dy, lessThan(tester.getTopLeft(find.text('あ')).dy));
    expect(star.dy, lessThan(tester.getTopLeft(find.text('あめ')).dy));

    await tester.tap(find.byIcon(Icons.star));
    await tester.pump();
    expect(find.text('還沒有收藏五十音。'), findsNothing);
    expect(find.text('あ'), findsWidgets);
    expect(hiraganaCards.first.isFavorite, isTrue);
    expect(
      tester.getTopLeft(find.byIcon(Icons.star_border)).dy,
      lessThan(tester.getTopLeft(find.text('あ')).dy),
    );

    await tester.tap(find.text('繼續'));
    await tester.pump();
    expect(find.text('還沒有收藏五十音。'), findsOneWidget);
    expect(hiraganaCards.first.isFavorite, isFalse);

    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets('播放收藏五十音 keeps the example and Chinese on one card', (
    tester,
  ) async {
    final ame = hiraganaCards.first;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: kanaPlaybackText(ame, kanaOnly: true)),
      ),
    );
    expect(find.text(ame.kana), findsOneWidget);
    expect(find.text(ame.example), findsNothing);
    expect(find.text(ame.exampleChinese), findsNothing);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: kanaPlaybackText(ame, kanaOnly: false)),
      ),
    );
    expect(find.text(ame.example), findsOneWidget);
    expect(find.text(ame.exampleRomaji), findsOneWidget);
    expect(find.text(ame.exampleChinese), findsOneWidget);
    expect(find.text(ame.kana), findsNothing);
  });
}
